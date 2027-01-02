import Link from "next/link";
import type { ShiftStatus } from "@/db/schema";
import { showColor } from "@/lib/show-colors";
import { formatStamp } from "@/lib/time";
import { TipButton } from "@/components/tab-tips";

// Shift status as a tally light (look upgrade, Jake 2026-11-05): green confirmed, amber waiting, gray declined.
const STATUS_TALLY: Record<ShiftStatus, TallyTone> = { open: "wait", offered: "wait", confirmed: "ready", declined: "off" };

const STATUS_LABEL: Record<ShiftStatus, string> = {
  open: "Open",
  offered: "Awaiting reply",
  // "Filled", since nobody confirms a shift: being scheduled is enough (Jake, 2026-11-26).
  confirmed: "Filled",
  declined: "Declined",
};

export function StatusBadge({ status }: { status: ShiftStatus }) {
  return <Tally tone={STATUS_TALLY[status]}>{STATUS_LABEL[status]}</Tally>;
}

/** Whether a shift is released and waiting for someone to pick it up: still theirs, but on offer. */
export const isReleased = (s: { releasedAt: string | null; releasedById: number | null; personId: number | null }) =>
  !!s.releasedAt && s.personId != null && s.personId === s.releasedById;

/**
 * A shift's state on the schedule (Nov 27 list, Jake): Released and Open show here too, not just on Coverage,
 * so a released shift doesn't look like a filled one.
 */
export function ShiftTag({
  shift,
}: {
  shift: { status: ShiftStatus; releasedAt: string | null; releasedById: number | null; personId: number | null; pickup: boolean };
}) {
  if (isReleased(shift)) return <Tally tone="wait">Released</Tally>;
  if (!shift.personId && shift.pickup) return <Tally tone="wait">Open for Pickup</Tally>;
  return <StatusBadge status={shift.status} />;
}

export type TallyTone = "live" | "ready" | "wait" | "off";

/** A status light: red live or late, green confirmed or ready, amber waiting on someone, gray off. */
export function Tally({
  tone,
  children,
  className = "",
  pill = false,
}: {
  tone: TallyTone;
  children: React.ReactNode;
  className?: string;
  pill?: boolean;
}) {
  return <span className={`tally tally-${tone} ${pill ? "tally-pill" : ""} ${className}`}>{children}</span>;
}

/** A page's title and buttons. "sticky" keeps it at the top of the screen while the page scrolls. */
export function PageHeader({
  title,
  subtitle,
  actions,
  beside,
  sticky = false,
  plain = false,
}: {
  title: string;
  /** A game's or person's name: normal case instead of the all-caps tab title (walkthrough, 2026-11-13). */
  plain?: boolean;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  /** Sits right beside the title, like the Dashboard's Customize button (Jake, 2026-11-03). */
  beside?: React.ReactNode;
  sticky?: boolean;
}) {
  return (
    <div
      className={`mb-6 flex flex-wrap items-end justify-between gap-3 ${
        sticky ? "sticky top-0 z-20 -mx-4 bg-slate-50/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8" : ""
      }`}
    >
      <div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className={plain ? "page-title-plain" : "page-title"}>{title}</h1>
          <TipButton />
          {beside}
        </div>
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
    <div className="flex h-1.5 overflow-hidden rounded-full bg-amber-200" title={`${confirmed} filled, ${total - confirmed - offered} open`}>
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
      style={{ ...style, fontSize: size * 0.38, background: personColor(person.id), color: "#fff" }}
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold"
      aria-hidden
    >
      {person.firstName[0]}
      {person.lastName[0]}
    </span>
  );
}

/**
 * Each person's initials get their own steady color (Jake, 2026-11-02), picked from their id. Every color
 * holds white text at 4.5:1 or better.
 */
const PERSON_COLORS = ["#bb4e00", "#0369a1", "#6d28d9", "#15803d", "#be185d", "#0f766e", "#4338ca", "#a16207", "#9f1239", "#334155"];
export const personColor = (id: number) => PERSON_COLORS[Math.abs(id) % PERSON_COLORS.length];

/** Initials in a person's color, for lists that have a name but no photo. */
export function Initials({ id, name, size = 30, className = "" }: { id: number; name: string; size?: number; className?: string }) {
  const parts = name.trim().split(/\s+/);
  const letters = `${parts[0]?.[0] ?? ""}${parts.length > 1 ? parts.at(-1)![0] : ""}`.toUpperCase();
  return (
    <span
      style={{ width: size, height: size, fontSize: size * 0.38, background: personColor(id), color: "#fff" }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${className}`}
      title={name}
    >
      {letters}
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
  compact = false,
}: {
  children: React.ReactNode;
  icon?: React.ReactNode;
  action?: { href: string; label: string };
  /** Dashboard panels: no picture and less height, so a panel with nothing in it is one line, not a card. */
  compact?: boolean;
}) {
  return (
    <div className={`rounded-xl border border-dashed border-slate-300 px-6 text-center text-sm text-slate-500 ${compact ? "py-4" : "py-8"}`}>
      {compact ? null : icon === undefined ? (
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
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset ${showColor(showType.color).chip}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${showColor(showType.color).dot}`} />
      {showType.name}
    </span>
  );
}

/** The eye that shows a crew member has seen a shift they are on. */
export function SeenEye({ seenAt, className = "" }: { seenAt: string | null; className?: string }) {
  if (!seenAt) return null;
  const when = formatStamp(seenAt);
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
  accent: { on: "bg-accent text-white", border: "border-slate-200" },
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
      <div className={`inline-flex max-w-full rounded-lg border bg-white p-0.5 max-sm:overflow-x-auto sm:flex-wrap ${t.border}`}>
        {items.map((i) => (
          <Link
            key={i.href}
            href={i.href}
            title={i.title}
            aria-current={i.on ? "page" : undefined}
            className={`shrink-0 inline-flex min-h-8 items-center rounded-md px-3 py-1 text-sm font-medium ${i.on ? t.on : "text-slate-600 hover:bg-slate-100"}`}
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
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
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

const SECTION_ICONS: Record<string, string> = {
  people: "M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6M21 19v-1a4 4 0 0 0-3-3.9M15 4.1a3 3 0 0 1 0 5.8",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  weather: "M12 3v2M12 19v2M5 12H3M21 12h-2M6.3 6.3 4.9 4.9M19.1 19.1l-1.4-1.4M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
  cake: "M4 21h16M5 21v-7h14v7M5 16c2 1.5 4 1.5 7 0s5-1.5 7 0M12 14v-3M12 8.5c1 0 1.5-.8 1.5-1.6S12 4 12 4s-1.5 2.1-1.5 2.9.5 1.6 1.5 1.6",
  star: "M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z",
  open: "M12 8v8M8 12h8M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18",
  file: "M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h6",
  chat: "M4 5h16v11H8l-4 4z",
  poll: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  swap: "M7 7h13l-3-3M17 17H4l3 3",
  clock: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18",
  idle: "M6 3h12M6 21h12M8 3v4l4 5-4 5v4M16 3v4l-4 5 4 5v4",
};

/** A Dashboard section heading in the display face, with a small accent icon. */
export function SectionTitle({ icon, id, children }: { icon?: keyof typeof SECTION_ICONS; id?: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="section-title">
      {icon && (
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent" aria-hidden>
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d={SECTION_ICONS[icon]} />
          </svg>
        </span>
      )}
      {children}
    </h2>
  );
}

/** Under a form's title: says what the red star on a label means (Dec 1 list, Jake: make required fields clear). */
export function RequiredNote({ className = "" }: { className?: string }) {
  return (
    <p className={`text-xs text-slate-600 ${className}`}>
      <span aria-hidden="true" className="font-semibold text-red-700">
        *
      </span>{" "}
      marks a required field.
    </p>
  );
}
