import type { PersonType } from "@/db/schema";
import { PERSON_TYPE_LABEL } from "@/lib/people";

// Employee types (Staff › Employee Types, Jake 2026-10-21). Each department names
// its own, and each works like one of the four built-in kinds (people.type), which
// still decides pay, weekly hour limits and the student fields. The server loads
// the list with the time settings (src/db/index.ts) and the root layout hands the
// same list to the browser, so labels read the same on both sides.

export type EmployeeType = { id: number; name: string; worksLike: PersonType };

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

/** Display label of a person row: `typeLabel` for anything with type and employeeTypeId. */
export const personTypeLabel = (p: { type: PersonType | null; employeeTypeId?: number | null }) => typeLabel(p.type, p.employeeTypeId);
