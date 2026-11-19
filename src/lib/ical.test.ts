import { describe, expect, it } from "vitest";
import { buildCalendar } from "@/lib/ical";

describe("buildCalendar", () => {
  const shift = {
    id: 7,
    title: "Volleyball vs. LSU",
    positionName: "Camera",
    startsAt: "2026-10-17 17:00:00",
    endsAt: "2026-10-17 21:00:00",
    venue: "Neville Arena; Court 1",
    notes: "Park in lot B,\nbring a jacket",
  };

  it("writes each shift as an event in UTC", () => {
    const ics = buildCalendar("Ann's shifts", [shift], { host: "crew.example", now: Date.UTC(2026, 9, 14, 12) });
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("UID:shift-7@crew.example");
    expect(ics).toContain("DTSTART:20261017T220000Z");
    expect(ics).toContain("DTEND:20261018T020000Z");
    expect(ics).toContain("SUMMARY:Volleyball vs. LSU · Camera");
    expect(ics).toContain("LOCATION:Neville Arena\\; Court 1");
    expect(ics).toContain("DESCRIPTION:Park in lot B\\,\\nbring a jacket");
    expect(ics).toContain("DTSTAMP:20261014T120000Z");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("escapes backslashes, semicolons, commas and every kind of line break (RFC 5545)", () => {
    const ics = buildCalendar("x", [{ ...shift, venue: "A\\B; C, D", notes: "one\r\ntwo\rthree\nfour" }], { host: "h" }).replace(/\r\n /g, "");
    expect(ics).toContain("LOCATION:A\\\\B\\; C\\, D\r\n");
    expect(ics).toContain("DESCRIPTION:one\\ntwo\\nthree\\nfour\r\n");
  });

  it("keeps lines within 75 bytes", () => {
    const ics = buildCalendar("x", [{ ...shift, notes: "é".repeat(200) }], { host: "h" });
    for (const line of ics.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toContain(`DESCRIPTION:${"é".repeat(200)}`);
  });

  it("uses the standard-time offset after clocks fall back", () => {
    const ics = buildCalendar("x", [{ ...shift, startsAt: "2026-11-07 17:00:00", endsAt: "2026-11-07 21:00:00" }], { host: "h" });
    expect(ics).toContain("DTSTART:20261107T230000Z");
  });
});
