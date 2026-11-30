import { beforeAll, describe, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs, adminActions, type AdminActions } from "./harness";

// SEC buyer concerns (Jake, 2026-10-21): the 10-administrator cap, the offline call sheet,
// the status check and Export All Data.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let admin: AdminActions;

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  admin = await adminActions();
});

describe("administrators", () => {
  it("stop at 10", async () => {
    await signInAs(d.admin.id);
    const extra = await d.db
      .insert(d.s.people)
      .values(
        Array.from({ length: 10 }, (_, i) => ({
          firstName: `Extra${i}`,
          lastName: "Tester",
          email: `extra${i}@example.edu`,
          type: "student" as const,
        })),
      )
      .returning();
    for (const p of extra.slice(0, 9))
      expect(await admin.savePermissions(null, form({ personId: p.id, role: "admin", active: "on" }))).toHaveProperty("ok");
    const r = await admin.savePermissions(null, form({ personId: extra[9].id, role: "admin", active: "on" }));
    expect(r?.error).toMatch(/10 administrators/);
    // Changing an existing administrator's account still works.
    expect(await admin.savePermissions(null, form({ personId: extra[0].id, role: "admin", active: "on" }))).toHaveProperty("ok");
    expect(await admin.savePermissions(null, form({ personId: extra[0].id, role: "employee", active: "on" }))).toHaveProperty("ok");
    expect(await admin.savePermissions(null, form({ personId: extra[9].id, role: "admin", active: "on" }))).toHaveProperty("ok");
  });
});

describe("offline call sheet", () => {
  it("has the person's published shifts with the crew, by sign-in or My schedule link", async () => {
    const time = await import("@/lib/time");
    await signInAs(d.admin.id);
    const to = await redirectOf(
      actions.createEvent(
        form({
          title: "Soccer vs. Tech",
          showTypeId: d.show.id,
          day: time.addDays(time.today(), 2),
          start: "17:00",
          end: "20:00",
          notes: "Park in Lot B",
          [`pos-${d.camera.id}`]: "on",
          [`count-${d.camera.id}`]: 2,
        }),
      ),
    );
    const eventId = Number(to.split("/").pop()!.split("?")[0]);
    await actions.saveCrew(null, form({ eventId, positionId: d.camera.id, personIds: [d.ann.id, d.ben.id], intent: "publish" }));
    const { GET } = await import("@/app/api/call-sheet/route");
    await signInAs(null);
    expect((await GET(new Request("http://x/api/call-sheet"))).status).toBe(401);
    // The link's token comes in a header, never the address (2026-11-18).
    expect((await GET(new Request(`http://x/api/call-sheet?token=${d.ann.scheduleToken}`))).status).toBe(401);
    const sheet = await (await GET(new Request("http://x/api/call-sheet", { headers: { "x-schedule-token": d.ann.scheduleToken } }))).json();
    expect(sheet.name).toBe("Ann Tester");
    expect(sheet.shifts).toHaveLength(1);
    expect(sheet.shifts[0]).toMatchObject({ title: "Soccer vs. Tech", position: "Camera", notes: "Park in Lot B" });
    expect(sheet.shifts[0].crew.map((c: { name: string }) => c.name).sort()).toEqual(["Ann Tester", "Ben Tester"]);
    await signInAs(d.ben.id);
    expect((await (await GET(new Request("http://x/api/call-sheet"))).json()).name).toBe("Ben Tester");
  });
});

describe("status", () => {
  it("reports the database and whether reminders are running", async () => {
    const { markReminderRun, systemStatus } = await import("@/lib/status");
    const time = await import("@/lib/time");
    const before = await systemStatus();
    expect(before.database).toBe(true);
    expect(before.reminders).toBe(false);
    await markReminderRun(time.nowLocal());
    expect((await systemStatus()).reminders).toBe(true);
    expect((await systemStatus(time.addMinutes(time.nowLocal(), 30))).reminders).toBe(false);
    const { GET } = await import("@/app/api/health/route");
    expect((await GET(new Request("http://x/api/health"))).status).toBe(200);
    const strict = await GET(new Request("http://x/api/health?strict=1"));
    const body = await strict.json();
    expect(body.reminders).toBe(true);
    expect(strict.status).toBe(body.email ? 200 : 503);
  });
});

describe("Export All Data", () => {
  it("is for administrators, and leaves out sign-in secrets", async () => {
    const { GET } = await import("@/app/admin/export-all/route");
    await signInAs(d.ann.id);
    expect((await GET()).status).toBe(403);
    await signInAs(d.admin.id);
    const res = await GET();
    expect(res.status).toBe(200);
    const ExcelJS = (await import("exceljs")).default;
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await res.arrayBuffer());
    const names = book.worksheets.map((w) => w.name);
    expect(names).toContain("people");
    expect(names).toContain("shifts");
    expect(names).not.toContain("passwords");
    expect(names).not.toContain("login_codes");
    const headers = (book.getWorksheet("people")!.getRow(1).values as string[]).filter(Boolean);
    expect(headers).toContain("email");
    expect(headers).not.toContain("schedule_token");
    expect(book.getWorksheet("people")!.rowCount).toBeGreaterThan(5);
  });
});
