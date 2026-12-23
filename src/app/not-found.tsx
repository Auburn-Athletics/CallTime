import Link from "next/link";

export const metadata = { title: "Page not found" };

/** A link to a game, person or page that doesn't exist (anymore). */
export default function NotFound() {
  return (
    <div className="card mx-auto mt-10 max-w-md p-6 text-center">
      <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-brand-light text-brand" aria-hidden>
        <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5" />
        </svg>
      </span>
      <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="mt-2 text-sm text-slate-600">
        This page doesn&apos;t exist. If it was a game or a person, it may have been deleted. Check the link, or start from the Dashboard.
      </p>
      <div className="mt-5 flex justify-center">
        <Link href="/" className="btn-primary">
          Go to the Dashboard
        </Link>
      </div>
    </div>
  );
}
