import { beforeAll, describe, expect, it, vi } from "vitest";
import { form, seedDepartment, signInAs } from "./harness";

// "What Changed This Week", the Wednesday 8 AM email to Jake (2026-10-21).

const sent: { to: string | null; subject: string; text: string }[] = [];
let failNext = false;
vi.mock("@/lib/email", () => ({
  emailConfigured: () => true,
  sendEmail: async (to: string | null, subject: string, text: string) => {
    if (failNext) {
      failNext = false;
      return false;
    }
    sent.push({ to, subject, text });
    return true;
  },
}));

let d: Awaited<ReturnType<typeof seedDepartment>>;
let ce: typeof import("@/lib/changes-email");

beforeAll(async () => {
  // No built-in address any more: it goes to CHANGES_EMAIL (security review, 2026-11-18).
  process.env.CHANGES_EMAIL = "video-office@example.edu";
  d = await seedDepartment();
  ce = await import("@/lib/changes-email");
});

describe("What Changed This Week", () => {
  it("saves feedback and feature requests and lists them by kind", async () => {
    await signInAs(d.ann.id);
    const { sendFeedback } = await import("@/app/feedback-actions");
    expect((await sendFeedback(null, form({ kind: "feature", name: "Ann", message: "A dark calendar" })))?.ok).toBeTruthy();
    expect((await sendFeedback(null, form({ kind: "feedback", name: "Ann", message: "Love it" })))?.ok).toBeTruthy();
    const rows = await d.db.select().from(d.s.feedback);
    expect(rows.map((r) => r.kind).sort()).toEqual(["feature", "feedback"]);
    const email = await ce.buildChangesEmail("2026-10-15", "2026-10-21", "2000-01-01 00:00:00", "2999-01-01 00:00:00");
    expect(email.text).toMatch(/All Permissions \(\d+\)\n- Oct/);
    expect(email.text).toMatch(/Administrators \(\d+\)/);
    expect(email.text).toMatch(/Full-Time Staff \(\d+\)/);
    expect(email.text).toMatch(/Employees \(\d+\)/);
    expect(email.text).toMatch(/Feature Requests \(1\)\n- Ann [^\n]*: A dark calendar/);
    expect(email.text).toMatch(/Feedback \(1\)\n- Ann [^\n]*: Love it/);
  });

  it("goes out Wednesdays from 8 AM, once, retries a failed send, and picks up where the last one left off", async () => {
    const before = sent.length;
    await ce.sendChangesEmail("2026-10-27 09:00:00"); // a Tuesday
    await ce.sendChangesEmail("2026-10-28 07:55:00"); // too early
    expect(sent.length).toBe(before);
    failNext = true;
    await ce.sendChangesEmail("2026-10-28 08:00:00");
    expect(sent.length).toBe(before);
    await Promise.all([ce.sendChangesEmail("2026-10-28 08:05:00"), ce.sendChangesEmail("2026-10-28 08:05:00")]);
    await ce.sendChangesEmail("2026-10-28 13:00:00");
    expect(sent.length).toBe(before + 1);
    // The first one covers the last seven days, today included.
    expect(sent.at(-1)!.subject).toMatch(/Oct 22 – Oct 28\)$/);
    expect(sent.at(-1)!.to).toBe("video-office@example.edu");
    // The next week starts the day after and stops at Tuesday.
    await ce.sendChangesEmail("2026-11-04 08:00:00");
    expect(sent.at(-1)!.subject).toMatch(/Oct 29 – Nov 3\)$/);
  });
});
