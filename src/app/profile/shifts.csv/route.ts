import { shiftsWorked } from "@/lib/data";
import { currentPerson } from "@/lib/session";
import { addDays, hoursBetween, nowLocal, today } from "@/lib/time";

const isDay = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

function cell(v: string | number) {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The signed-in person's shifts worked between two dates, as a spreadsheet (My profile › Download Shifts Worked). */
export async function GET(req: Request) {
  const me = await currentPerson();
  if (!me) return new Response("Sign in to download your shifts.", { status: 401 });
  const url = new URL(req.url);
  const fromParam = url.searchParams.get("from");
  const toParam = url.searchParams.get("to");
  const to = isDay(toParam) ? toParam : today();
  // No start date: everything since they joined.
  const from = isDay(fromParam) ? fromParam : me.joinedOn;
  const list = await shiftsWorked(me.id, from, addDays(to, 1), nowLocal());

  const total = list.reduce((n, s) => n + hoursBetween(s.startsAt, s.endsAt), 0);
  const rows = [
    ["Date", "Event", "Show type", "Position", "Start", "End", "Hours"],
    ...list.map((s) => [
      s.startsAt.slice(0, 10),
      s.title,
      s.showType ?? "",
      s.positionName,
      s.startsAt.slice(11, 16),
      s.endsAt.slice(11, 16),
      hoursBetween(s.startsAt, s.endsAt).toFixed(2),
    ]),
    ["Total", `${list.length} shifts`, "", "", "", "", total.toFixed(2)],
  ];
  const body = rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="shifts-worked-${from}-to-${to}.csv"`,
    },
  });
}
