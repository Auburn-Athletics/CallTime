import { isAdmin, viewer } from "@/lib/permissions";
import { payRateLookup, punchesBetween } from "@/lib/data";
import { payFor, RATE_KIND_LABEL } from "@/lib/pay";
import { addDays, hoursBetween, today } from "@/lib/time";

const isDay = (v: string | null) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
const cell = (v: string | number | null) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Approved clock-ins as a spreadsheet for payroll (one row per clock-in). */
export async function GET(req: Request) {
  if (!isAdmin(await viewer())) return new Response("Only administrators can download this.", { status: 403 });
  const q = new URL(req.url).searchParams;
  const from = isDay(q.get("from")) ? q.get("from")! : addDays(today(), -6);
  const to = isDay(q.get("to")) ? q.get("to")! : today();
  const showId = Number(q.get("show")) || undefined;
  const rateOf = await payRateLookup();
  const all = await punchesBetween(from, addDays(to, 1), { personId: Number(q.get("person")) || undefined, finishedOnly: true, approved: true });
  const rows = (showId ? all.filter((p) => p.showTypeId === showId) : all).reverse();
  const rate = (p: (typeof rows)[number]) => rateOf(p.personId, p.positionId, p.showTypeName);
  const lines = [
    ["Last name", "First name", "Clock in", "Clock out", "Hours", "Rate", "Rate type", "Pay", "Show type", "Position", "Game", "Notes", "Approved"],
    ...rows.map((p) => [
      p.lastName,
      p.firstName,
      p.clockIn.slice(0, 16),
      p.clockOut!.slice(0, 16),
      hoursBetween(p.clockIn, p.clockOut!).toFixed(2),
      rate(p) == null ? "" : (rate(p)!.cents / 100).toFixed(2),
      rate(p) ? RATE_KIND_LABEL[rate(p)!.basis] : "",
      rate(p) == null ? "" : (payFor(rate(p)!, hoursBetween(p.clockIn, p.clockOut!)) / 100).toFixed(2),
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
