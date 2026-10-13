import { isAdmin, viewer } from "@/lib/permissions";
import { scheduledHours } from "@/lib/data";
import { PERSON_TYPE_LABEL } from "@/lib/people";
import { csvResponse } from "../csv";
import { payrollWindow } from "../window";

/** Scheduled hours as a spreadsheet, one row per shift. */
export async function GET(req: Request) {
  if (!isAdmin(await viewer())) return new Response("Only administrators can download this.", { status: 403 });
  const q = new URL(req.url).searchParams;
  const { from, to, end } = payrollWindow({ from: q.get("from"), to: q.get("to") });
  const rows = await scheduledHours(from, end);
  return csvResponse(
    [
      ["Last name", "First name", "Status", "Date", "Start", "End", "Hours", "Show type", "Position", "Game"],
      ...rows.map((r) => [
        r.lastName,
        r.firstName,
        PERSON_TYPE_LABEL[r.type],
        r.startsAt.slice(0, 10),
        r.startsAt.slice(11, 16),
        r.endsAt.slice(11, 16),
        r.hours.toFixed(2),
        r.showTypeName,
        r.positionName,
        r.title,
      ]),
    ],
    `scheduled-hours-${from}-to-${to}.csv`,
  );
}
