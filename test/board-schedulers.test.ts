import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { seedDepartment, signInAs } from "./harness";

// Jake, 2026-11-26: schedulers get the Game Day Board, read-only. Clock In and No-show stay with the Time Clock job.
let d: Awaited<ReturnType<typeof seedDepartment>>;

beforeAll(async () => {
  d = await seedDepartment();
});

describe("Game Day Board for schedulers", () => {
  it("opens for schedulers and up", () => {
    const src = readFileSync("src/app/time-clock/board/page.tsx", "utf8");
    expect(src).toContain('const me = await requirePage("scheduler")');
  });

  it("shows Clock In and No-show only to people with the Time Clock job", () => {
    const src = readFileSync("src/app/time-clock/board/page.tsx", "utf8");
    expect(src).toContain('const manage = can(me, "timeClock")');
    expect(src).toMatch(/manage && \(status === "late-missing"[^\n]*\n\s*<PunchForm/);
    expect(src).toMatch(/\{manage &&\s*\(status === "late-missing"[\s\S]*?<AttendanceActions/);
  });

  it("still refuses Clock In and No-show from a scheduler", async () => {
    const { clockForPerson, markAttendance } = await import("@/app/actions/timesheets");
    const { form } = await import("./harness");
    await signInAs(d.sched.id);
    await expect(clockForPerson(form({ personId: d.ann.id, intent: "in" }))).rejects.toThrow();
    await expect(markAttendance(form({ shiftId: 1, attendance: "no_show" }))).rejects.toThrow();
  });
});
