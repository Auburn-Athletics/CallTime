import Link from "next/link";
import { resetDemo } from "@/app/demo-actions";
import { PhoneViewToggle } from "@/components/phone-view-toggle";

/** A strip across the top of every page of the demo site, so no one mistakes it for a real department. */
export function DemoBanner({ admin, signedIn }: { admin: boolean; signedIn: boolean }) {
  return (
    <div
      role="region"
      aria-label="Demo site"
      className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-amber-300 px-4 py-1.5 text-center text-xs font-medium text-amber-950 print:hidden"
    >
      <span>
        <strong>Demo site.</strong> Everyone and everything here is made up, nothing is emailed, and it starts over every night.
      </span>
      <PhoneViewToggle />
      {signedIn && (
        <Link href="/sign-in?switch=1" className="underline underline-offset-2">
          Switch role
        </Link>
      )}
      {admin && (
        <form action={resetDemo}>
          <button className="py-1 underline underline-offset-2">Start over now</button>
        </form>
      )}
    </div>
  );
}
