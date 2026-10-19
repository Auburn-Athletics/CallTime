import { afterEach, describe, expect, it } from "vitest";
import { dueMonths } from "./due-months";
import { DEFAULT_FEATURES, setFeatures } from "./features";
import { payBasis, payFor, pickRate, rateKindLabel, rateLabel } from "./pay";

afterEach(() => setFeatures(DEFAULT_FEATURES));

describe("employees clock in", () => {
  it("pays hourly rates by the hour while on", () => {
    expect(payFor({ basis: "hourly", cents: 1500 }, 4)).toBe(6000);
    expect(rateLabel({ basis: "vb", cents: 1400 })).toBe("$14.00/hr VB");
    expect(rateKindLabel("hourly")).toBe("Digital per hour");
  });

  it("turns every rate into a flat rate per shift when off", () => {
    setFeatures({ ...DEFAULT_FEATURES, clockIn: false });
    expect(payFor({ basis: "hourly", cents: 1500 }, 4)).toBe(1500);
    expect(payFor({ basis: "linear", cents: 7500 }, 4)).toBe(7500);
    expect(rateLabel({ basis: "hourly", cents: 1500 })).toBe("$15.00 digital");
    expect(rateLabel({ basis: "hourly", cents: 900, plain: true })).toBe("$9.00/shift");
    expect(rateKindLabel("vb")).toBe("VB per game");
  });
});

describe("WEP-AV rate", () => {
  it("pays WEP-AV shows their own hourly rate", () => {
    expect(payBasis("WEP-AV")).toBe("wepav");
    expect(payBasis("wep av")).toBe("wepav");
    expect(payBasis("Linear broadcast")).toBe("linear");
    expect(pickRate("WEP-AV", { hourly: 1500, vb: 1400, linear: 7500, football: 9000, wepav: 1700 })).toEqual({ basis: "wepav", cents: 1700 });
    expect(payFor({ basis: "wepav", cents: 1700 }, 2)).toBe(3400);
    expect(rateLabel({ basis: "wepav", cents: 1700 })).toBe("$17.00/hr WEP-AV");
    expect(rateKindLabel("wepav")).toBe("WEP-AV per hour");
  });
});

describe("availability due dates", () => {
  it("shows the next 3 months still waiting on availability", () => {
    expect(dueMonths({}, "2026-10-15")).toEqual(["2026-11", "2026-12", "2027-01"]);
    expect(dueMonths({ "2026-11": "2026-10-25" }, "2026-10-25")).toEqual(["2026-11", "2026-12", "2027-01"]);
  });

  it("moves on to the next month once a due date passes", () => {
    expect(dueMonths({ "2026-11": "2026-10-25" }, "2026-10-26")).toEqual(["2026-12", "2027-01", "2027-02"]);
  });
});
