import Link from "next/link";
import type { ShowType } from "@/db/schema";
import { coverage, type EventWithShifts } from "@/lib/data";
import { showColor } from "@/lib/show-colors";
import { sportOf } from "@/lib/matchup-sports";
import { SportIcon } from "./sport-icon";
import { formatDay, formatTime } from "@/lib/time";
import { CoverageBar, ShowTypeChip } from "./ui";

export function EventCard({ event, showType, showDay = true }: { event: EventWithShifts; showType?: ShowType; showDay?: boolean }) {
  const c = coverage(event);
  return (
    <Link
      href={`/events/${event.id}`}
      className={`card block min-w-0 border-l-4 p-4 transition hover:border-slate-300 hover:shadow ${showColor(showType?.color).edge}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex min-w-0 items-center gap-1.5 font-medium">
            <SportIcon sport={sportOf({ ...event, showTypeName: showType?.name })} className="h-4 w-4 text-slate-500" />
            <span className="truncate">{event.title}</span>
          </p>
          <p className="mt-0.5 text-sm text-slate-500">
            {showDay && `${formatDay(event.callTime)} · `}Call {formatTime(event.callTime)} · Air {formatTime(event.startsAt)}
          </p>
          <p className="mt-0.5 truncate text-sm text-slate-500">{[event.venue, event.outlet].filter(Boolean).join(" · ")}</p>
        </div>
        <span className="shrink-0">
          <ShowTypeChip showType={showType} />
        </span>
      </div>
      <div className="mt-3">
        <CoverageBar confirmed={c.confirmed} offered={c.offered} total={c.total} />
        <p className="mt-1.5 text-xs text-slate-500">
          {c.confirmed}/{c.total} confirmed
          {c.open > 0 && <span className="font-medium text-amber-700"> · {c.open} open</span>}
        </p>
      </div>
    </Link>
  );
}
