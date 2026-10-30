import { beforeAll, describe, expect, it } from "vitest";
import { form, seedDepartment, signInAs } from "./harness";

// Jake's Oct 30 asks: a show type pick on Shifts by Graduation, and Shift Details.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let boardId: number;

beforeAll(async () => {
  d = await seedDepartment();
  const [board] = await d.db.insert(d.s.showTypes).values({ name: "Videoboard", color: "emerald" }).returning();
  boardId = board.id;
  const games = await d.db
    .insert(d.s.events)
    .values([
      {
        title: "Digital Game",
        showTypeId: d.show.id,
        callTime: "2026-11-02 17:00:00",
        startsAt: "2026-11-02 18:00:00",
        endsAt: "2026-11-02 21:00:00",
      },
      { title: "Board Game", showTypeId: boardId, callTime: "2026-11-03 17:00:00", startsAt: "2026-11-03 18:00:00", endsAt: "2026-11-03 21:00:00" },
    ])
    .returning();
  await d.db.insert(d.s.shifts).values([
    {
      eventId: games[0].id,
      positionId: d.camera.id,
      personId: d.ann.id,
      status: "confirmed",
      startsAt: "2026-11-02 17:00:00",
      endsAt: "2026-11-02 21:00:00",
    },
    {
      eventId: games[1].id,
      positionId: d.camera.id,
      personId: d.ann.id,
      status: "confirmed",
      startsAt: "2026-11-03 17:00:00",
      endsAt: "2026-11-03 20:00:00",
    },
    {
      eventId: games[1].id,
      positionId: d.camera.id,
      personId: d.ben.id,
      status: "confirmed",
      startsAt: "2026-11-03 17:00:00",
      endsAt: "2026-11-03 20:00:00",
    },
  ]);
});

describe("shifts by graduation show type", () => {
  it("counts only the picked show type's shifts", async () => {
    const { hoursReport } = await import("@/lib/data");
    const all = await hoursReport("2026-11-01", "2026-11-08");
    expect(all.totals.reduce((n, t) => n + t.shifts, 0)).toBe(3);
    const board = await hoursReport("2026-11-01", "2026-11-08", boardId);
    expect(board.totals.reduce((n, t) => n + t.shifts, 0)).toBe(2);
    expect(board.totals.find((t) => t.personId === d.ann.id)?.hours).toBe(3);
    const digital = await hoursReport("2026-11-01", "2026-11-08", d.show.id);
    expect(digital.totals.map((t) => t.personId)).toEqual([d.ann.id]);
  });
});

describe("shift details", () => {
  it("only administrators save templates, one per show type and sport", async () => {
    const { saveShiftDetails } = await import("@/app/admin/shift-details-actions");
    await signInAs(d.sched.id);
    await expect(saveShiftDetails(null, form({ showTypeId: boardId, startAt: "Truck" }))).rejects.toThrow();

    await signInAs(d.admin.id);
    expect((await saveShiftDetails(null, form({ showTypeId: boardId }))).error).toMatch(/at least one/);
    expect(
      (
        await saveShiftDetails(
          null,
          form({ showTypeId: boardId, startAt: "Board control room", pass: "yes", passNote: "Media gate", dressCode: "Black polo" }),
        )
      ).ok,
    ).toMatch(/every Videoboard game/);
    expect((await saveShiftDetails(null, form({ showTypeId: boardId, startAt: "Somewhere else" }))).error).toMatch(/already/);
    expect((await saveShiftDetails(null, form({ showTypeId: boardId, sport: "Baseball", startAt: "Press box", pass: "no" }))).ok).toMatch(/Baseball/);
    expect((await saveShiftDetails(null, form({ showTypeId: boardId, sport: "baseball", dressCode: "Hat" }))).error).toMatch(/already/);
  });

  it("uses the sport's template first, and the show type's for anything it leaves blank", async () => {
    const { listShiftDetailTemplates, shiftDetailsFor } = await import("@/lib/shift-details");
    const t = await listShiftDetailTemplates();
    expect(shiftDetailsFor(t, { showTypeId: boardId, sport: "Baseball", title: "Baseball vs. LSU" })).toEqual({
      startAt: "Press box",
      pass: "no",
      passNote: "",
      dressCode: "Black polo",
      sport: "Baseball",
    });
    // No Sport field: the title names it.
    expect(shiftDetailsFor(t, { showTypeId: boardId, sport: null, title: "Baseball vs. LSU" })?.startAt).toBe("Press box");
    expect(shiftDetailsFor(t, { showTypeId: boardId, sport: "Volleyball", title: "Volleyball vs. Florida" })).toEqual({
      startAt: "Board control room",
      pass: "yes",
      passNote: "Media gate",
      dressCode: "Black polo",
      sport: "",
    });
    expect(shiftDetailsFor(t, { showTypeId: d.show.id, title: "Digital Game" })).toBeNull();
    // Gymnastics on Digital broadcast: games have no Sport field, so the title decides.
    const { saveShiftDetails } = await import("@/app/admin/shift-details-actions");
    await saveShiftDetails(null, form({ showTypeId: d.show.id, sport: "Gymnastics", startAt: "Neville Arena floor" }));
    let now = await listShiftDetailTemplates();
    expect(shiftDetailsFor(now, { showTypeId: d.show.id, sport: null, title: "Gymnastics vs. Georgia" })?.startAt).toBe("Neville Arena floor");
    expect(shiftDetailsFor(now, { showTypeId: d.show.id, sport: null, title: "Soccer vs. Georgia" })).toBeNull();
    await d.db.delete(d.s.shiftDetailTemplates).where((await import("drizzle-orm")).eq(d.s.shiftDetailTemplates.sport, "Gymnastics"));
    // No pass needed: pass details never show, even when typed in.
    await saveShiftDetails(null, form({ showTypeId: boardId, sport: "Soccer", pass: "no", passNote: "Media gate", startAt: "Field level" }));
    now = await listShiftDetailTemplates();
    expect(shiftDetailsFor(now, { showTypeId: boardId, sport: "Soccer", title: "Soccer vs. UGA" })).toMatchObject({ pass: "no", passNote: "" });
    await d.db.delete(d.s.shiftDetailTemplates).where((await import("drizzle-orm")).eq(d.s.shiftDetailTemplates.sport, "Soccer"));
    expect(shiftDetailsFor(t, { showTypeId: null, title: "Office Hours" })).toBeNull();
  });

  it("deletes a template", async () => {
    const { deleteShiftDetails } = await import("@/app/admin/shift-details-actions");
    const { listShiftDetailTemplates } = await import("@/lib/shift-details");
    const before = await listShiftDetailTemplates();
    await deleteShiftDetails(form({ id: before.find((x) => x.sport === "Baseball")!.id }));
    expect((await listShiftDetailTemplates()).map((x) => x.sport)).toEqual([""]);
  });

  it("copies one show type's templates to another", async () => {
    const { copyShiftDetails, saveShiftDetails } = await import("@/app/admin/shift-details-actions");
    const { listShiftDetailTemplates } = await import("@/lib/shift-details");
    await signInAs(d.sched.id);
    await expect(copyShiftDetails(null, form({ fromId: boardId, toId: d.show.id }))).rejects.toThrow();
    await signInAs(d.admin.id);
    await saveShiftDetails(null, form({ showTypeId: d.show.id, startAt: "Old spot" }));
    await saveShiftDetails(null, form({ showTypeId: d.show.id, sport: "Gymnastics", startAt: "Arena floor" }));
    expect((await copyShiftDetails(null, form({ fromId: boardId, toId: boardId }))).error).toMatch(/different/);
    expect((await copyShiftDetails(null, form({ fromId: boardId, toId: d.show.id }))).ok).toMatch(/Copied 1 template/);
    const mine = (await listShiftDetailTemplates()).filter((x) => x.showTypeId === d.show.id);
    expect(mine.map((x) => [x.sport, x.startAt])).toEqual([
      ["", "Board control room"],
      ["Gymnastics", "Arena floor"],
    ]);
    expect(mine[0]).toMatchObject({ pass: "yes", passNote: "Media gate", dressCode: "Black polo" });
  });
});
