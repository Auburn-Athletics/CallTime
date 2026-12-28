import { describe, expect, it } from "vitest";
import { defaultTerm, graduationPlan, type PlanPerson } from "@/lib/graduation-plan";

// Graduation Planner (Jake, 2026-12-27): counts who graduates in a term and what each position has left.

const positions = [
  { id: 1, name: "Camera" },
  { id: 2, name: "Replay" },
  { id: 3, name: "Audio" },
];
const person = (id: number, name: string, type: string, graduationDate: string | null, positionIds: number[]): PlanPerson => ({
  id,
  name,
  type,
  graduationDate,
  positionIds,
});
const roster = [
  person(1, "Ann Adams", "student", "2027-05-01", [1, 2]),
  person(2, "Bo Brown", "student", "2027-05-01", [2]),
  person(3, "Cy Clark", "student", "2027-12-01", [1, 3]),
  person(4, "Di Dunn", "tes", null, [1, 2]),
  person(5, "Ed Eaton", "student", null, [3]),
];

describe("graduation planner", () => {
  it("lists only the positions that lose someone, with before and after counts", () => {
    const plan = graduationPlan(roster, positions, "2027-05", "2026-12-27");
    expect(plan.term).toBe("2027-05");
    expect(plan.graduates.map((g) => g.name)).toEqual(["Ann Adams", "Bo Brown"]);
    expect(plan.rows.map((r) => [r.position, r.trainedNow, r.leaving, r.trainedAfter])).toEqual([
      ["Camera", 3, ["Ann Adams"], 2],
      ["Replay", 3, ["Ann Adams", "Bo Brown"], 1],
    ]);
  });

  it("opens on the next term that hasn't ended and falls back to the last one", () => {
    expect(graduationPlan(roster, positions, null, "2026-12-27").term).toBe("2027-05");
    expect(defaultTerm(["2026-05", "2026-12"], "2027-01-10")).toBe("2026-12");
    expect(defaultTerm([], "2027-01-10")).toBeNull();
  });

  it("ignores an unknown term and counts students with no date, never staff", () => {
    const plan = graduationPlan(roster, positions, "1999-01", "2026-12-27");
    expect(plan.term).toBe("2027-05");
    expect(plan.noDate).toBe(1);
  });

  it("only students graduate, even if staff carry a date", () => {
    const plan = graduationPlan([person(9, "Fay Ford", "tes", "2027-05-01", [1])], positions, null, "2026-12-27");
    expect(plan.term).toBeNull();
    expect(plan.rows).toEqual([]);
  });
});
