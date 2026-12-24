import { describe, expect, it } from "vitest";
import { crewCallTimes, defaultCallRules, minutesBefore, ruleCallTime } from "@/lib/call-rules";
import { addDays, hoursBetween, weekStart } from "@/lib/time";

// Daylight saving time (starting prompt, Dec 23): the US clocks spring forward on Sun Mar 14, 2027 and fall back on
// Sun Nov 1, 2026, both at 2 AM. Call times, shift lengths and weeks must stay right around those two nights.

describe("call times counted back from game time across a clock change", () => {
  it("is unchanged on an ordinary game day, including the days clocks change", () => {
    expect(minutesBefore("2026-11-01 12:00:00", 360)).toBe("2026-11-01 06:00:00"); // football, fall-back Sunday
    expect(minutesBefore("2026-11-01 11:45:00", 300)).toBe("2026-11-01 06:45:00"); // 11:45 football start
    expect(minutesBefore("2027-03-14 12:00:00", 180)).toBe("2027-03-14 09:00:00"); // digital, spring-forward Sunday
    expect(minutesBefore("2027-03-13 18:00:00", 300)).toBe("2027-03-13 13:00:00"); // linear, the day before
  });

  it("counts real time when the interval crosses the 2 AM change", () => {
    // Spring forward: the 2 AM hour does not exist, so 3 real hours before 4:00 AM is 12:00 AM.
    expect(minutesBefore("2027-03-14 04:00:00", 180)).toBe("2027-03-14 00:00:00");
    // Fall back: 3:00 AM is 4 clock hours after midnight but 3 real hours after 1:00 AM (second pass).
    expect(minutesBefore("2026-11-01 03:00:00", 180)).toBe("2026-11-01 01:00:00");
  });
});

describe("rules and crews on clock-change days", () => {
  const show = [
    { id: 1, name: "Football Videoboard" },
    { id: 2, name: "Digital broadcast" },
  ];
  const positions = [{ id: 10, name: "Camera" }];
  const rules = defaultCallRules(show, positions);

  it("gives football 11:00 AM games on fall-back Sunday a 5 hour call", () => {
    const game = { showTypeId: 1, sport: "Football", startsAt: "2026-11-01 11:00:00" };
    expect(ruleCallTime(rules, game, 10)).toBe("2026-11-01 06:00:00");
  });

  it("keeps the crew's call time as the earliest position on spring-forward Sunday", () => {
    const game = { showTypeId: 2, sport: null, startsAt: "2027-03-14 15:00:00" };
    const { callTime, startOf } = crewCallTimes(rules, game, [10], "2027-03-14 12:00:00");
    expect(callTime).toBe("2027-03-14 12:00:00");
    expect(startOf(10)).toBe("2027-03-14 12:00:00");
  });
});

describe("shift lengths and weeks on clock-change days", () => {
  it("counts the lost and gained hour in an overnight shift", () => {
    expect(hoursBetween("2027-03-13 22:00:00", "2027-03-14 06:00:00")).toBe(7);
    expect(hoursBetween("2026-10-31 22:00:00", "2026-11-01 06:00:00")).toBe(9);
    expect(hoursBetween("2026-11-01 12:00:00", "2026-11-01 20:00:00")).toBe(8);
  });

  it("keeps weeks Sunday to Saturday across a change", () => {
    expect(weekStart("2026-11-01")).toBe("2026-11-01");
    expect(weekStart("2026-11-07")).toBe("2026-11-01");
    expect(weekStart("2027-03-14")).toBe("2027-03-14");
    expect(weekStart("2027-03-13")).toBe("2027-03-07");
    expect(addDays("2027-03-13", 1)).toBe("2027-03-14");
    expect(addDays("2026-10-31", 2)).toBe("2026-11-02");
  });
});
