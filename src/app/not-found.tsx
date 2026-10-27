import Link from "next/link";

export const metadata = { title: "Page not found" };

/** A link to a game, person or page that doesn't exist (anymore). */
export default function NotFound() {
  return (
    <div className="card mx-auto mt-10 max-w-md p-6 text-center">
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
