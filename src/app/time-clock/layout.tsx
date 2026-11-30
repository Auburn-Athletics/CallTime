import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { features } from "@/lib/features";
import { can, viewer } from "@/lib/permissions";
import { TimeClockTabs } from "./tabs";

export default async function TimeClockLayout({ children }: { children: React.ReactNode }) {
  await getDb(); // fresh on/off settings
  // No Time Clock when the department doesn't have employees clock in (Admin settings › Scheduling).
  if (!features().clockIn) redirect("/");
  // Schedulers only get the Game Day Board here (Jake, 2026-11-26); the other tabs are for Time Clock.
  const boardOnly = !can(await viewer(), "timeClock");
  return (
    <>
      {!boardOnly && (
        <>
          <h1 className="mb-4 font-display text-3xl leading-none font-bold tracking-wide uppercase sm:text-4xl">Time Clock</h1>
          <TimeClockTabs />
        </>
      )}
      {children}
    </>
  );
}
