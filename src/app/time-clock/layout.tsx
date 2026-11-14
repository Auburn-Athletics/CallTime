import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { features } from "@/lib/features";
import { TimeClockTabs } from "./tabs";

export default async function TimeClockLayout({ children }: { children: React.ReactNode }) {
  await getDb(); // fresh on/off settings
  // No Time Clock when the department doesn't have employees clock in (Admin settings › Scheduling).
  if (!features().clockIn) redirect("/");
  return (
    <>
      <h1 className="mb-4 font-display text-3xl leading-none font-bold tracking-wide uppercase sm:text-4xl">Time Clock</h1>
      <TimeClockTabs />
      {children}
    </>
  );
}
