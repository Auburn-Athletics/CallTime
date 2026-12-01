import { demoSignIn, type DemoRole } from "@/app/demo-actions";

const ROLES: { role: DemoRole; label: string; detail: string }[] = [
  { role: "admin", label: "Administrator", detail: "Everything: publishing, the time clock, payroll, reports and settings." },
  { role: "scheduler", label: "Full-Time Staff", detail: "Adds games and builds crews for the show types and positions they run." },
  { role: "employee", label: "Employee", detail: "Their schedule, clocking in, availability, and picking up shifts." },
];

/** The demo site's sign-in: one tap per role instead of an emailed code. */
export function DemoSignIn() {
  return (
    <div className="space-y-2">
      {ROLES.map((r) => (
        <form key={r.role} action={demoSignIn}>
          <input type="hidden" name="role" value={r.role} />
          <button className="w-full rounded-xl border border-slate-200 p-3 text-left hover:border-brand hover:bg-brand-light">
            <span className="block font-semibold">Sign in as {r.label}</span>
            <span className="block text-sm text-slate-500">{r.detail}</span>
          </button>
        </form>
      ))}
    </div>
  );
}
