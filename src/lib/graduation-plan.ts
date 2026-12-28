import { today } from "@/lib/time";

/**
 * Graduation Planner (Reports, Jake 2026-12-27): who graduates in a term and which positions they are trained in.
 * It counts; it does not flag or judge (Jake skipped position warnings for now). Only students have a graduation date.
 */
export type PlanPerson = {
  id: number;
  name: string;
  type: string;
  graduationDate: string | null;
  positionIds: number[];
};
export type PlanPosition = { id: number; name: string };

export type PlanRow = {
  positionId: number;
  position: string;
  /** Everyone on the roster trained in the position now, graduating or not. */
  trainedNow: number;
  /** Of those, the students graduating in the term. */
  leaving: string[];
  /** Trained people still here once the term's graduates are gone. */
  trainedAfter: number;
};

export type GraduationPlan = {
  /** Terms ("YYYY-MM") that have at least one graduating student, in date order. */
  terms: string[];
  term: string | null;
  graduates: { id: number; name: string; positions: string[] }[];
  rows: PlanRow[];
  /** Students on the roster with no graduation date, so the report can say what it can't see. */
  noDate: number;
};

/** The month a stored graduation date ("2027-05-01") belongs to. */
export const gradMonth = (d: string) => d.slice(0, 7);

/** The term to open on: the next one that hasn't ended, or the last one when all are past. */
export function defaultTerm(terms: string[], day: string = today()) {
  return terms.find((t) => t >= day.slice(0, 7)) ?? terms[terms.length - 1] ?? null;
}

export function graduationPlan(people: PlanPerson[], positions: PlanPosition[], wanted?: string | null, day: string = today()): GraduationPlan {
  const students = people.filter((p) => p.type === "student");
  const terms = [...new Set(students.filter((p) => p.graduationDate).map((p) => gradMonth(p.graduationDate!)))].sort();
  const term = wanted && terms.includes(wanted) ? wanted : defaultTerm(terms, day);
  const leaving = new Set(students.filter((p) => term && p.graduationDate && gradMonth(p.graduationDate) === term).map((p) => p.id));
  const posName = new Map(positions.map((p) => [p.id, p.name]));

  const graduates = people
    .filter((p) => leaving.has(p.id))
    .map((p) => ({ id: p.id, name: p.name, positions: p.positionIds.map((id) => posName.get(id)).filter((n): n is string => !!n) }))
    .sort((a, b) => a.name.localeCompare(b.name));

  // Only the positions that lose someone, in the department's position order.
  const rows: PlanRow[] = [];
  for (const pos of positions) {
    const trained = people.filter((p) => p.positionIds.includes(pos.id));
    const going = trained.filter((p) => leaving.has(p.id));
    if (!going.length) continue;
    rows.push({
      positionId: pos.id,
      position: pos.name,
      trainedNow: trained.length,
      leaving: going.map((p) => p.name).sort((a, b) => a.localeCompare(b)),
      trainedAfter: trained.length - going.length,
    });
  }
  return { terms, term, graduates, rows, noDate: students.filter((p) => !p.graduationDate).length };
}
