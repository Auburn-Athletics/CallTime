import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { form, seedDepartment, signInAs } from "./harness";

// Synced calendar feed (Jake, 2026-11-20): each person's own private calendar link, separate from the My schedule
// link, that calendar apps keep fetching; resettable by its owner or an administrator.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let feed: typeof import("@/lib/calendar-feed");
let route: typeof import("@/app/calendar/[file]/route");
let actions: typeof import("@/app/actions");

const row = async (id: number) => (await d.db.select().from(d.s.people).where(eq(d.s.people.id, id)))[0];
const get = (token: string, headers: Record<string, string> = {}) =>
  route.GET(new Request(`https://calltime.test/calendar/${token}.ics`, { headers }), { params: Promise.resolve({ file: `${token}.ics` }) });

beforeAll(async () => {
  d = await seedDepartment();
  feed = await import("@/lib/calendar-feed");
  route = await import("@/app/calendar/[file]/route");
  actions = await import("@/app/actions");
  const { addDays, today } = await import("@/lib/time");
  const day = addDays(today(), 3);
  const [event] = await d.db
    .insert(d.s.events)
    .values({
      title: "Soccer vs. Lakeview",
      showTypeId: d.show.id,
      callTime: `${day} 16:00:00`,
      startsAt: `${day} 18:00:00`,
      endsAt: `${day} 21:00:00`,
    })
    .returning();
  await d.db.insert(d.s.shifts).values([
    {
      eventId: event.id,
      positionId: d.camera.id,
      personId: d.ann.id,
      status: "confirmed",
      startsAt: `${day} 16:00:00`,
      endsAt: `${day} 21:00:00`,
      publishedAt: `${day} 00:00:00`,
    },
    // Not published yet: stays off the calendar.
    { eventId: event.id, positionId: d.director.id, personId: d.ann.id, status: "confirmed", startsAt: `${day} 17:00:00`, endsAt: `${day} 21:00:00` },
  ]);
});

describe("calendar link", () => {
  it("is made the first time it's needed, then stays the same", async () => {
    expect((await row(d.ann.id)).calendarToken).toBeNull();
    const token = await feed.calendarToken(await row(d.ann.id));
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    const saved = await row(d.ann.id);
    // Stored encrypted, looked up by hash.
    expect(saved.calendarToken).not.toContain(token);
    expect(saved.calendarTokenHash).toBe(feed.hashCalendarToken(token!));
    expect(await feed.calendarToken(saved)).toBe(token);
  });

  it("serves published shifts only, as a calendar, and answers 304 when nothing changed", async () => {
    const token = (await feed.calendarToken(await row(d.ann.id)))!;
    const res = await get(token);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/^text\/calendar/);
    const body = await res.text();
    expect(body).toContain("BEGIN:VCALENDAR");
    expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(body).toContain("Soccer vs. Lakeview");
    const again = await get(token, { "If-None-Match": res.headers.get("etag")! });
    expect(again.status).toBe(304);
  });

  it("refuses unknown or malformed tokens", async () => {
    expect((await get("0".repeat(32))).status).toBe(404);
    expect((await get("not-a-token")).status).toBe(404);
  });

  it("isn't changed by resetting the My schedule link", async () => {
    const token = (await feed.calendarToken(await row(d.ann.id)))!;
    await signInAs(d.admin.id);
    await actions.resetScheduleLink(form({ id: d.ann.id }));
    expect((await get(token)).status).toBe(200);
  });

  it("can be reset by its owner, and the old one stops working", async () => {
    const old = (await feed.calendarToken(await row(d.ann.id)))!;
    await signInAs(d.ann.id);
    await actions.resetCalendarLink(form({}));
    const fresh = (await feed.calendarToken(await row(d.ann.id)))!;
    expect(fresh).not.toBe(old);
    expect((await get(old)).status).toBe(404);
    expect((await get(fresh)).status).toBe(200);
  });

  it("can't be reset for someone else unless you're an administrator", async () => {
    const before = (await row(d.ann.id)).calendarTokenHash;
    await signInAs(d.ben.id);
    await expect(actions.resetCalendarLink(form({ id: d.ann.id }))).rejects.toThrow();
    await signInAs(d.sched.id);
    await expect(actions.resetCalendarLink(form({ id: d.ann.id }))).rejects.toThrow();
    expect((await row(d.ann.id)).calendarTokenHash).toBe(before);
    await signInAs(d.admin.id);
    await actions.resetCalendarLink(form({ id: d.ann.id }));
    expect((await row(d.ann.id)).calendarTokenHash).not.toBe(before);
  });

  it("stops working when the person is turned off", async () => {
    const token = (await feed.calendarToken(await row(d.ben.id)))!;
    expect((await get(token)).status).toBe(200);
    await d.db.update(d.s.people).set({ active: false }).where(eq(d.s.people.id, d.ben.id));
    expect((await row(d.ben.id)).calendarTokenHash).toBeNull();
    expect((await get(token)).status).toBe(404);
    expect(await feed.calendarToken(await row(d.ben.id))).toBeNull();
  });
});
