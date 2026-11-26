import { desc, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { form, seedDepartment, signInAs } from "./harness";

// Leave changes from the fresh-eyes review (Jake, 2026-11-26): the approval says which shifts the person
// still has during the leave, so they can release or swap them from the Leave tab.

let d: Awaited<ReturnType<typeof seedDepartment>>;

beforeAll(async () => {
  d = await seedDepartment();
});

const lastNote = async (personId: number) =>
  (await d.db.select().from(d.s.notifications).where(eq(d.s.notifications.personId, personId)).orderBy(desc(d.s.notifications.id)).limit(1))[0];

describe("leave approval and shifts already on the schedule", () => {
  it("counts the published shifts inside the leave in the approval", async () => {
    const [event] = await d.db
      .insert(d.s.events)
      .values({ title: "Soccer", callTime: "2027-03-02 16:00:00", startsAt: "2027-03-02 18:00:00", endsAt: "2027-03-02 20:00:00" })
      .returning();
    const pub = "2026-11-20 10:00:00";
    await d.db.insert(d.s.shifts).values([
      {
        eventId: event.id,
        positionId: d.camera.id,
        personId: d.ann.id,
        status: "confirmed",
        startsAt: "2027-03-02 16:00:00",
        endsAt: "2027-03-02 20:00:00",
        publishedAt: pub,
      },
      {
        eventId: event.id,
        positionId: d.camera.id,
        personId: d.ann.id,
        status: "confirmed",
        startsAt: "2027-03-03 23:00:00",
        endsAt: "2027-03-04 01:00:00",
        publishedAt: pub,
      },
      // Not published yet, and outside the dates: neither counts.
      {
        eventId: event.id,
        positionId: d.director.id,
        personId: d.ann.id,
        status: "confirmed",
        startsAt: "2027-03-03 10:00:00",
        endsAt: "2027-03-03 12:00:00",
      },
      {
        eventId: event.id,
        positionId: d.camera.id,
        personId: d.ann.id,
        status: "confirmed",
        startsAt: "2027-03-04 10:00:00",
        endsAt: "2027-03-04 12:00:00",
        publishedAt: pub,
      },
    ]);
    const [leave] = await d.db
      .insert(d.s.leaveRequests)
      .values({ personId: d.ann.id, startDay: "2027-03-02", endDay: "2027-03-03", createdAt: "2026-11-26 10:00:00" })
      .returning();
    const { approveLeave } = await import("@/app/actions/leave");
    await signInAs(d.admin.id);
    await approveLeave(form({ id: leave.id }));
    expect((await lastNote(d.ann.id)).message).toMatch(/still on 2 shifts during it\. Release or swap them from the Leave tab/);
  });

  it("says nothing extra when there are no shifts in it", async () => {
    const [leave] = await d.db
      .insert(d.s.leaveRequests)
      .values({ personId: d.ben.id, startDay: "2027-03-02", endDay: "2027-03-03", createdAt: "2026-11-26 10:00:00" })
      .returning();
    const { approveLeave } = await import("@/app/actions/leave");
    await approveLeave(form({ id: leave.id }));
    const note = await lastNote(d.ben.id);
    expect(note.message).toMatch(/marked unavailable\.$/);
  });
});
