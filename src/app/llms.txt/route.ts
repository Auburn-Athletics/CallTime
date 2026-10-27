import { siteUrl } from "@/lib/seo";

/** llms.txt (2026-10-27): a plain summary of CallTime for AI assistants, in the llmstxt.org format. */
export function GET() {
  const base = siteUrl() ?? "";
  const body = `# CallTime

> Crew scheduling software for sports production departments. CallTime schedules camera operators, directors, replay, graphics and other crew by show type and position, clocks them in at call time, and turns approved hours into payroll. It runs in the web browser on computers, iPhones and Android phones.

Built for college athletics video and broadcast departments and production companies that staff linear broadcasts, digital streams, videoboards and special events with student and part-time crews.

## What it does

- Scheduling: each game lists the positions its show type needs; build the week by position or by person, then publish. Crew get their shifts by email and push notification.
- Crew picker: shows who is available, who is near their weekly hour limit, and who holds the certifications a position needs.
- Time clock: clock in at call time, take breaks, automatic clock-out; administrators approve time sheets.
- Payroll: hourly and flat per-game rates by show type, totals by pay period, export to CSV or Excel.
- Availability and leave: monthly availability with due dates, leave requests with approval.
- Shift release, pickup and swaps between coworkers, approved by an administrator.
- Reports: scheduled vs. actual hours and pay, late clock-ins, released shifts, trainings.
- Roles: employee, scheduler and administrator, plus custom roles.

## Pages

- [CallTime website](${base}/calltime): features, screenshots and Request a Demo
- [Privacy Policy](${base}/privacy)
- [Terms of Use](${base}/terms)
- [Accessibility](${base}/accessibility)
`;
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
