import { beforeAll, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// Bulk Edit on the Schedule (Jake, 2026-11-26): check shifts (or Select All for a day) and change them together.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let time: typeof import("@/lib/time");
let data: typeof import("@/lib/data");
let day: string;
let game: number;

const shiftsOf = async (eventId: number) => (await data.getEvent(eventId))!.shifts;

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  time = await import("@/lib/time");
  data = await import("@/lib/data");
  await signInAs(d.admin.id);
  day = time.addDays(time.today(), 10);
  game = Number(
    (
      await redirectOf(
        actions.createEvent(
          form({
            title: "Bulk Game",
            showTypeId: d.show.id,
            day,
            start: "17:00",
            end: "20:00",
            [`pos-${d.camera.id}`]: "on",
            [`count-${d.camera.id}`]: 2,
            [`pos-${d.director.id}`]: "on",
            [`count-${d.director.id}`]: 1,
          }),
        ),
      )
    )
      .split("/")
      .pop()!
      .split("?")[0],
  );
  // Ann goes on camera and it's published, so she can see it.
  expect((await actions.saveCrew(null, form({ eventId: game, positionId: d.camera.id, personIds: [d.ann.id], intent: "publish" })))?.ok).toMatch(
    /^Published/,
  );
});

it("changes the times on every checked shift and leaves blank fields alone", async () => {
  const cams = (await shiftsOf(game)).filter((s) => s.positionId === d.camera.id);
  expect(cams).toHaveLength(2);
  const r = await actions.bulkEditShifts({ shiftIds: cams.map((s) => s.id), callTime: "15:30", endTime: "21:00" });
  expect(r.ok).toMatch(/^Changed 2 shifts/);
  const after = (await shiftsOf(game)).filter((s) => s.positionId === d.camera.id);
  for (const s of after) {
    expect(s.startsAt).toBe(`${day} 15:30:00`);
    expect(s.endsAt).toBe(`${day} 21:00:00`);
    // Changed shifts wait for Publish to tell the crew, like the crew picker.
    expect(s.publishedAt).toBeNull();
  }
  // Who's on them didn't change.
  expect(after.map((s) => s.personId).sort()).toEqual([d.ann.id, null].sort());
  // The director spot wasn't checked, so it kept its times.
  const dir = (await shiftsOf(game)).find((s) => s.positionId === d.director.id)!;
  expect(dir.startsAt).not.toBe(`${day} 15:30:00`);
});

it("runs an end time before the call time past midnight", async () => {
  const dir = (await shiftsOf(game)).find((s) => s.positionId === d.director.id)!;
  expect((await actions.bulkEditShifts({ shiftIds: [dir.id], callTime: "22:00", endTime: "01:00" })).ok).toBeTruthy();
  const after = (await shiftsOf(game)).find((s) => s.id === dir.id)!;
  expect(after.endsAt).toBe(`${time.addDays(day, 1)} 01:00:00`);
});

it("assigns a person, but not to two shifts at once or a position they aren't approved for", async () => {
  const cams = (await shiftsOf(game)).filter((s) => s.positionId === d.camera.id);
  const empty = cams.find((s) => !s.personId)!;
  expect((await actions.bulkEditShifts({ shiftIds: cams.map((s) => s.id), person: d.ben.id })).error).toMatch(/two of these shifts at once/);
  const dir = (await shiftsOf(game)).find((s) => s.positionId === d.director.id)!;
  expect((await actions.bulkEditShifts({ shiftIds: [dir.id], person: d.ben.id })).error).toMatch(/isn't approved/);
  expect((await actions.bulkEditShifts({ shiftIds: [empty.id], person: d.ben.id })).ok).toBeTruthy();
  const after = (await shiftsOf(game)).find((s) => s.id === empty.id)!;
  expect(after.personId).toBe(d.ben.id);
  expect(after.status).toBe("confirmed");
});

it("empties shifts and posts them as Open Shifts", async () => {
  const cams = (await shiftsOf(game)).filter((s) => s.positionId === d.camera.id);
  expect((await actions.bulkEditShifts({ shiftIds: cams.map((s) => s.id), person: "open", pickup: "yes" })).ok).toMatch(/^Changed 2/);
  for (const s of (await shiftsOf(game)).filter((s) => s.positionId === d.camera.id)) {
    expect(s.personId).toBeNull();
    expect(s.status).toBe("open");
    expect(s.pickup).toBe(true);
  }
});

it("asks for at least one change", async () => {
  const [s] = await shiftsOf(game);
  expect((await actions.bulkEditShifts({ shiftIds: [s.id] })).error).toMatch(/Change at least one thing/);
});

it("keeps schedulers to their own show types and positions", async () => {
  const ids = (await shiftsOf(game)).map((s) => s.id);
  await signInAs(d.sched.id);
  expect((await actions.bulkEditShifts({ shiftIds: ids, callTime: "12:00" })).error).toMatch(/Full-Time Staff permissions/);
  expect((await actions.bulkDeleteShifts({ shiftIds: ids })).error).toMatch(/Full-Time Staff permissions/);
  await signInAs(d.ben.id);
  await expect(actions.bulkEditShifts({ shiftIds: ids, callTime: "12:00" })).rejects.toThrow();
  await signInAs(d.admin.id);
});

it("deletes the checked shifts", async () => {
  const cams = (await shiftsOf(game)).filter((s) => s.positionId === d.camera.id);
  expect((await actions.bulkDeleteShifts({ shiftIds: cams.map((s) => s.id) })).ok).toBe("Deleted 2 shifts.");
  expect((await shiftsOf(game)).filter((s) => s.positionId === d.camera.id)).toHaveLength(0);
  expect(await shiftsOf(game)).toHaveLength(1);
});
