import { atLeast, viewer } from "@/lib/permissions";
import { scheduleForExport } from "@/lib/schedule-export";
import { timePrefs } from "@/lib/time";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "4:30 PM" (or "16:30" with the 24-hour format), which spreadsheets read as a time. */
function clock(local: string) {
  const [h, m] = local.slice(11, 16).split(":").map(Number);
  if (timePrefs().timeFormat === "24") return local.slice(11, 16);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

function cell(v: string | number) {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Schedule › Tools › Export Schedule: one row per shift in view, open spots included, for Excel or Sheets. */
export async function GET(req: Request) {
  if (!atLeast(await viewer(), "scheduler")) return new Response("Sign in as a scheduler or administrator to export the schedule.", { status: 403 });
  const { from, last, games, hours } = await scheduleForExport(new URL(req.url).searchParams);
  const rows = [
    ["Date", "Day", "Game", "Show Type", "Venue", "Position", "Employee", "Call Time", "End Time", "Hours", "Status"],
    ...games.flatMap((g) =>
      g.shifts.map((s) => [
        s.startsAt.slice(0, 10),
        WEEKDAYS[new Date(`${s.startsAt.slice(0, 10)}T00:00:00Z`).getUTCDay()],
        g.title,
        g.showTypeName ?? "",
        g.venue ?? "",
        s.positionName,
        s.personName ?? "",
        clock(s.startsAt),
        clock(s.endsAt),
        hours(s).toFixed(2),
        s.state,
      ]),
    ),
  ];
  // A byte order mark so Excel reads names with accents correctly.
  const body = "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="schedule-${from}-to-${last}.csv"`,
    },
  });
}
