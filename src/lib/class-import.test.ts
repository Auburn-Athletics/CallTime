import { describe, expect, it } from "vitest";
import { parseClassCalendar } from "@/lib/class-import";

const cal = (...events: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...events, "END:VCALENDAR"].join("\r\n");
const ev = (...lines: string[]) => ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");
const Z = "America/Chicago";

describe("parseClassCalendar", () => {
  it("reads a weekly class with a zone, days and an end date", () => {
    const { classes, skipped } = parseClassCalendar(
      cal(
        ev(
          "SUMMARY:COMM 1000 Public\\, Speaking",
          "DTSTART;TZID=America/Chicago:20260818T093000",
          "DTEND;TZID=America/Chicago:20260818T104500",
          "RRULE:FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20261204T235959Z",
        ),
      ),
      "2026-11-17",
      Z,
    );
    expect(skipped).toBe(0);
    expect(classes).toEqual([
      {
        title: "COMM 1000 Public, Speaking",
        startDay: "2026-11-17",
        startTime: "09:30",
        endTime: "10:45",
        repeatDays: [2, 4],
        untilDay: "2026-12-04",
      },
    ]);
  });

  it("turns UTC and Windows zone names into department time, and ends with the semester when no end is given", () => {
    const { classes } = parseClassCalendar(
      cal(
        ev("SUMMARY:BIO 1010", "DTSTART:20260824T150000Z", "DTEND:20260824T155000Z", "RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR"),
        ev(
          "SUMMARY:HIST 1010",
          'DTSTART;TZID="Eastern Standard Time":20260825T130000',
          'DTEND;TZID="Eastern Standard Time":20260825T141500',
          "RRULE:FREQ=WEEKLY",
        ),
      ),
      "2026-09-01",
      Z,
    );
    expect(classes[0]).toMatchObject({ startTime: "10:00", endTime: "10:50", repeatDays: [1, 3, 5], untilDay: "2026-12-31" });
    expect(classes[1]).toMatchObject({ startTime: "12:00", endTime: "13:15", repeatDays: [2] });
  });

  it("leaves out one-off events, finished classes and odd repeats", () => {
    const { classes, skipped } = parseClassCalendar(
      cal(
        ev("SUMMARY:Final exam", "DTSTART:20261210T150000Z", "DTEND:20261210T170000Z"),
        ev("SUMMARY:Old class", "DTSTART:20260120T150000Z", "DTEND:20260120T160000Z", "RRULE:FREQ=WEEKLY;UNTIL=20260501T000000Z"),
        ev("SUMMARY:Every other week", "DTSTART:20260825T150000Z", "DTEND:20260825T160000Z", "RRULE:FREQ=WEEKLY;INTERVAL=2"),
        ev("SUMMARY:Cancelled", "STATUS:CANCELLED", "DTSTART:20260825T150000Z", "DTEND:20260825T160000Z", "RRULE:FREQ=WEEKLY"),
      ),
      "2026-11-17",
      Z,
    );
    expect(classes).toEqual([]);
    expect(skipped).toBe(2);
  });

  it("joins folded lines and works out an end from COUNT", () => {
    const { classes } = parseClassCalendar(
      cal(ev("SUMMARY:A very long", " class name", "DTSTART:20261116T150000Z", "DTEND:20261116T160000Z", "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4")),
      "2026-11-17",
      Z,
    );
    expect(classes[0]).toMatchObject({ title: "A very longclass name", startDay: "2026-11-17", untilDay: "2026-11-29" });
  });
});
