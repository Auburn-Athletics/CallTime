import { notFound } from "next/navigation";
import { getBranding } from "@/lib/settings";
import { formatShortDay, nowLocal, today } from "@/lib/time";
import { readVerifyCode, workHistory } from "@/lib/work-history";

export const metadata = { title: "Work History Check", robots: { index: false, follow: false } };

/**
 * The check link on a Work History PDF (Jake, 2026-11-17): anyone with the link sees the same totals straight from
 * the department's records, so an employer can trust the PDF. No contact details, pay or shift list.
 */
export default async function VerifyPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const personId = readVerifyCode(code);
  if (!personId) notFound();
  const [history, branding] = await Promise.all([workHistory(personId, nowLocal(), today()), getBranding()]);
  if (!history) notFound();
  const row = (label: string, value: string) => (
    <div className="flex justify-between gap-4 border-b border-slate-100 py-2 text-sm last:border-0">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
  return (
    <main className="mx-auto max-w-lg px-4 py-10">
      <div className="card overflow-hidden">
        <div className="bg-brand p-4 sm:p-6 text-white">
          <p className="text-xs font-semibold tracking-wide uppercase opacity-80">{branding.departmentName ?? "CallTime"}</p>
          <h1 className="mt-1 page-title-plain">{history.name}</h1>
          <p className="mt-1 text-sm opacity-90">✓ This work history matches our records.</p>
        </div>
        <dl className="p-4 sm:p-6">
          {row("Status", history.active ? "Current crew member" : "Former crew member")}
          {history.first && row("First shift", formatShortDay(history.first))}
          {history.last && row("Latest shift", formatShortDay(history.last))}
          {row("Games", String(history.games))}
          {row("Shifts", String(history.shifts))}
          {row("Hours", String(history.hours))}
          {history.positions.length > 0 && row("Positions", history.positions.map((p) => p.name).join(", "))}
          {history.certifications.length > 0 && row("Certifications", history.certifications.join(", "))}
        </dl>
      </div>
      <p className="mt-4 text-center text-xs text-slate-500">Checked {formatShortDay(`${today()} 00:00:00`)} · CallTime</p>
    </main>
  );
}
