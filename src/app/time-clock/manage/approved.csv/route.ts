import { punchesBetween } from "@/lib/data";
import { addDays, hoursBetween, today } from "@/lib/time";

const isDay = (v: string | null) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
const cell = (v: string | number | null) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Approved clock-ins as a spreadsheet for payroll (one row per clock-in). */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const from = isDay(q.get("from")) ? q.get("from")! : addDays(today(), -6);
  const to = isDay(q.get("to")) ? q.get("to")! : today();
  const showId = Number(q.get("show")) || undefined;
  const all = await punchesBetween(from, addDays(to, 1), { personId: Number(q.get("person")) || undefined, finishedOnly: true, approved: true });
  const rows = (showId ? all.filter((p) => p.showTypeId === showId) : all).reverse();
  const lines = [
    ["Last name", "First name", "Clock in", "Clock out", "Hours", "Show type", "Position", "Game", "Notes", "Approved"],
    ...rows.map((p) => [
      p.lastName,
      p.firstName,
      p.clockIn.slice(0, 16),
      p.clockOut!.slice(0, 16),
      hoursBetween(p.clockIn, p.clockOut!).toFixed(2),
      p.showTypeName,
      p.positionName,
      p.title,
      p.notes,
      p.approvedAt?.slice(0, 16) ?? "",
    ]),
  ];
  return new Response(lines.map((l) => l.map(cell).join(",")).join("\n") + "\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="approved-hours-${from}-to-${to}.csv"`,
    },
  });
}
