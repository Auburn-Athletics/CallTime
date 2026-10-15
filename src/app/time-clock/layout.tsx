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
      <h1 className="mb-4 text-2xl font-semibold tracking-tight">Time Clock</h1>
      <TimeClockTabs />
      {children}
    </>
  );
}
