import type { ShiftStatus } from "@/db/schema";
import { showColor } from "@/lib/show-colors";

const STATUS_STYLE: Record<ShiftStatus, string> = {
  open: "bg-amber-50 text-amber-800 ring-amber-200",
  offered: "bg-sky-50 text-sky-800 ring-sky-200",
  confirmed: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  declined: "bg-red-50 text-red-700 ring-red-200",
};

const STATUS_LABEL: Record<ShiftStatus, string> = {
  open: "Open",
  offered: "Awaiting reply",
  confirmed: "Confirmed",
  declined: "Declined",
};

export function StatusBadge({ status }: { status: ShiftStatus }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_STYLE[status]}`}>
      {STATUS_LABEL[status]}
    </span>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** A bar showing how many of an event's positions are confirmed, offered, and open. */
export function CoverageBar({ confirmed, offered, total }: { confirmed: number; offered: number; total: number }) {
  if (total === 0) return <div className="h-1.5 rounded-full bg-slate-100" />;
  return (
    <div className="flex h-1.5 overflow-hidden rounded-full bg-amber-200" title={`${confirmed} confirmed, ${offered} awaiting, ${total - confirmed - offered} open`}>
      <div className="bg-emerald-500" style={{ width: `${(confirmed / total) * 100}%` }} />
      <div className="bg-sky-400" style={{ width: `${(offered / total) * 100}%` }} />
    </div>
  );
}

export { PERSON_TYPE_LABEL } from "@/lib/people";

/** A person's profile picture, or their initials when they have none. */
export function Avatar({ person, size = 36 }: { person: { id: number; firstName: string; lastName: string; photoVersion?: string | null }; size?: number }) {
  const style = { width: size, height: size };
  if (person.photoVersion) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/people/${person.id}/photo?v=${encodeURIComponent(person.photoVersion)}`}
        alt=""
        style={style}
        className="shrink-0 rounded-full object-cover"
      />
    );
  }
  return (
    <span
      style={{ ...style, fontSize: size * 0.38 }}
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-brand-light font-semibold text-brand"
      aria-hidden
    >
      {person.firstName[0]}
      {person.lastName[0]}
    </span>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{children}</p>;
}

export function ShowTypeChip({ showType }: { showType?: { name: string; color: string } | null }) {
  if (!showType) return null;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset ${showColor(showType.color).chip}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${showColor(showType.color).dot}`} />
      {showType.name}
    </span>
  );
}
