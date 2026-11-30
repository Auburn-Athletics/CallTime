import type { PersonType } from "@/db/schema";
import { PERSON_TYPE_LABEL } from "@/lib/people";

// Employee types (Staff › Employee Types, Jake 2026-10-21). Each department names
// its own, and each works like one of the four built-in kinds (people.type), which
// still decides pay, weekly hour limits and the student fields. The server loads
// the list with the time settings (src/db/index.ts) and the root layout hands the
// same list to the browser, so labels read the same on both sides.

export type EmployeeType = {
  id: number;
  name: string;
  worksLike: PersonType;
  /** Its own rules (Jake, 2026-11-01): null or "" follows what it works like. */
  paid?: boolean | null;
  hourLimit?: string;
  kronosId?: string;
};

/** What each built-in kind means, for the Works Like picker. */
export const WORKS_LIKE: { type: PersonType; label: string; detail: string }[] = [
  { type: "student", label: "Student", detail: "Paid the position rates. Needs a Banner ID and expected graduation." },
  { type: "tes", label: "TES", detail: "Paid the position rates, and the TES rate on hourly-only positions." },
  { type: "psc", label: "PSC", detail: "Paid the position rates, or their own PSC rate when one is set." },
  { type: "full_time", label: "Full-time", detail: "Not paid per shift. Shifts show $0." },
];

const holder = globalThis as unknown as { __EMPLOYEE_TYPES?: EmployeeType[] };
const BUILT_IN: EmployeeType[] = WORKS_LIKE.map((w, i) => ({ id: -1 - i, name: PERSON_TYPE_LABEL[w.type], worksLike: w.type }));

/** The department's employee types in their order. */
export const employeeTypeList = (): EmployeeType[] => (holder.__EMPLOYEE_TYPES?.length ? holder.__EMPLOYEE_TYPES : BUILT_IN);
export function setEmployeeTypes(list: EmployeeType[]) {
  holder.__EMPLOYEE_TYPES = list;
}

/** The first employee type that works like `type`. */
export const employeeTypeFor = (type: PersonType) => employeeTypeList().find((t) => t.worksLike === type) ?? null;

/** Someone's employee type by name: their own pick, else the first type that works like their kind. */
export function typeLabel(type: PersonType | null | undefined, employeeTypeId?: number | null): string {
  const list = employeeTypeList();
  const own = employeeTypeId != null ? list.find((t) => t.id === employeeTypeId) : undefined;
  if (own) return own.name;
  if (!type) return "";
  return employeeTypeFor(type)?.name ?? PERSON_TYPE_LABEL[type];
}

/** Someone's own employee type, when they have one picked. */
export const ownEmployeeType = (employeeTypeId: number | null | undefined) =>
  employeeTypeId == null ? undefined : employeeTypeList().find((t) => t.id === employeeTypeId);

/**
 * Whether someone clocks in (Nov 30 list, Jake): full-time staff don't, so they're never counted as missing, late or
 * without a clock-in on any list or report.
 */
export const clocksIn = (type: PersonType | string | null | undefined) => type !== "full_time";

/** Whether someone is paid for their shifts: their employee type's Paid setting, else not when they work like Full-time. */
export const isPaid = (type: PersonType | string | null | undefined, employeeTypeId?: number | null) => {
  const own = ownEmployeeType(employeeTypeId);
  return own?.paid != null ? own.paid : type !== "full_time";
};

/** Which ID goes to Kronos: the employee type's pick, else the Banner ID for students and the Employee ID for everyone else. */
export const kronosIdKind = (type: PersonType | string | null | undefined, employeeTypeId?: number | null): "banner" | "employee" => {
  const own = ownEmployeeType(employeeTypeId)?.kronosId;
  return own === "banner" || own === "employee" ? own : type === "student" ? "banner" : "employee";
};

/** The employee type's own weekly hour limit: undefined to use its works-like limit, null for no limit. */
export const typeHourLimit = (employeeTypeId: number | null | undefined): number | null | undefined => {
  const v = ownEmployeeType(employeeTypeId)?.hourLimit ?? "";
  if (v === "none") return null;
  const n = Number(v);
  return v !== "" && Number.isFinite(n) && n > 0 ? n : undefined;
};

/** Display label of a person row: `typeLabel` for anything with type and employeeTypeId. */
export const personTypeLabel = (p: { type: PersonType | null; employeeTypeId?: number | null }) => typeLabel(p.type, p.employeeTypeId);
