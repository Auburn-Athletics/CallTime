import { beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { and, eq } from "drizzle-orm";
import ExcelJS from "exceljs";
import { form, jar, redirectOf, seedDepartment, signInAs, adminActions } from "./harness";

// Security review, 2026-11-18: data protection, exports and privacy.

vi.mock("@/lib/email", () => ({ emailConfigured: () => false, sendEmail: async () => true }));

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let otto: { id: number };

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  const { db, s } = d;
  // A second department with its own administrator, Otto; Cal works in both.
  await db.insert(s.departments).values({ id: 2, name: "Hockey Productions" }).onConflictDoNothing();
  [otto] = await db
    .insert(s.people)
    .values({ firstName: "Otto", lastName: "Tester", email: "otto@example.edu", type: "full_time", role: "admin" })
    .returning();
  await db.delete(s.departmentMembers).where(eq(s.departmentMembers.personId, otto.id));
  await db.insert(s.departmentMembers).values({ departmentId: 2, personId: otto.id, role: "admin" });
  const [hockey] = await db.insert(s.showTypes).values({ name: "Hockey", color: "sky", departmentId: 2 }).returning();
  await db
    .insert(s.events)
    .values({
      title: "Rink Night",
      showTypeId: hockey.id,
      callTime: "2030-01-10 17:00:00",
      startsAt: "2030-01-10 18:00:00",
      endsAt: "2030-01-10 21:00:00",
    });
  await signInAs(d.admin.id);
});

describe("CSV exports", () => {
  it("quotes per RFC 4180 and keeps formulas as text, but leaves numbers alone", async () => {
    const { csvCell, csvRow, csvText } = await import("@/lib/csv");
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    for (const bad of ["+1", "-cmd", "@SUM(A1)", "\tx", "\rx"]) expect(csvCell(bad).replace(/^"|"$/g, "").startsWith("'")).toBe(true);
    expect(csvCell(-12.5)).toBe("-12.5");
    expect(csvCell("-12.50")).toBe("-12.50");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell("line\nbreak")).toBe('"line\nbreak"');
    expect(csvCell(null)).toBe("");
    expect(csvRow(["Ann", 3, "=1+1"])).toBe("Ann,3,'=1+1");
    expect(csvText([["a"], ["b"]], "\n")).toBe("a\nb\n");
  });

  it("every CSV download builds its cells with the shared helper", () => {
    const routes = [
      "src/app/time-clock/manage/approved.csv/route.ts",
      "src/app/reports/hours.csv/route.ts",
      "src/app/schedule/export.csv/route.ts",
      "src/app/profile/shifts.csv/route.ts",
      "src/app/staff/export/route.ts",
      "src/app/payroll/csv.ts",
    ];
    for (const r of routes) expect(readFileSync(r, "utf8"), r).toMatch(/@\/lib\/csv/);
  });
});

describe("deleting people", () => {
  it("erases personal details but keeps the name and payroll IDs on past shifts", async () => {
    const { db, s } = d;
    const [gone] = await db
      .insert(s.people)
      .values({
        firstName: "Gus",
        lastName: "Gone",
        email: "gus@example.edu",
        phone: "555-0100",
        bannerId: "903000001",
        employeeId: "K123",
        birthday: "2000-05-17",
        showBirthday: true,
        notes: "Allergic to bees",
        type: "student",
        graduationDate: "2027-05-01",
        active: false,
      })
      .returning();
    const now = "2026-11-18 09:00:00";
    await db.insert(s.personPhotos).values({ personId: gone.id, contentType: "image/png", data: Buffer.from([1]) });
    await db.insert(s.passwords).values({ personId: gone.id, hash: "scrypt$x$y", setAt: now });
    await db.insert(s.passkeys).values({ id: "pk-gus", personId: gone.id, publicKey: "k", deviceName: "Phone", createdAt: now });
    await db.insert(s.loginCodes).values({ personId: gone.id, codeHash: "h", expiresAt: now, createdAt: now });
    await db.insert(s.pushSubscriptions).values({ personId: gone.id, endpoint: "https://push.example/gus", p256dh: "p", auth: "a", createdAt: now });
    await db.insert(s.availabilitySlots).values({ personId: gone.id, startDay: "2030-01-01", notes: "Class" });
    await db.insert(s.unavailability).values({ personId: gone.id, day: "2030-01-02" });
    const [ev] = await db
      .insert(s.events)
      .values({
        title: "Old Game",
        showTypeId: d.show.id,
        callTime: "2020-01-01 17:00:00",
        startsAt: "2020-01-01 18:00:00",
        endsAt: "2020-01-01 21:00:00",
      })
      .returning();
    const [future] = await db
      .insert(s.events)
      .values({
        title: "New Game",
        showTypeId: d.show.id,
        callTime: "2031-01-01 17:00:00",
        startsAt: "2031-01-01 18:00:00",
        endsAt: "2031-01-01 21:00:00",
      })
      .returning();
    const [past] = await db
      .insert(s.shifts)
      .values({
        eventId: ev.id,
        positionId: d.camera.id,
        personId: gone.id,
        status: "confirmed",
        startsAt: "2020-01-01 17:00:00",
        endsAt: "2020-01-01 21:00:00",
      })
      .returning();
    const [later] = await db
      .insert(s.shifts)
      .values({
        eventId: future.id,
        positionId: d.camera.id,
        personId: gone.id,
        status: "confirmed",
        startsAt: "2031-01-01 17:00:00",
        endsAt: "2031-01-01 21:00:00",
      })
      .returning();

    await signInAs(d.admin.id);
    await actions.deletePerson(form({ id: gone.id }));

    const [after] = await db.select().from(s.people).where(eq(s.people.id, gone.id));
    expect(after).toMatchObject({ firstName: "Gus", lastName: "Gone", bannerId: "903000001", employeeId: "K123" });
    expect(after).toMatchObject({ email: null, phone: null, birthday: null, showBirthday: false, notes: null, graduationDate: null });
    expect(after.removedAt).not.toBeNull();
    for (const t of [s.personPhotos, s.passwords, s.passkeys, s.loginCodes, s.pushSubscriptions, s.availabilitySlots, s.unavailability])
      expect(await db.select().from(t).where(eq(t.personId, gone.id))).toHaveLength(0);
    expect((await db.select().from(s.shifts).where(eq(s.shifts.id, past.id)))[0].personId).toBe(gone.id);
    expect((await db.select().from(s.shifts).where(eq(s.shifts.id, later.id)))[0]).toMatchObject({ personId: null, status: "open" });
  });

  it("Clear Staff only reaches the administrator's own department", async () => {
    const { db, s } = d;
    // Cal is in both departments; Otto only in department 2.
    await db.insert(s.departmentMembers).values({ departmentId: 2, personId: d.cal.id, role: "employee" });
    await signInAs(d.admin.id);
    expect((await actions.clearStaff(null, form({ confirm: "DELETE" })))?.ok).toBeTruthy();
    const [o] = await db.select().from(s.people).where(eq(s.people.id, otto.id));
    expect(o).toMatchObject({ removedAt: null, email: "otto@example.edu" });
    const [c] = await db.select().from(s.people).where(eq(s.people.id, d.cal.id));
    expect(c).toMatchObject({ removedAt: null, email: "cal@example.edu" });
    expect(
      await db
        .select()
        .from(s.departmentMembers)
        .where(and(eq(s.departmentMembers.personId, d.cal.id), eq(s.departmentMembers.departmentId, 1))),
    ).toHaveLength(0);
    const [b] = await db.select().from(s.people).where(eq(s.people.id, d.ben.id));
    expect(b.removedAt).not.toBeNull();
    expect(b.email).toBeNull();
    // Put the department back for the tests below.
    await db.update(s.people).set({ removedAt: null, active: true, email: "ben@example.edu" }).where(eq(s.people.id, d.ben.id));
    for (const p of [d.ann, d.sched]) await db.update(s.people).set({ removedAt: null, active: true }).where(eq(s.people.id, p.id));
  });
});

describe("birthdays", () => {
  const profile = (extra: Record<string, string>) =>
    form({
      firstName: "Ann",
      lastName: "Tester",
      email: "ann@example.edu",
      type: "student",
      bannerId: "903123456",
      graduationMonth: "2028-05",
      ...extra,
    });

  it("keeps only the month and day, and shows coworkers only opted-in birthdays", async () => {
    const { db, s } = d;
    await db.update(s.people).set({ email: "ann@example.edu" }).where(eq(s.people.id, d.ann.id));
    const { birthdaysWithin } = await import("@/lib/data");
    const { wishHappyBirthday } = await import("@/lib/birthday-wishes");
    const time = await import("@/lib/time");
    const day = time.today();
    const [m, dd] = [Number(day.slice(5, 7)), Number(day.slice(8, 10))];
    await signInAs(d.ann.id);
    await redirectOf(actions.updateMyProfile(profile({ birthdayMonth: String(m), birthdayDay: String(dd) })));
    let [ann] = await db.select().from(s.people).where(eq(s.people.id, d.ann.id));
    expect(ann.birthday).toBe(`2000-${day.slice(5)}`);
    expect(ann.showBirthday).toBe(false);
    // A full date (from an old form) loses its year.
    await redirectOf(actions.updateMyProfile(profile({ birthday: "2004-02-29" })));
    [ann] = await db.select().from(s.people).where(eq(s.people.id, d.ann.id));
    expect(ann.birthday).toBe("2000-02-29");
    await redirectOf(actions.updateMyProfile(profile({ birthdayMonth: String(m), birthdayDay: String(dd) })));

    expect((await birthdaysWithin(day, 1, { shownOnly: true })).map((b) => b.id)).not.toContain(d.ann.id);
    expect((await birthdaysWithin(day, 1, { shownOnly: true, alsoId: d.ann.id })).map((b) => b.id)).toContain(d.ann.id);
    expect((await wishHappyBirthday({ id: d.ben.id, firstName: "Ben", name: "Ben Tester" }, d.ann.id)).error).toBeTruthy();

    await redirectOf(actions.updateMyProfile(profile({ birthdayMonth: String(m), birthdayDay: String(dd), showBirthday: "on" })));
    expect((await birthdaysWithin(day, 1, { shownOnly: true })).map((b) => b.id)).toContain(d.ann.id);
    expect((await wishHappyBirthday({ id: d.ben.id, firstName: "Ben", name: "Ben Tester" }, d.ann.id)).ok).toBeTruthy();
    // An administrator editing the profile can't turn it on or off for them.
    await signInAs(d.admin.id);
    await redirectOf(
      actions.updatePerson(
        form({
          id: d.ann.id,
          firstName: "Ann",
          lastName: "Tester",
          email: "ann@example.edu",
          type: "student",
          bannerId: "903123456",
          graduationMonth: "2028-05",
          birthdayMonth: "",
          birthdayDay: "",
        }),
      ),
    );
    [ann] = await db.select().from(s.people).where(eq(s.people.id, d.ann.id));
    expect(ann.showBirthday).toBe(true);
    expect(ann.birthday).toBeNull();
  });

  it("rejects a day that doesn't exist", async () => {
    await signInAs(d.ann.id);
    await expect(actions.updateMyProfile(profile({ birthdayMonth: "2", birthdayDay: "30" }))).rejects.toThrow();
  });
});

describe("Banner ID and pay", () => {
  it("are shown on a staff profile only to administrators and the Payroll role", async () => {
    // Vitest compiles JSX the classic way, so React has to be in scope for the page.
    (globalThis as { React?: unknown }).React = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { default: PersonPage } = await import("@/app/staff/[id]/page");
    const { db, s } = d;
    await db.update(s.people).set({ bannerId: "903123456" }).where(eq(s.people.id, d.ann.id));
    const html = async () => renderToStaticMarkup(await PersonPage({ params: Promise.resolve({ id: String(d.ann.id) }) }));
    await signInAs(d.admin.id);
    expect(await html()).toContain("903123456");
    await db.insert(s.schedulerShowTypes).values({ personId: d.sched.id, showTypeId: d.show.id }).onConflictDoNothing();
    await signInAs(d.sched.id);
    const page = await html();
    expect(page).toContain("Ann");
    expect(page).not.toContain("903123456");
    expect(page).not.toContain("12.50");
  });
});

describe("secrets in app_settings", () => {
  it("encrypt and decrypt, and still read a value saved before encryption", async () => {
    const box = await import("@/lib/secret-box");
    const sealed = box.encryptSecret("xoxb-secret");
    expect(sealed).toMatch(/^enc:v1:[\w-]+:[\w-]+:[\w-]+$/);
    expect(sealed).not.toContain("xoxb");
    expect(box.decryptSecret(sealed)).toBe("xoxb-secret");
    expect(box.decryptSecret("plain-old")).toBe("plain-old");
    // A different key can't read it.
    process.env.SETTINGS_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
    box.resetSettingsKey();
    expect(() => box.decryptSecret(sealed)).toThrow();
    delete process.env.SETTINGS_ENCRYPTION_KEY;
    box.resetSettingsKey();

    const { db, s } = d;
    await db.insert(s.appSettings).values({ key: "slackToken", value: "xoxb-legacy" });
    const { savedSlackToken } = await import("@/lib/slack");
    expect(await savedSlackToken()).toBe("xoxb-legacy");
    const [row] = await db.select().from(s.appSettings).where(eq(s.appSettings.key, "slackToken"));
    expect(box.isEncrypted(row.value)).toBe(true);
    expect(await savedSlackToken()).toBe("xoxb-legacy");

    const { vapidKeys } = await import("@/lib/push");
    const keys = await vapidKeys();
    const [vapid] = await db.select().from(s.appSettings).where(eq(s.appSettings.key, "vapidKeys"));
    expect(box.isEncrypted(vapid.value)).toBe(true);
    expect(vapid.value).not.toContain(keys.privateKey);
  });
});

describe("app emails", () => {
  it("have no personal fallback address", async () => {
    const { inbox } = await import("@/lib/inbox");
    const saved = { ...process.env };
    for (const k of ["ERRORS_EMAIL", "FEEDBACK_EMAIL", "CHANGES_EMAIL", "ADMIN_EMAIL"]) delete process.env[k];
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(inbox("ERRORS_EMAIL", "FEEDBACK_EMAIL")).toBeNull();
    process.env.ADMIN_EMAIL = "office@example.edu";
    expect(inbox("ERRORS_EMAIL", "FEEDBACK_EMAIL")).toBe("office@example.edu");
    process.env.FEEDBACK_EMAIL = "crew-office@example.edu";
    expect(inbox("ERRORS_EMAIL", "FEEDBACK_EMAIL")).toBe("crew-office@example.edu");
    warn.mockRestore();
    process.env = saved;
    for (const f of ["src/lib/errors.ts", "src/lib/changes-email.ts", "src/app/feedback-actions.ts", "src/app/api/demo-request/route.ts"])
      expect(readFileSync(f, "utf8"), f).not.toMatch(/@auburn\.edu/);
  });
});

describe("calendar feed", () => {
  it("escapes semicolons, commas, backslashes and line breaks", async () => {
    const { buildCalendar } = await import("@/lib/ical");
    const ics = buildCalendar(
      "x",
      [{ id: 1, title: "A;B", positionName: "C,D", startsAt: "2026-10-17 17:00:00", endsAt: "2026-10-17 18:00:00", venue: null, notes: "x\\y\rz" }],
      {
        host: "h",
      },
    );
    expect(ics).toContain("SUMMARY:A\\;B · C\\,D");
    expect(ics).toContain("DESCRIPTION:x\\\\y\\nz");
  });
});

describe("shared file uploads", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);

  it("go by the file's name and first bytes, not the browser's type", async () => {
    const { documentType, servedAs } = await import("@/lib/uploads");
    expect(documentType("logo.png", png)).toEqual({ type: "image/png" });
    expect(documentType("logo.png", new TextEncoder().encode("<html><script>"))).toHaveProperty("error");
    expect(documentType("page.html", new TextEncoder().encode("<html>"))).toHaveProperty("error");
    expect(documentType("pic.svg", new TextEncoder().encode("<svg/>"))).toHaveProperty("error");
    expect(documentType("notes.txt", new TextEncoder().encode("hello"))).toEqual({ type: "text/plain" });
    expect(documentType("notes.txt", new Uint8Array([104, 0, 105]))).toHaveProperty("error");
    expect(documentType("a.pdf", new TextEncoder().encode("%PDF-1.7"))).toEqual({ type: "application/pdf" });
    expect(servedAs("image/png")).toEqual({ type: "image/png", inline: true });
    expect(servedAs("text/html")).toEqual({ type: "application/octet-stream", inline: false });
    expect(servedAs("image/svg+xml").inline).toBe(false);
    expect(servedAs("text/csv")).toEqual({ type: "text/csv; charset=utf-8", inline: false });
  });

  it("an upload claiming to be an image but holding HTML is refused, and a real one is saved with its sniffed type", async () => {
    await signInAs(d.admin.id);
    const fake = new FormData();
    fake.set("file", new File(["<html><script>alert(1)</script>"], "cat.png", { type: "image/png" }));
    await expect(actions.uploadDocument(fake)).rejects.toThrow(/isn't really/);
    const real = new FormData();
    real.set("title", "Logo");
    real.set("file", new File([png], "logo.png", { type: "text/html" }));
    await actions.uploadDocument(real);
    const [doc] = await d.db.select().from(d.s.documents).where(eq(d.s.documents.title, "Logo"));
    expect(doc.contentType).toBe("image/png");
  });

  // Security review (2027-01-01): profile pictures and certification proof files used to check only the
  // browser's word for their type, not their bytes, unlike uploadDocument above.
  it("checks profile pictures and certification proof files the same way", async () => {
    await signInAs(d.ann.id);
    const fakePhoto = form({
      firstName: "Ann",
      lastName: "Tester",
      email: "ann@example.edu",
      type: "student",
      bannerId: "123456789",
      graduationMonth: "2028-05",
    });
    fakePhoto.set("photo", new File(["<html><script>alert(1)</script>"], "me.png", { type: "image/png" }));
    await expect(actions.updateMyProfile(fakePhoto)).rejects.toThrow(/doesn't look like/);

    const certActions = await import("@/app/staff/certifications/actions");
    await signInAs(d.admin.id);
    const [cert] = await d.db.insert(d.s.certifications).values({ name: "Upload Type Check", createdAt: "2030-01-01 00:00:00" }).returning();
    const fakeCert = form({ personId: d.ann.id, certificationId: cert.id });
    fakeCert.set("proof", new File(["<html><script>alert(1)</script>"], "card.pdf", { type: "application/pdf" }));
    expect(await certActions.savePersonCert(null, fakeCert)).toHaveProperty("error", expect.stringMatching(/doesn't look like/));
    const realCert = form({ personId: d.ann.id, certificationId: cert.id });
    realCert.set("proof", new File([png], "card.png", { type: "image/png" }));
    expect(await certActions.savePersonCert(null, realCert)).toHaveProperty("ok");
  });
});

describe("import size caps", () => {
  it("turn away files over 2 MB, over 5,000 rows, or that unpack too big", async () => {
    const { readGrid, zipUnpackedSize } = await import("@/lib/staff-import");
    const big = new File(["x".repeat(2 * 1024 * 1024 + 1)], "big.csv", { type: "text/csv" });
    expect(await readGrid(big)).toEqual({ error: expect.stringMatching(/over 2 MB/) });
    const rows = new File([Array.from({ length: 5002 }, (_, i) => `Game ${i},10/1/2026`).join("\n")], "rows.csv");
    expect(await readGrid(rows)).toEqual({ error: expect.stringMatching(/more than 5,000 rows/) });
    const ok = new File(["Name,Email\nAnn,ann@example.edu"], "ok.csv");
    expect(Array.isArray(await readGrid(ok))).toBe(true);

    const book = new ExcelJS.Workbook();
    book.addWorksheet("S").addRow(["a", "b"]);
    const xlsx = new Uint8Array(await book.xlsx.writeBuffer());
    expect(zipUnpackedSize(xlsx)).toBeGreaterThan(0);
    // Claim a huge unpacked size in the zip's directory.
    const bomb = xlsx.slice();
    const view = new DataView(bomb.buffer);
    for (let i = 0; i < bomb.length - 4; i++) if (view.getUint32(i, true) === 0x02014b50) view.setUint32(i + 24, 0xfffffff0, true);
    expect(await readGrid(new File([bomb], "bomb.xlsx"))).toEqual({ error: expect.stringMatching(/over 2 MB/) });
    expect(await readGrid(new File([new Uint8Array([1, 2, 3])], "junk.xlsx"))).toHaveProperty("error");

    // Schedule import uses the same reader.
    await signInAs(d.admin.id);
    const { importGames } = await import("@/app/schedule/import/actions");
    const f = new FormData();
    f.set("file", big);
    expect((await importGames(null, f))?.error).toMatch(/over 2 MB/);
  });
});

describe("location for automatic clock-out", () => {
  it("is only checked after the person agrees", async () => {
    const { db, s } = d;
    const office = { id: "1", name: "Office", address: "Auburn", lat: 32.6025, lng: -85.4897 };
    await db
      .insert(s.appSettings)
      .values([
        { key: "workPlaces", value: JSON.stringify([office]) },
        { key: "autoClockOutMiles", value: "1" },
      ])
      .onConflictDoNothing();
    await signInAs(d.sched.id);
    await db.update(s.people).set({ locationConsentAt: null }).where(eq(s.people.id, d.sched.id));
    const clocked = await actions.clockIn(null, form({ positionId: d.office.id, anytime: "1" }));
    expect(clocked?.ok, JSON.stringify(clocked)).toBeTruthy();
    expect(await actions.reportLocation(32.3668, -86.3, 30)).toBeNull();
    await actions.setLocationConsent(true);
    const [sam] = await db.select().from(s.people).where(eq(s.people.id, d.sched.id));
    expect(sam.locationConsentAt).not.toBeNull();
    expect((await actions.reportLocation(32.3668, -86.3, 30))?.clockedOut).toMatch(/clocked out automatically/);
    await actions.saveLocationConsent(form({ on: "0" }));
    expect((await db.select().from(s.people).where(eq(s.people.id, d.sched.id)))[0].locationConsentAt).toBeNull();
  });

  it("class import keeps no course titles", async () => {
    const src = readFileSync("src/app/actions/availability.ts", "utf8");
    expect(src).not.toMatch(/Class: \$\{c\.title\}/);
    expect(src).toMatch(/notes: "Class"/);
  });
});

describe("Export All Data", () => {
  it("has only this department's rows", async () => {
    await signInAs(d.admin.id);
    const { GET } = await import("@/app/admin/export-all/route");
    const res = await GET();
    expect(res.status).toBe(200);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await res.arrayBuffer());
    const values = (sheet: string) => {
      const out: string[] = [];
      book.getWorksheet(sheet)!.eachRow((r) => out.push(JSON.stringify(r.values)));
      return out.join("\n");
    };
    expect(values("people")).toContain("ada@example.edu");
    expect(values("people")).not.toContain("otto@example.edu");
    expect(values("events")).not.toContain("Rink Night");
    expect(values("show_types")).not.toContain("Hockey");
    expect(book.getWorksheet("rate_limits")).toBeUndefined();
    expect(values("app_settings")).not.toMatch(/enc:v1|xoxb/);
  });

  it("an administrator can't change the role of someone in another department", async () => {
    await signInAs(d.admin.id);
    const admin = await adminActions();
    await expect(admin.savePermissions(null, form({ personId: otto.id, role: "employee", active: "on" }))).rejects.toThrow(
      /isn't in this department/,
    );
  });
});

describe("unavailable days", () => {
  it("schedulers change them only for crew they schedule, and never days from approved leave", async () => {
    const { db, s } = d;
    // Sam schedules the Digital broadcast show type only; Ann works Camera on it, Otto isn't here at all.
    await db.insert(s.schedulerShowTypes).values({ personId: d.sched.id, showTypeId: d.show.id }).onConflictDoNothing();
    const [loner] = await db.insert(s.people).values({ firstName: "Lou", lastName: "Loner", email: "lou@example.edu", type: "student" }).returning();
    await signInAs(d.sched.id);
    await actions.addUnavailable(form({ personId: d.ann.id, day: "2030-03-01" }));
    await expect(actions.addUnavailable(form({ personId: loner.id, day: "2030-03-01" }))).rejects.toThrow(/you schedule/);
    await expect(actions.addUnavailable(form({ personId: otto.id, day: "2030-03-01" }))).rejects.toThrow(/department/);
    const [mine] = await db
      .select()
      .from(s.unavailability)
      .where(and(eq(s.unavailability.personId, d.ann.id), eq(s.unavailability.day, "2030-03-01")));
    expect(mine).toBeTruthy();

    const [leave] = await db
      .insert(s.leaveRequests)
      .values({ personId: d.ann.id, startDay: "2030-04-01", endDay: "2030-04-01", status: "approved", createdAt: "2026-11-18 09:00:00" })
      .returning();
    const [fromLeave] = await db
      .insert(s.unavailability)
      .values({ personId: d.ann.id, day: "2030-04-01", reason: "Leave", leaveRequestId: leave.id })
      .returning();
    await expect(actions.removeUnavailable(form({ id: fromLeave.id }))).rejects.toThrow(/approved leave/);
    await signInAs(d.admin.id);
    await expect(actions.removeUnavailable(form({ id: fromLeave.id }))).rejects.toThrow(/approved leave/);
    expect(await db.select().from(s.unavailability).where(eq(s.unavailability.id, fromLeave.id))).toHaveLength(1);
    await actions.removeUnavailable(form({ id: mine.id }));
    expect(await db.select().from(s.unavailability).where(eq(s.unavailability.id, mine.id))).toHaveLength(0);
    jar.delete("crew_dept");
  });
});
