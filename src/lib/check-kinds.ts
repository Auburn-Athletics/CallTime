// What Check Schedule looks for (src/lib/schedule-check.ts), shared with its pop-up.

export type CheckKind = "open" | "hours" | "double" | "unavailable" | "qualified" | "cert" | "rate";

export type CheckIssue = {
  kind: CheckKind;
  /** One line saying what's wrong, like "Camera: 2 spots still open". */
  text: string;
  /** The game it's on, to open from the list. */
  eventId?: number;
  when: string;
};

/** Headings for each kind of problem, in the order the check lists them. */
export const CHECK_KINDS: { kind: CheckKind; label: string; hint: string }[] = [
  { kind: "open", label: "Unfilled spots", hint: "Spots with no one on them." },
  { kind: "double", label: "Double-booked", hint: "The same person on two shifts at once." },
  { kind: "unavailable", label: "Scheduled when unavailable", hint: "On a shift during their unavailable times, days off or leave." },
  { kind: "hours", label: "Over weekly hours", hint: "Scheduled past their weekly hour limit." },
  { kind: "qualified", label: "Not approved for the position", hint: "Not approved for that position on that show type." },
  { kind: "cert", label: "Certification not current", hint: "Missing a certification the position requires, or it will have expired by then." },
  { kind: "rate", label: "No pay rate", hint: "No rate set for that position and show type, so the shift pays nothing." },
];
