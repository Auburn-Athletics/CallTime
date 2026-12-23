import Link from "next/link";
import { viewer } from "@/lib/permissions";

export const metadata = { title: "No access" };

const WHO: Record<string, string> = { admin: "administrators", scheduler: "full-time staff and administrators" };

/**
 * A page someone's role can't open (Nov 27 list, Jake): it says so on its own page, with where to go next,
 * instead of bouncing to the Dashboard with a banner that's easy to miss and dismiss.
 */
export default async function NoAccessPage({ searchParams }: { searchParams: Promise<{ need?: string; from?: string }> }) {
  const { need, from } = await searchParams;
  const me = await viewer();
  const who = WHO[need ?? ""] ?? "other roles";
  const page = from && /^\/[\w\-/]*$/.test(from) ? from : null;
  return (
    <div className="card mx-auto mt-10 max-w-md p-6 text-center">
      <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-brand-light text-brand" aria-hidden>
        <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 11V8a6 6 0 1112 0v3M5 11h14v9H5z" />
        </svg>
      </span>
      <h1 className="text-2xl font-semibold tracking-tight">You don&rsquo;t have access to this page</h1>
      <p className="mt-2 text-sm text-slate-600">
        {page ? (
          <>
            <span className="font-medium">{page}</span> is only for {who}.
          </>
        ) : (
          <>That page is only for {who}.</>
        )}{" "}
        {me ? "If you need it for your job, ask an administrator to change your role." : "Sign in with an account that has access."}
      </p>
      <div className="mt-5 flex justify-center gap-2">
        <Link href="/" className="btn-primary">
          Go to the Dashboard
        </Link>
        {!me && (
          <Link href="/sign-in" className="btn-secondary">
            Sign In
          </Link>
        )}
      </div>
    </div>
  );
}
