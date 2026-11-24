// The columns Import Work History reads (src/lib/history-import.ts). Client-safe: the import form lists them.
export const HISTORY_FIELDS = [
  {
    key: "employee",
    label: "Employee",
    aliases: ["employee", "employee name", "name", "full name", "staff", "staff member", "user", "worker", "person", "assigned to"],
  },
  { key: "firstName", label: "First Name", aliases: ["first name", "first", "firstname", "given name"] },
  { key: "lastName", label: "Last Name", aliases: ["last name", "last", "lastname", "surname", "family name"] },
  { key: "email", label: "Email", aliases: ["email", "e-mail", "email address", "employee email"] },
  {
    key: "employeeId",
    label: "Employee ID",
    aliases: ["employee id", "eid", "emp id", "employee number", "employee no", "id number", "banner id", "payroll id", "badge"],
  },
  { key: "date", label: "Date", aliases: ["date", "shift date", "day", "work date", "start date", "date worked"] },
  {
    key: "start",
    label: "Start",
    aliases: ["start", "start time", "shift start", "starts", "from", "time in", "in", "clock in", "clock in time", "clocked in", "begin"],
  },
  {
    key: "end",
    label: "End",
    aliases: ["end", "end time", "shift end", "ends", "to", "time out", "out", "clock out", "clock out time", "clocked out", "finish"],
  },
  {
    key: "hours",
    label: "Hours",
    aliases: [
      "hours",
      "total hours",
      "hours worked",
      "worked hours",
      "paid hours",
      "regular hours",
      "scheduled hours",
      "length",
      "duration",
      "hrs",
      "total",
    ],
  },
  { key: "position", label: "Position", aliases: ["position", "position name", "schedule", "schedule name", "role", "job"] },
  { key: "showType", label: "Show Type", aliases: ["show type", "show", "production", "department", "group"] },
  { key: "title", label: "Shift Title", aliases: ["title", "shift title", "shift name", "event", "event name", "game", "shift"] },
  { key: "location", label: "Location", aliases: ["location", "remote site", "site", "venue", "facility"] },
  { key: "notes", label: "Notes", aliases: ["notes", "note", "comments", "shift notes"] },
] as const;
export type FieldKey = (typeof HISTORY_FIELDS)[number]["key"];
