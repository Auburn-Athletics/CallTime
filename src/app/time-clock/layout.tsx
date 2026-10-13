import { TimeClockTabs } from "./tabs";

export default function TimeClockLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold tracking-tight">Time Clock</h1>
      <TimeClockTabs />
      {children}
    </>
  );
}
