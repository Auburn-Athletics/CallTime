import { Empty } from "@/components/ui";
import { openCorrections } from "@/lib/data";
import { requirePagePower } from "@/lib/permissions";
import { formatShortDay, formatTime } from "@/lib/time";
import { CorrectionButtons } from "./buttons";

export const metadata = { title: "Clock-Out Requests" };

/**
 * Clock-Out Requests (walkthrough build, 2026-12-21): employees who forgot to clock out ask for the time they left. Approving
 * sets the clock-out; the time sheet is then approved on Manage Time Sheets like any other.
 */
export default async function ClockOutRequestsPage() {
  await requirePagePower("timeClock");
  const list = await openCorrections();
  return (
    <>
      <p className="mb-4 text-sm text-slate-600">
        Employees who forgot to clock out ask for the time they left. Approving sets the clock-out on their time sheet. Then approve the time sheet as
        usual.
      </p>
      {list.length === 0 ? (
        <Empty>No clock-out requests waiting.</Empty>
      ) : (
        <ul className="space-y-3">
          {list.map((c) => (
            <li key={c.id} className="card flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="font-semibold">
                  {c.firstName} {c.lastName}
                  {c.title && <span className="font-normal text-slate-500"> · {c.title}</span>}
                </p>
                <p className="text-sm text-slate-600">
                  {c.clockIn ? `${formatShortDay(c.clockIn)}: in ${formatTime(c.clockIn)}, ` : ""}
                  {c.clockOut ? `out was ${formatTime(c.clockOut)}` : "still on the clock"}. Says they left at <strong>{formatTime(c.asked)}</strong>
                  {c.clockIn && c.asked.slice(0, 10) !== c.clockIn.slice(0, 10) ? ` on ${formatShortDay(c.asked)}` : ""}.
                </p>
                {c.note && <p className="text-sm text-slate-500">Note: {c.note}</p>}
              </div>
              <CorrectionButtons id={c.id} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
