import { sql } from "drizzle-orm";
import { typeLabel } from "@/lib/employee-types";
import { getDb } from "@/db";
import { notificationOptOuts, pushSubscriptions } from "@/db/schema";
import { Avatar } from "@/components/ui";
import { listPeople } from "@/lib/data";
import { emailConfigured } from "@/lib/email";
import { eventsFor } from "@/lib/notify-options";
import { isDemo } from "@/lib/demo-mode";
import { SendSetupSteps } from "./send-setup-steps";

/**
 * Notifications (Jake, 2026-10-19): whether every employee can get email and
 * push. Push works per device and only after the employee turns it on there,
 * so this lists who has, and can email the rest the steps.
 */
export async function NotificationReadiness() {
  const db = await getDb();
  const [staff, devices, offs] = await Promise.all([
    listPeople(),
    db
      .select({ personId: pushSubscriptions.personId, n: sql<number>`count(*)::int` })
      .from(pushSubscriptions)
      .groupBy(pushSubscriptions.personId),
    db.select().from(notificationOptOuts),
  ]);
  const staffAdmin = new Set(staff.filter((p) => p.role === "admin").map((p) => p.id));
  const deviceCount = new Map(devices.map((d) => [d.personId, d.n]));
  const alertsOn = (personId: number, channel: "email" | "push") =>
    eventsFor(staffAdmin.has(personId)).filter((e) => !offs.some((o) => o.personId === personId && o.channel === channel && o.event === e.id)).length;
  const rows = staff
    .map((p) => ({
      p,
      email: !!p.email && alertsOn(p.id, "email") > 0,
      emailAlerts: alertsOn(p.id, "email"),
      devices: deviceCount.get(p.id) ?? 0,
      pushAlerts: alertsOn(p.id, "push"),
    }))
    .map((r) => ({ ...r, push: r.devices > 0 && r.pushAlerts > 0 }))
    .sort((a, b) => Number(a.push) - Number(b.push) || a.p.name.localeCompare(b.p.name));
  const withPush = rows.filter((r) => r.push).length;
  const withEmail = rows.filter((r) => r.email).length;
  const missing = rows.filter((r) => !r.push && r.p.email).length;
  const mailOn = emailConfigured() && !isDemo();

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Tile label="Can get push notifications" value={`${withPush} of ${rows.length}`} good={withPush === rows.length} />
        <Tile label="Can get email" value={`${withEmail} of ${rows.length}`} good={withEmail === rows.length} />
        <Tile label="Email sending" value={mailOn ? "Working" : isDemo() ? "Off on the demo" : "Not set up"} good={mailOn} />
      </div>

      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
          <div>
            <h2 className="font-semibold">Who Can Get Notifications</h2>
            <p className="max-w-2xl text-sm text-slate-500">
              Push works on each phone or computer once the employee turns it on there, in Profile › Notifications. On iPhone they first add CallTime
              to their Home Screen (Share › Add to Home Screen) and open it from there. Employees can tap Send Me a Test to check.
            </p>
          </div>
          {missing > 0 && <SendSetupSteps count={missing} disabled={!mailOn} />}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">Employee</th>
                <th className="px-4 py-2 font-medium">Push</th>
                <th className="px-4 py-2 font-medium">Devices</th>
                <th className="px-4 py-2 font-medium">Email</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.p.id}>
                  <td className="px-4 py-2">
                    <span className="flex items-center gap-2.5">
                      <Avatar person={r.p} size={28} />
                      <span>
                        <span className="block font-medium">{r.p.name}</span>
                        <span className="block text-xs text-slate-500">{r.p.type ? typeLabel(r.p.type, r.p.employeeTypeId) : ""}</span>
                      </span>
                    </span>
                  </td>
                  <td className="px-4 py-2">
                    <Status
                      ok={r.push}
                      text={
                        r.push
                          ? `On · ${r.pushAlerts} of ${eventsFor(r.p.role === "admin").length} alerts`
                          : r.devices
                            ? "Alerts all turned off"
                            : "Not turned on"
                      }
                    />
                  </td>
                  <td className="px-4 py-2 tabular-nums" data-sort-value={r.devices}>
                    {r.devices || "—"}
                  </td>
                  <td className="px-4 py-2">
                    <Status
                      ok={r.email}
                      text={
                        !r.p.email
                          ? "No email address"
                          : r.email
                            ? `On · ${r.emailAlerts} of ${eventsFor(r.p.role === "admin").length} alerts`
                            : "Alerts all turned off"
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Tile({ label, value, good }: { label: string; value: string; good: boolean }) {
  return (
    <div className={`card p-4 ${good ? "" : "border-amber-200 bg-amber-50"}`}>
      <p className="text-xs text-slate-600">{label}</p>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Status({ ok, text }: { ok: boolean; text: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 ${ok ? "text-emerald-800" : "text-amber-800"}`}>
      <span aria-hidden className={`h-2 w-2 rounded-full ${ok ? "bg-emerald-600" : "bg-amber-500"}`} />
      {text}
    </span>
  );
}
