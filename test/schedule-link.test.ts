import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { form, seedDepartment, signInAs } from "./harness";

// Security review (2026-11-18): the My schedule link only views. Changes need the person signed in, links are
// looked up by hash, expire after a year, and get a new token when the person is turned off or removed.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let data: typeof import("@/lib/data");
let link: typeof import("@/lib/schedule-link");

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const row = async (id: number) => (await d.db.select().from(d.s.people).where(eq(d.s.people.id, id)))[0];

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  data = await import("@/lib/data");
  link = await import("@/lib/schedule-link");
});

describe("a My schedule link only views", () => {
  const clockIn = (token: string) => actions.clockIn(null, form({ token, positionId: d.office.id, anytime: "1" }));

  it("refuses to clock in with the link alone", async () => {
    await signInAs(null);
    expect((await clockIn(d.sched.scheduleToken))?.error).toBe("Sign in to clock in.");
    expect(await d.db.select().from(d.s.timePunches).where(eq(d.s.timePunches.personId, d.sched.id))).toHaveLength(0);
  });

  it("refuses when someone else is signed in", async () => {
    await signInAs(d.ben.id);
    expect((await clockIn(d.sched.scheduleToken))?.error).toBe("Sign in to clock in.");
    expect(await d.db.select().from(d.s.timePunches).where(eq(d.s.timePunches.personId, d.sched.id))).toHaveLength(0);
  });

  it("clocks in when the link's owner is signed in", async () => {
    await signInAs(d.sched.id);
    expect((await clockIn(d.sched.scheduleToken))?.ok).toMatch(/clocked in/);
    expect((await actions.takeBreak(null, form({ token: d.sched.scheduleToken })))?.ok).toMatch(/on a break/);
  });

  it("refuses every other change from the link alone", async () => {
    await signInAs(null);
    const token = d.ann.scheduleToken;
    const results = await Promise.all([
      actions.clockOut(null, form({ token, note: "Done" })),
      actions.takeBreak(null, form({ token })),
      actions.reportRunningLate(null, form({ token, shiftId: 1, minutes: 10 })),
      actions.requestLeave(null, form({ token, startDay: "2027-01-04", endDay: "2027-01-05" })),
      actions.saveAvailability(null, form({ token, startDay: "2027-01-04", allDay: "on" })),
      actions.releaseShift(null, form({ token, shiftId: 1, note: "Exam" })),
      actions.takeBackShift(null, form({ token, shiftId: 1 })),
      actions.pickUpShift(null, form({ token, eventId: 1, positionId: d.camera.id })),
      actions.releaseCandidates(1, token),
      import("@/app/swap-actions").then((s) => s.requestSwap(null, form({ token, shiftId: 1, withShiftId: 2 }))),
      import("@/app/poll-actions").then((p) => p.votePoll({ pollId: 1, choiceId: 1, token })),
    ]);
    for (const r of results) expect(r?.error).toMatch(/Sign in/);
    expect(await d.db.select().from(d.s.leaveRequests).where(eq(d.s.leaveRequests.personId, d.ann.id))).toHaveLength(0);
    expect(await d.db.select().from(d.s.availabilitySlots).where(eq(d.s.availabilitySlots.personId, d.ann.id))).toHaveLength(0);
    // Reporting a location could clock someone out, so it needs the sign-in too.
    expect(await actions.reportLocation(0, 0, 10, token)).toBeNull();
  });

  it("still shows read-only things with the link alone", async () => {
    await signInAs(null);
    expect((await link.viewingPerson(d.ann.scheduleToken))?.id).toBe(d.ann.id);
    // The crew list checks the shift is theirs (none here), not for a sign-in.
    expect((await actions.crewList(999_999, d.ann.scheduleToken)).error).toMatch(/isn't on your schedule/);
  });
});

describe("looking a link up", () => {
  it("goes by the token's SHA-256", async () => {
    const ann = await row(d.ann.id);
    expect(ann.scheduleTokenHash).toBe(sha256(ann.scheduleToken));
    expect(data.hashScheduleToken(ann.scheduleToken)).toBe(ann.scheduleTokenHash);
    // Point the hash at another token: the lookup follows the hash, not the plaintext column.
    const other = "0123456789abcdef0123456789abcdef";
    await d.db.update(d.s.people).set({ scheduleTokenHash: sha256(other) }).where(eq(d.s.people.id, d.ann.id));
    expect((await data.personByScheduleToken(other))?.id).toBe(d.ann.id);
    expect(await data.personByScheduleToken(ann.scheduleToken)).toBeNull();
    await d.db.update(d.s.people).set({ scheduleTokenHash: sha256(ann.scheduleToken) }).where(eq(d.s.people.id, d.ann.id));
    expect((await data.personByScheduleToken(ann.scheduleToken))?.id).toBe(d.ann.id);
    expect(await data.personByScheduleToken("not-a-token")).toBeNull();
  });

  it("stops working after a year, and the nightly job gives a new token", async () => {
    const before = await row(d.cal.id);
    await d.db
      .update(d.s.people)
      .set({ scheduleTokenCreatedAt: sql`localtimestamp - interval '366 days'` })
      .where(eq(d.s.people.id, d.cal.id));
    expect(await data.personByScheduleToken(before.scheduleToken)).toBeNull();
    expect(await link.rotateExpiredScheduleLinks()).toBe(1);
    const after = await row(d.cal.id);
    expect(after.scheduleToken).toMatch(/^[0-9a-f]{32}$/);
    expect(after.scheduleToken).not.toBe(before.scheduleToken);
    expect(after.scheduleTokenHash).toBe(sha256(after.scheduleToken));
    expect((await data.personByScheduleToken(after.scheduleToken))?.id).toBe(d.cal.id);
    expect(await link.rotateExpiredScheduleLinks()).toBe(0);
  });

  it("resetting a link updates its hash and starts its year over", async () => {
    await d.db
      .update(d.s.people)
      .set({ scheduleTokenCreatedAt: sql`localtimestamp - interval '200 days'` })
      .where(eq(d.s.people.id, d.ben.id));
    const before = await row(d.ben.id);
    await signInAs(d.admin.id);
    await actions.resetScheduleLink(form({ id: d.ben.id }));
    const after = await row(d.ben.id);
    expect(after.scheduleToken).not.toBe(before.scheduleToken);
    expect(after.scheduleTokenHash).toBe(sha256(after.scheduleToken));
    expect(after.scheduleTokenCreatedAt > before.scheduleTokenCreatedAt).toBe(true);
    expect(await data.personByScheduleToken(before.scheduleToken)).toBeNull();
    expect((await data.personByScheduleToken(after.scheduleToken))?.id).toBe(d.ben.id);
  });
});

describe("turning someone off", () => {
  it("makes their link stop working and gives them a new token, also when they're removed", async () => {
    const [dee] = await d.db
      .insert(d.s.people)
      .values({ firstName: "Dee", lastName: "Tester", email: "dee@example.edu", type: "student" })
      .returning();
    expect(dee.scheduleTokenHash).toBe(sha256(dee.scheduleToken));
    expect((await data.personByScheduleToken(dee.scheduleToken))?.id).toBe(dee.id);

    await signInAs(d.admin.id);
    await actions.setPersonActive(form({ id: dee.id, active: "false" }));
    const off = await row(dee.id);
    expect(off.scheduleToken).not.toBe(dee.scheduleToken);
    expect(off.scheduleTokenHash).toBe(sha256(off.scheduleToken));
    expect(await data.personByScheduleToken(dee.scheduleToken)).toBeNull();
    // Turned off, even the new token shows nothing.
    expect(await data.personByScheduleToken(off.scheduleToken)).toBeNull();

    // Back on: the new link works, the old one doesn't.
    await actions.setPersonActive(form({ id: dee.id, active: "true" }));
    expect((await data.personByScheduleToken(off.scheduleToken))?.id).toBe(dee.id);
    expect(await data.personByScheduleToken(dee.scheduleToken)).toBeNull();

    await actions.setPersonActive(form({ id: dee.id, active: "false" }));
    const again = await row(dee.id);
    await actions.deletePerson(form({ id: dee.id }));
    const removed = await row(dee.id);
    expect(removed.removedAt).not.toBeNull();
    expect(removed.scheduleToken).not.toBe(again.scheduleToken);
  });
});

describe("offline call sheet", () => {
  it("takes the link's token in a header, not the address", async () => {
    const { GET } = await import("@/app/api/call-sheet/route");
    await signInAs(null);
    expect((await GET(new Request(`http://x/api/call-sheet?token=${d.ann.scheduleToken}`))).status).toBe(401);
    const res = await GET(new Request("http://x/api/call-sheet", { headers: { "x-schedule-token": d.ann.scheduleToken } }));
    expect(res.status).toBe(200);
    expect((await res.json()).name).toBe("Ann Tester");
    expect((await GET(new Request("http://x/api/call-sheet", { headers: { "x-schedule-token": "f".repeat(32) } }))).status).toBe(401);
  });
});

describe("0062 migration", () => {
  it("fills in every hash and gives people already turned off or removed a new token", async () => {
    const folder = path.join(__dirname, "..", "drizzle");
    const files = readdirSync(folder)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    const run = async (db: PGlite, file: string) => {
      for (const statement of readFileSync(path.join(folder, file), "utf8").split("--> statement-breakpoint"))
        if (statement.trim()) await db.exec(statement);
    };
    const db = new PGlite();
    const target = files.findIndex((f) => f.startsWith("0062_"));
    for (const f of files.slice(0, target)) await run(db, f);
    await db.exec(`
      insert into people (first_name, last_name, email, schedule_token, active, removed_at) values
        ('Ann', 'Tester', 'ann@example.edu', '${"a".repeat(32)}', true, null),
        ('Ben', 'Tester', 'ben@example.edu', '${"b".repeat(32)}', false, null),
        ('Cal', 'Tester', 'cal@example.edu', '${"c".repeat(32)}', false, '2026-11-01 10:00:00');
    `);
    await run(db, files[target]);
    const { rows } = await db.query<{ first_name: string; schedule_token: string; schedule_token_hash: string }>(
      "select first_name, schedule_token, schedule_token_hash from people order by id",
    );
    for (const r of rows) expect(r.schedule_token_hash).toBe(sha256(r.schedule_token));
    expect(rows.map((r) => r.schedule_token === r.first_name[0].toLowerCase().repeat(32))).toEqual([true, false, false]);
    await expect(db.exec(`update people set schedule_token_hash = '${sha256("a".repeat(32))}' where first_name = 'Ben'`)).rejects.toThrow(
      /people_schedule_token_hash/,
    );
  });
});
