import Link from "next/link";
import type { ShiftStatus } from "@/db/schema";
import { showColor } from "@/lib/show-colors";
import { dateLocale, hourOpts } from "@/lib/time";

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

/** A page's title and buttons. "sticky" keeps it at the top of the screen while the page scrolls. */
export function PageHeader({
  title,
  subtitle,
  actions,
  sticky = false,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  sticky?: boolean;
}) {
  return (
    <div
      className={`mb-6 flex flex-wrap items-end justify-between gap-3 ${
        sticky ? "sticky top-0 z-20 -mx-4 bg-slate-50/95 px-4 py-2 backdrop-blur md:-mx-8 md:px-8" : ""
      }`}
    >
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 print:hidden">{actions}</div>}
    </div>
  );
}

/** A bar showing how many of an event's positions are confirmed, offered, and open. */
export function CoverageBar({ confirmed, offered, total }: { confirmed: number; offered: number; total: number }) {
  if (total === 0) return <div className="h-1.5 rounded-full bg-slate-100" />;
  return (
    <div className="flex h-1.5 overflow-hidden rounded-full bg-amber-200" title={`${confirmed} confirmed, ${total - confirmed - offered} open`}>
      <div className="bg-emerald-500" style={{ width: `${(confirmed / total) * 100}%` }} />
      <div className="bg-sky-400" style={{ width: `${(offered / total) * 100}%` }} />
    </div>
  );
}

export { PERSON_TYPE_LABEL } from "@/lib/people";

/** A person's profile picture, or their initials when they have none. */
export function Avatar({
  person,
  size = 36,
}: {
  person: { id: number; firstName: string; lastName: string; photoVersion?: string | null };
  size?: number;
}) {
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

/**
 * The box shown when a list has nothing in it (2026-10-27): a soft icon, the sentence, and the next
 * step as a button when there is one. Pass icon={null} when the message brings its own picture.
 */
export function Empty({
  children,
  icon,
  action,
}: {
  children: React.ReactNode;
  icon?: React.ReactNode;
  action?: { href: string; label: string };
}) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 px-6 py-8 text-center text-sm text-slate-500">
      {icon === undefined ? (
        <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-400">
          <LineIcon d="M4 13h4l1.5 3h5l1.5-3h4M4 13l2.5-7h11l2.5 7v5H4z" className="h-5 w-5" />
        </span>
      ) : (
        icon
      )}
      <p>{children}</p>
      {action && (
        <Link href={action.href} className="btn-secondary btn-sm mt-4">
          {action.label}
        </Link>
      )}
    </div>
  );
}

export function ShowTypeChip({ showType }: { showType?: { name: string; color: string } | null }) {
  if (!showType) return null;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset ${showColor(showType.color).chip}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${showColor(showType.color).dot}`} />
      {showType.name}
    </span>
  );
}

/** The eye that shows a crew member has seen a shift they are on. */
export function SeenEye({ seenAt, className = "" }: { seenAt: string | null; className?: string }) {
  if (!seenAt) return null;
  const when = new Date(`${seenAt.replace(" ", "T")}Z`).toLocaleString(dateLocale(), {
    ...hourOpts(),
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  });
  return (
    <span className={`inline-flex shrink-0 align-middle ${className}`} title={`Seen ${when}`} aria-label={`Seen ${when}`} role="img">
      <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5" aria-hidden>
        <path d="M10 4C5.5 4 2.2 7.1 1 10c1.2 2.9 4.5 6 9 6s7.8-3.1 9-6c-1.2-2.9-4.5-6-9-6zm0 10a4 4 0 110-8 4 4 0 010 8zm0-6a2 2 0 100 4 2 2 0 000-4z" />
      </svg>
    </span>
  );
}

/** Selected colors for a segment box: orange like the Schedule's crew views, or navy like its calendar views. */
const SEGMENT_TONE = {
  accent: { on: "bg-accent text-white", border: "border-orange-200" },
  brand: { on: "bg-brand text-white", border: "border-slate-300" },
};

/**
 * The boxed switcher every tab uses for its sections (Jake, 2026-10-14), the
 * same look as Positions / Employees / List on the Schedule tab.
 */
export function SegmentTabs({
  label,
  items,
  tone = "accent",
  className = "mb-6",
}: {
  label: string;
  items: { href: string; label: React.ReactNode; on: boolean; title?: string }[];
  tone?: keyof typeof SEGMENT_TONE;
  className?: string;
}) {
  const t = SEGMENT_TONE[tone];
  return (
    <nav aria-label={label} className={className}>
      <div className={`inline-flex max-w-full flex-wrap rounded-lg border bg-white p-0.5 ${t.border}`}>
        {items.map((i) => (
          <Link
            key={i.href}
            href={i.href}
            title={i.title}
            aria-current={i.on ? "page" : undefined}
            className={`shrink-0 rounded-md px-3 py-1.5 text-sm font-medium ${i.on ? t.on : "text-slate-600 hover:bg-slate-100"}`}
          >
            {i.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** Line icons drawn like the tab icons (2026-10-27), so close and done marks match everywhere instead of typed ✕ and ✓. */
function LineIcon({ d, className = "h-4 w-4" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d={d} />
    </svg>
  );
}

export function XIcon({ className }: { className?: string }) {
  return <LineIcon d="M6 6l12 12M18 6L6 18" className={className} />;
}

export function CheckIcon({ className }: { className?: string }) {
  return <LineIcon d="M5 12.5l4.5 4.5L19 7" className={className} />;
}
