import Link from "next/link";
import { resetDemo } from "@/app/demo-actions";
import { PhoneViewToggle } from "@/components/phone-view-toggle";

/** A strip across the top of every page of the demo site, so no one mistakes it for a real department. */
export function DemoBanner({ admin, signedIn }: { admin: boolean; signedIn: boolean }) {
  return (
    <div
      role="region"
      aria-label="Demo site"
      className="flex items-center justify-center gap-x-3 gap-y-1 bg-amber-300 max-sm:whitespace-nowrap sm:flex-wrap px-4 py-1.5 text-center text-xs font-medium text-amber-950 print:hidden"
    >
      {/* One line on a phone: "Demo · Switch Role" (walkthrough, 2026-11-13). */}
      <span>
        <strong>Demo</strong>
        <span className="max-sm:hidden"> site. Everyone and everything here is made up, nothing is emailed, and it starts over every night.</span>
      </span>
      <span className="max-sm:hidden">
        <PhoneViewToggle />
      </span>
      {signedIn && (
        <Link href="/sign-in?switch=1" className="underline underline-offset-2">
          Switch Role
        </Link>
      )}
      {admin && (
        <form action={resetDemo}>
          <button className="py-1 underline underline-offset-2">Start Over Now</button>
        </form>
      )}
    </div>
  );
}
