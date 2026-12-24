import Link from "next/link";
import { formatDay } from "@/lib/time";

/**
 * Require 2-Step for Administrators (Dec 23 2026): a reminder before the start date, and a notice once it has begun and
 * their administrator access is paused. Both link to Profile › Sign-In, which always opens.
 */
export function TwoStepNotice({ state, startsOn }: { state: "due" | "blocked"; startsOn: string | null }) {
  const blocked = state === "blocked";
  return (
    <aside
      role={blocked ? "alert" : "status"}
      className={`mb-4 rounded-xl border px-4 py-3 text-sm ${blocked ? "border-red-300 bg-red-50 text-red-900" : "border-amber-300 bg-amber-50 text-amber-900"}`}
    >
      <p className="font-semibold">{blocked ? "Your administrator access is paused" : "Turn on 2-Step Sign-In for your administrator account"}</p>
      <p className="mt-1">
        {blocked
          ? "Administrators must use 2-Step Sign-In (an authenticator app) or Face ID. Until you turn one on, you can use CallTime as an employee."
          : `Starting ${startsOn ? formatDay(startsOn) : "soon"}, administrators must use 2-Step Sign-In (an authenticator app) or Face ID. It takes about a minute.`}{" "}
        <Link href="/profile#sign-in" className="font-medium underline">
          Set it up in Profile › Sign-In
        </Link>
      </p>
    </aside>
  );
}
