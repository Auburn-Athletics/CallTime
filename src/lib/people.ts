import type { PersonType } from "@/db/schema";

export const PERSON_TYPE_LABEL: Record<PersonType, string> = {
  full_time: "Full-time",
  tes: "TES",
  student: "Student",
};

export const PERSON_TYPES = Object.keys(PERSON_TYPE_LABEL) as PersonType[];
