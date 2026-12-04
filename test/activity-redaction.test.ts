import { describe, expect, it } from "vitest";
import { isPayAction, scrubAuditText } from "@/lib/audit";

// Campus IT advice (Dec 4 2026): pay rates and personal details stay out of the activity log.
describe("activity log redaction", () => {
  it("blanks dollar amounts and email addresses", () => {
    expect(scrubAuditText("Digital from $12.50 to $1,400.00, VB from no rate to $ 10")).toBe(
      "Digital from [amount] to [amount], VB from no rate to [amount]",
    );
    expect(scrubAuditText("Changed their email from ann@auburn.edu to Ben.Tester+x@example.edu.")).toBe(
      "Changed their email from [email] to [email].",
    );
  });
  it("leaves ordinary entries alone", () => {
    expect(scrubAuditText("Published Football vs. Georgia: 12 shifts.")).toBe("Published Football vs. Georgia: 12 shifts.");
  });
  it("marks pay entries so a game's History can hide them from schedulers", () => {
    for (const a of ["pay.game_rate", "rates.changed", "pay.rate_type", "payroll.closed", "person.positions"]) expect(isPayAction(a)).toBe(true);
    for (const a of ["crew.saved", "schedule.published", "person.email"]) expect(isPayAction(a)).toBe(false);
  });
});
