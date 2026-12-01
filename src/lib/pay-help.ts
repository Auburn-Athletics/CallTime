/**
 * Plain-words help for terms that need explaining (Dec 1 list, Jake: hover help for words like VB, Adjusted Unit,
 * Call Time and Game Time). Keys are lower case; `helpFor` matches a term however it's capitalized or spaced.
 */
const HELP: Record<string, string> = {
  vb: "VB is videoboard. Videoboard shows are paid per hour at the position's VB rate.",
  digital: "Digital is the standard hourly rate. Any show type without its own rate type is paid per hour at this rate.",
  linear: "Linear shows are paid one flat amount per game, whatever the hours.",
  football: "Football games are paid one flat amount per game, whatever the hours.",
  "wep-av": "WEP-AV is paid per hour at its own rate.",
  tes: "TES (temporary employment services) staff have their own hourly rate.",
  students: "Student employees' hourly rate.",
  unit: "Units are an employee's pay in this period divided by the dollar amount of one unit (Admin settings › Scheduling).",
  units: "Units are an employee's pay in this period divided by the dollar amount of one unit (Admin settings › Scheduling).",
  "call time": "Call Time is when the crew is due to arrive and start work.",
  "game time": "Game Time is when the game or broadcast begins (on air), through when it ends.",
  "adjusted unit": "Adjusted Unit is Units rounded up to the next quarter, so 3.01 to 3.25 becomes 3.25.",
};

/** The help sentence for a term, or null when there isn't one. */
export function helpFor(term: string): string | null {
  const key = term.trim().toLowerCase().replace(/\s+/g, " ");
  if (HELP[key]) return HELP[key];
  // "Special Events Adjusted Unit", "WEP-AV Unit": a show type's own columns end in the same words.
  if (key.endsWith(" adjusted unit")) return HELP["adjusted unit"];
  if (key.startsWith("units (")) return HELP.units;
  if (key.endsWith(" unit")) return HELP.unit;
  return null;
}
