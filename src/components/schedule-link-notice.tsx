import Link from "next/link";

// The My schedule link only shows things (security review, 2026-11-18): src/lib/schedule-link.ts.

/** Where "Sign in" goes from a My schedule page: the sign-in page, then back to `path`. */
export const signInHref = (path: string) => `/sign-in?next=${encodeURIComponent(path)}`;

/** On a My schedule page opened without signing in (or signed in as someone else): sign in to make changes. */
export function SignInToChange({ path, firstName, someoneElse }: { path: string; firstName: string; someoneElse: boolean }) {
  return (
    <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="status">
      <p className="font-semibold">
        <Link href={signInHref(path)} className="underline hover:no-underline">
          {someoneElse ? `Sign in as ${firstName}` : "Sign in"}
        </Link>{" "}
        to clock in and make changes.
      </p>
      <p className="mt-1">
        This link only shows {someoneElse ? `${firstName}'s` : "your"} schedule. Clocking in, breaks, Running Late, picking up, releasing or
        swapping shifts, leave, availability and polls need you signed in.
      </p>
    </div>
  );
}

/** A My schedule link that doesn't work anymore: a year old, reset by an administrator, or the account turned off. */
export function ScheduleLinkGone() {
  return (
    <div className="mx-auto max-w-xl">
      <div className="card p-6 text-center">
        <h1 className="text-xl font-semibold">This link doesn&rsquo;t work anymore</h1>
        <p className="mt-2 text-sm text-slate-600">
          My schedule links stop working after a year, or when an administrator resets them. Sign in, then open My Schedule from your
          Profile to get your current link.
        </p>
        <Link href={signInHref("/profile")} className="btn-primary mt-4 inline-block">
          Sign in
        </Link>
      </div>
    </div>
  );
}
