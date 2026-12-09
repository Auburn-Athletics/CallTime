import { supportContact } from "@/lib/contact";
import { systemStatus } from "@/lib/status";
import { formatDay, formatTime } from "@/lib/time";

export const metadata = { title: "Status" };
export const dynamic = "force-dynamic";

/** Is CallTime working right now? Open to anyone, so crews can check from any phone (Jake, 2026-10-21). */
export default async function StatusPage() {
  const [s, contact] = await Promise.all([systemStatus(), supportContact()]);
  const rows: { name: string; ok: boolean; detail: string }[] = [
    { name: "Website", ok: true, detail: "Pages are loading." },
    {
      name: "Database",
      ok: s.database,
      detail: s.database ? "Schedules, the time clock and sign-in are working." : "CallTime can't reach its data right now.",
    },
    {
      name: "Reminders and Emails",
      ok: s.reminders,
      detail: s.reminders
        ? `Shift reminders and emails are going out${s.lastRun ? ` (last checked ${formatTime(s.lastRun)})` : ""}.`
        : s.lastRun
          ? `Delayed: the last check was ${formatDay(s.lastRun)} at ${formatTime(s.lastRun)}.`
          : "Not running yet.",
    },
  ];
  const allOk = rows.every((r) => r.ok);
  return (
    <div className="mx-auto max-w-xl py-6">
      <h1 className="text-2xl font-semibold tracking-tight">CallTime Status</h1>
      <p className={`mt-3 rounded-xl px-4 py-3 font-medium ${allOk ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`} role="status">
        {allOk ? "Everything is working." : "Some things aren't working right now."}
      </p>
      <ul className="card mt-4 divide-y divide-slate-100">
        {rows.map((r) => (
          <li key={r.name} className="flex items-start gap-3 px-4 py-3">
            <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${r.ok ? "bg-emerald-500" : "bg-amber-500"}`} aria-hidden />
            <div>
              <p className="font-medium">
                {r.name} <span className="sr-only">{r.ok ? "working" : "not working"}</span>
              </p>
              <p className="text-sm text-slate-500">{r.detail}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-slate-500">
        No connection at the venue? Open CallTime anyway: your next two weeks of shifts are saved on your phone and show without service. Problem not
        listed here? Email{" "}
        <a href={`mailto:${contact.email}`} className="text-brand underline underline-offset-2">
          {contact.email}
        </a>
        .
      </p>
    </div>
  );
}
