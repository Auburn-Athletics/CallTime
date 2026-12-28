"use client";

import Link from "next/link";
import { celebrate } from "./celebrate";
import { toast } from "./toaster";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  copyGames,
  deleteGames,
  undoDeleteGames,
  gamesInRange,
  publishPreview,
  publishSchedule,
  checkUnpublished,
  scheduleCheck,
  unpublishedRange,
  type PublishItem,
  type ToolGame,
} from "@/app/schedule/tools-actions";
import { publishTotals } from "@/lib/publish-totals";
import { CHECK_KINDS, type CheckIssue } from "@/lib/check-kinds";
import { showColor } from "@/lib/show-colors";
import { MONTHS, monthWeeks } from "./mini-calendar";
import { dateLocale, formatTime, weekdayHeaders, weekStart } from "@/lib/time";
import { XIcon } from "@/components/ui";

type TypeInfo = { id: number; name: string; color: string };
type Mode = "day" | "week" | "month";

const pad = (n: number) => String(n).padStart(2, "0");
/** The last day of the month `day` is in. */
const monthEnd = (day: string) => new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0)).toISOString().slice(0, 10);
const addDaysKey = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const monthName = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString(dateLocale(), { month: "long", timeZone: "UTC" });
const sundayOf = weekStart;
const short = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString(dateLocale(), { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const clock = (local: string) => formatTime(local);
const rangeLabel = (mode: Mode, d: string) =>
  mode === "month"
    ? new Date(`${d.slice(0, 8)}01T00:00:00Z`).toLocaleDateString(dateLocale(), { month: "long", year: "numeric", timeZone: "UTC" })
    : mode === "day"
      ? short(d)
      : `${short(sundayOf(d))} – ${short(new Date(Date.parse(`${sundayOf(d)}T00:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10))}`;

/** A month calendar for picking one day, a whole Sunday-to-Saturday week, or the month on show. */
export function PickCalendar({ mode, value, onChange, label }: { mode: Mode; value: string; onChange: (d: string) => void; label: string }) {
  const [year, setYear] = useState(Number(value.slice(0, 4)));
  const [month, setMonth] = useState(Number(value.slice(5, 7)) - 1);
  const weeks = monthWeeks(year, month);
  const shown = `${year}-${pad(month + 1)}`;
  // Picking a month is turning to it.
  useEffect(() => {
    if (mode === "month" && value.slice(0, 7) !== shown) onChange(`${shown}-01`);
  }, [mode, shown, value, onChange]);
  const step = (dir: 1 | -1) => {
    const m = month + dir;
    setMonth((m + 12) % 12);
    if (m < 0) setYear(year - 1);
    if (m > 11) setYear(year + 1);
  };
  const thisYear = new Date().getFullYear();
  return (
    <div className="rounded-xl border border-slate-200 p-3" role="group" aria-label={label}>
      <div className="mb-2 flex items-center gap-1">
        <select
          value={month}
          onChange={(e) => setMonth(Number(e.target.value))}
          aria-label={`${label} month`}
          className="min-w-0 flex-1 rounded-md border-0 bg-transparent py-1 pl-1 text-sm font-semibold"
        >
          {MONTHS.map((m, i) => (
            <option key={m} value={i}>
              {m}
            </option>
          ))}
        </select>
        <select
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          aria-label={`${label} year`}
          className="rounded-md border-0 bg-transparent py-1 pl-1 text-sm font-semibold"
        >
          {[...new Set([thisYear - 1, thisYear, thisYear + 1, thisYear + 2, year])].sort().map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => step(-1)}
          className="rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100 max-sm:px-3 max-sm:py-2"
          aria-label={`${label} previous month`}
        >
          ‹
        </button>
        <button
          type="button"
          onClick={() => step(1)}
          className="rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100 max-sm:px-3 max-sm:py-2"
          aria-label={`${label} next month`}
        >
          ›
        </button>
      </div>
      <table data-nosort className="w-full text-center text-sm">
        <thead>
          <tr className="text-xs text-slate-500">
            {weekdayHeaders()
              .map((d) => d[0])
              .map((d, i) => (
                <th key={i} className="pb-1 font-medium">
                  {d}
                </th>
              ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => {
            const weekPicked = mode === "week" && week.includes(value);
            return (
              <tr key={week[0]} className={weekPicked ? "bg-brand text-white" : ""}>
                {week.map((d) => {
                  const inMonth = d.slice(0, 7) === `${year}-${pad(month + 1)}`;
                  const dayPicked = mode === "day" && d === value;
                  const monthPicked = mode === "month" && inMonth;
                  return (
                    <td key={d} className="p-0.5">
                      <button
                        type="button"
                        onClick={() => onChange(mode === "week" ? week[0] : mode === "month" ? `${shown}-01` : d)}
                        aria-label={`${label} ${d}`}
                        aria-pressed={dayPicked || weekPicked || monthPicked}
                        className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full time ${
                          dayPicked || monthPicked
                            ? "bg-brand font-semibold text-white"
                            : weekPicked
                              ? "font-semibold"
                              : inMonth
                                ? "hover:bg-slate-100"
                                : "text-slate-500 hover:bg-slate-100"
                        }`}
                      >
                        {Number(d.slice(8))}
                      </button>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** The games in a day or week as a checklist, all picked to start. */
function GameChecklist({
  games,
  picked,
  setPicked,
  types,
  loading,
}: {
  games: ToolGame[];
  picked: Set<number>;
  setPicked: (s: Set<number>) => void;
  types: Map<number, TypeInfo>;
  loading: boolean;
}) {
  if (loading) return <p className="py-6 text-center text-sm text-slate-500">Loading games…</p>;
  if (!games.length) return <p className="py-6 text-center text-sm text-slate-500">No games in these dates.</p>;
  const toggle = (id: number) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  };
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="text-slate-500">
          {picked.size} of {games.length} games picked
        </span>
        <span className="flex gap-3">
          <button type="button" className="font-medium text-brand hover:underline" onClick={() => setPicked(new Set(games.map((g) => g.id)))}>
            All
          </button>
          <button type="button" className="font-medium text-brand hover:underline" onClick={() => setPicked(new Set())}>
            None
          </button>
        </span>
      </div>
      <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
        {games.map((g) => {
          const type = g.showTypeId ? types.get(g.showTypeId) : undefined;
          return (
            <li key={g.id}>
              <label className="flex cursor-pointer items-start gap-3 px-3 py-2 text-sm hover:bg-slate-50">
                <input type="checkbox" className="mt-1 h-4 w-4 accent-brand" checked={picked.has(g.id)} onChange={() => toggle(g.id)} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{g.title}</span>
                  <span className="flex items-center gap-1 text-xs text-slate-500">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${showColor(type?.color).dot}`} />
                    {type?.name ?? "No show type"} · {short(g.day)} · {clock(g.startsAt)} – {clock(g.endsAt)} · {g.filled}/{g.total} filled
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Loads the games for a day, week or month whenever the pick changes. */
function useGames(mode: Mode, date: string, active: boolean) {
  const [games, setGames] = useState<ToolGame[]>([]);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!active) return;
    let stale = false;
    setLoading(true);
    gamesInRange({ mode, date }).then((r) => {
      if (stale) return;
      setGames(r.games);
      setPicked(new Set(r.games.map((g) => g.id)));
      setLoading(false);
    });
    return () => {
      stale = true;
    };
  }, [mode, date, active, version]);
  return { games, picked, setPicked, loading, reload: () => setVersion((v) => v + 1) };
}

function Dialog({
  dialogRef,
  title,
  onClose,
  children,
}: {
  dialogRef: React.RefObject<HTMLDialogElement | null>;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog
    <dialog
      ref={dialogRef}
      aria-label={title}
      onClose={onClose}
      onClick={(e) => e.target === dialogRef.current && dialogRef.current?.close()}
      className="m-auto w-[min(52rem,calc(100vw-1.5rem))] rounded-xl p-0 shadow-xl backdrop:bg-black/50"
    >
      <div className="flex max-h-[90vh] flex-col">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 sm:px-6 py-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100"
            aria-label="Close"
          >
            <XIcon />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

function ModeSelect({ mode, setMode, label, month }: { mode: Mode; setMode: (m: Mode) => void; label: string; month?: boolean }) {
  return (
    <label className="block text-sm">
      <span className="label">{label}</span>
      <select value={mode} onChange={(e) => setMode(e.target.value as Mode)} className="input">
        <option value="day">Day</option>
        <option value="week">Week</option>
        {month && <option value="month">Month</option>}
      </select>
    </label>
  );
}

function DeleteDialog({ dialogRef, start, types, open, onClose }: ToolProps) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("day");
  const [date, setDate] = useState(start);
  const [what, setWhat] = useState<"games" | "crew">("games");
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { games, picked, setPicked, loading, reload } = useGames(mode, date, open);
  useEffect(() => setConfirming(false), [mode, date, what, picked]);

  // Undo (Dec 1 list, Jake): the last delete can be taken back from the dialog or the toast for a day.
  const [undoId, setUndoId] = useState<number | null>(null);
  const undo = (id: number) =>
    startTransition(async () => {
      const r = await undoDeleteGames(id);
      setUndoId(null);
      setResult(r.ok ?? r.error ?? null);
      toast(r.ok ?? r.error ?? "Done", r.error ? "error" : "ok");
      reload();
      router.refresh();
    });
  const run = () =>
    startTransition(async () => {
      const r = await deleteGames({ eventIds: [...picked].filter((id) => games.find((g) => g.id === id)?.deletable), what });
      const said =
        what === "games"
          ? `Deleted ${r.count} ${r.count === 1 ? "game" : "games"}.`
          : `Took the crew off ${r.count} ${r.count === 1 ? "game" : "games"}. Their shifts are open again.`;
      setResult(said);
      setUndoId(r.undoId ?? null);
      if (r.undoId) toast(said, "ok", { run: async () => void (await undo(r.undoId!)) });
      setConfirming(false);
      reload();
      router.refresh();
    });
  const chosen = games.filter((g) => picked.has(g.id) && g.deletable);
  const peopleOnThem = chosen.reduce((n, g) => n + g.filled, 0);

  return (
    <Dialog dialogRef={dialogRef} title="Delete Schedule" onClose={onClose}>
      <div className="grid gap-6 overflow-y-auto p-4 sm:p-6 md:grid-cols-2">
        <div className="space-y-3">
          <ModeSelect mode={mode} setMode={setMode} label="Delete a" month />
          <PickCalendar mode={mode} value={date} onChange={setDate} label="Delete" />
        </div>
        <div className="space-y-4">
          <p className="text-sm font-medium">{rangeLabel(mode, date)}</p>
          {/* Schedulers delete only the trainings they oversee (Nov 27 list, Jake). */}
          {games.some((g) => !g.deletable) && (
            <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-900">
              As Full-Time Staff, you can delete only the trainings you oversee, so other games aren&rsquo;t listed.
            </p>
          )}
          <GameChecklist games={games.filter((g) => g.deletable)} picked={picked} setPicked={setPicked} types={types} loading={loading} />
          <fieldset className="space-y-2 text-sm">
            <legend className="label">What to delete</legend>
            <label className="flex items-start gap-2">
              <input type="radio" name="what" className="mt-1 accent-brand" checked={what === "games"} onChange={() => setWhat("games")} />
              The games and all their shifts
            </label>
            <label className="flex items-start gap-2">
              <input type="radio" name="what" className="mt-1 accent-brand" checked={what === "crew"} onChange={() => setWhat("crew")} />
              Only the employees (keep the games and open shifts)
            </label>
          </fieldset>
          {result && (
            <p className="flex flex-wrap items-center gap-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
              {result}
              {undoId != null && (
                <button type="button" className="btn-secondary btn-sm" disabled={pending} onClick={() => undo(undoId)}>
                  Undo
                </button>
              )}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-4 sm:px-6 py-3">
        {confirming && (
          <span className="mr-auto text-sm text-red-700" role="alert">
            {what === "games"
              ? `This deletes ${chosen.length} ${chosen.length === 1 ? "game" : "games"}${peopleOnThem ? ` and takes ${peopleOnThem} ${peopleOnThem === 1 ? "person" : "people"} off the schedule` : ""}.`
              : `This takes ${peopleOnThem} ${peopleOnThem === 1 ? "person" : "people"} off ${chosen.length} ${chosen.length === 1 ? "game" : "games"}.`}{" "}
            You can undo it for a day.
          </span>
        )}
        <button type="button" className="btn-secondary" onClick={() => dialogRef.current?.close()}>
          {result ? "Done" : "Cancel"}
        </button>
        <button type="button" className="btn-danger" disabled={!picked.size || pending} onClick={() => (confirming ? run() : setConfirming(true))}>
          {pending
            ? "Deleting…"
            : confirming
              ? `Yes, delete ${picked.size} ${picked.size === 1 ? "game" : "games"}`
              : `Delete ${picked.size} ${picked.size === 1 ? "game" : "games"}`}
        </button>
      </div>
    </Dialog>
  );
}

function CopyDialog({ dialogRef, start, types, open, onClose }: ToolProps) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("week");
  const [from, setFrom] = useState(sundayOf(start));
  const [to, setTo] = useState("");
  const [withCrew, setWithCrew] = useState(true);
  const [result, setResult] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { games, picked, setPicked, loading } = useGames(mode, from, open);
  const sameRange = !!to && (mode === "week" ? sundayOf(to) === sundayOf(from) : to === from);

  const changeMode = (m: Mode) => {
    setMode(m);
    if (m === "week") setFrom(sundayOf(from));
    setTo("");
  };
  const run = () =>
    startTransition(async () => {
      const r = await copyGames({ mode, from, to, eventIds: [...picked], withCrew });
      setResult(
        `Copied ${r.games} ${r.games === 1 ? "game" : "games"} to ${rangeLabel(mode, to)}.` +
          (withCrew
            ? ` ${r.assigned} crew spots filled${r.leftOpen ? `, ${r.leftOpen} left open because the person is unavailable or already working then` : ""}.`
            : ""),
      );
      router.refresh();
    });

  return (
    <Dialog dialogRef={dialogRef} title="Copy and Paste Schedule" onClose={onClose}>
      <div className="space-y-6 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-xs">
          <ModeSelect mode={mode} setMode={changeMode} label="Choose schedule view" />
        </div>
        <div className="grid gap-6 md:grid-cols-3">
          <div>
            <p className="mb-2 text-sm">
              <span className="font-medium">Copy from:</span> {rangeLabel(mode, from)}
            </p>
            <PickCalendar mode={mode} value={from} onChange={setFrom} label="Copy from" />
          </div>
          <div>
            <p className="mb-2 text-sm">
              <span className="font-medium">Copy to:</span> {to ? rangeLabel(mode, to) : <span className="text-slate-500">pick a {mode}</span>}
            </p>
            <PickCalendar mode={mode} value={to || from} onChange={setTo} label="Copy to" />
            {sameRange && <p className="mt-1 text-xs text-red-700">Pick a different {mode} to paste to.</p>}
          </div>
          <fieldset className="space-y-2 text-sm">
            <legend className="label">Options</legend>
            <label className="flex items-start gap-2">
              <input type="radio" name="crew" className="mt-1 accent-brand" checked={!withCrew} onChange={() => setWithCrew(false)} />
              Copy shifts only
            </label>
            <label className="flex items-start gap-2">
              <input type="radio" name="crew" className="mt-1 accent-brand" checked={withCrew} onChange={() => setWithCrew(true)} />
              Copy shifts and employee assignments
            </label>
            {withCrew && (
              <p className="text-xs text-slate-500">Anyone unavailable or already working at the new time is left off, and their shift stays open.</p>
            )}
          </fieldset>
        </div>
        <div>
          <p className="label">Games to copy</p>
          <GameChecklist games={games} picked={picked} setPicked={setPicked} types={types} loading={loading} />
        </div>
        {result && (
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
            {result}
          </p>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-100 px-4 sm:px-6 py-3">
        <button type="button" className="btn-secondary" onClick={() => dialogRef.current?.close()}>
          {result ? "Done" : "Cancel"}
        </button>
        <button type="button" className="btn-primary" disabled={!picked.size || !to || sameRange || pending} onClick={run}>
          {pending ? "Copying…" : "Copy and Paste Schedule"}
        </button>
      </div>
    </Dialog>
  );
}

type CheckResult = Awaited<ReturnType<typeof scheduleCheck>>;

/** "Fri, Oct 23" from a day. */
const shortDay = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** The day after a day. */
const nextDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * Check Schedule (Jake, 2026-10-20): before publishing, lists what to fix in the
 * dates picked (unfilled spots, double-booked people, people scheduled when
 * unavailable or over their weekly hours, not approved for the position, or
 * with no pay rate), each linking to its game.
 */
function CheckDialog({
  dialogRef,
  from: initialFrom,
  to: initialTo,
  open,
  onClose,
  onPublish,
  auto,
}: {
  dialogRef: React.RefObject<HTMLDialogElement | null>;
  from: string;
  to: string;
  open: boolean;
  /** Start from today through the last unpublished shift (fresh-eyes review, 2026-11-26), not the dates on screen. */
  auto?: boolean;
  onClose: () => void;
  /** Administrators can go on to Publish from here, keeping the dates picked. */
  onPublish?: (from: string, to: string) => void;
}) {
  const [from, setFrom] = useState(initialFrom);
  const [last, setLast] = useState(initialTo);
  const [result, setResult] = useState<CheckResult | null>(null);
  // Today through the last unpublished shift; until it's known, nothing is checked.
  const [ahead, setAhead] = useState<{ from: string; to: string } | null | undefined>(auto ? undefined : null);
  // The first check comes back with the range, so opening Check Schedule is one trip to the server, not two.
  const first = useRef<{ key: string; result: CheckResult } | null>(null);
  useEffect(() => {
    if (!auto) return;
    let stale = false;
    checkUnpublished()
      .then((r) => {
        if (stale) return;
        if (r.range && r.result) first.current = { key: `${r.range.from}|${nextDay(r.range.to)}`, result: r.result };
        setAhead(r.range);
        if (r.range) {
          setFrom(r.range.from);
          setLast(r.range.to);
        }
      })
      .catch(() => !stale && setAhead(null));
    return () => {
      stale = true;
    };
  }, [auto]);
  const valid = !!from && !!last && last >= from;
  const ready = ahead !== undefined;
  const pick = (f: string, t: string) => {
    setFrom(f);
    setLast(t);
  };
  const onAhead = !!ahead && from === ahead.from && last === ahead.to;
  const onScreen = from === initialFrom && last === initialTo;

  useEffect(() => {
    if (!open || !valid || !ready) return;
    let stale = false;
    const primed = first.current?.key === `${from}|${nextDay(last)}` ? first.current : null;
    first.current = null;
    if (primed) {
      setResult(primed.result);
      return;
    }
    setResult(null);
    scheduleCheck({ from, to: nextDay(last) }).then((r) => !stale && setResult(r));
    return () => {
      stale = true;
    };
  }, [open, from, last, valid, ready]);

  const groups = CHECK_KINDS.map((k) => ({ ...k, items: result?.issues.filter((i) => i.kind === k.kind) ?? [] }));
  const gamesWithIssues = new Set(result?.issues.map((i) => i.eventId).filter(Boolean)).size;
  return (
    <Dialog dialogRef={dialogRef} title="Check Schedule" onClose={onClose}>
      <div className="space-y-4 overflow-y-auto p-4 sm:p-6">
        <div className="flex flex-wrap gap-3">
          <label className="text-sm">
            <span className="label">Start date</span>
            <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="text-sm">
            <span className="label">End date</span>
            <input type="date" className="input" value={last} onChange={(e) => setLast(e.target.value)} />
          </label>
        </div>
        {ahead && (
          <div className="flex flex-wrap gap-1 text-xs" role="group" aria-label="Dates to check">
            <button
              type="button"
              aria-pressed={onAhead}
              onClick={() => pick(ahead.from, ahead.to)}
              className={`rounded-full px-3 py-1 font-medium ${onAhead ? "bg-brand text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
            >
              Everything Unpublished (through {shortDay(ahead.to)})
            </button>
            <button
              type="button"
              aria-pressed={onScreen}
              onClick={() => pick(initialFrom, initialTo)}
              className={`rounded-full px-3 py-1 font-medium ${onScreen ? "bg-brand text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
            >
              Dates on Screen
            </button>
          </div>
        )}
        {!valid && ready ? (
          <p className="text-sm text-slate-500">Pick a start date on or before the end date.</p>
        ) : !result ? (
          <p className="rounded-lg bg-slate-50 px-3 py-3 text-sm text-slate-500" role="status">
            <span
              className="mr-2 inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-r-transparent align-[-0.15em]"
              aria-hidden
            />
            Checking…
          </p>
        ) : !result.issues.length ? (
          <p className="rounded-lg bg-emerald-50 px-3 py-3 text-sm text-emerald-800" role="status">
            All clear. {result.games} {result.games === 1 ? "game" : "games"} checked and nothing needs fixing
            {result.unpublished ? `; ${result.unpublished} ${result.unpublished === 1 ? "shift is" : "shifts are"} ready to publish.` : "."}
          </p>
        ) : (
          <>
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">
              {result.issues.length} {result.issues.length === 1 ? "thing" : "things"} to look at
              {/* Counts the games listed, not every game checked (Nov 27 list, Jake). */}
              {gamesWithIssues ? ` in ${gamesWithIssues} ${gamesWithIssues === 1 ? "game" : "games"}` : ""}. Click one to open its game.
            </p>
            <div className="space-y-4">
              {groups
                .filter((g) => g.items.length)
                .map((g) => (
                  <section key={g.kind}>
                    <h3 className="font-semibold">
                      {g.label} <span className="font-normal text-slate-500">({g.items.length})</span>
                    </h3>
                    <p className="text-xs text-slate-500">{g.hint}</p>
                    <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
                      {g.items.map((i, n) => (
                        <li key={n}>
                          <IssueRow issue={i} />
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
            </div>
          </>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-100 px-4 sm:px-6 py-3">
        <button type="button" className="btn-secondary" onClick={() => dialogRef.current?.close()}>
          Close
        </button>
        {result && !result.unpublished && <p className="mr-auto self-center text-xs text-slate-500">Everything here is already published.</p>}
        {onPublish && !!result?.unpublished && (
          <button type="button" className="btn-primary" onClick={() => onPublish(from, last)}>
            {result?.issues.length ? "Publish Anyway" : "Continue to Publish"}
          </button>
        )}
      </div>
    </Dialog>
  );
}

function IssueRow({ issue }: { issue: CheckIssue }) {
  const inner = (
    <>
      <span className="w-24 shrink-0 text-slate-500 time">{shortDay(issue.when.slice(0, 10))}</span>
      <span className="min-w-0 flex-1">{issue.text}</span>
    </>
  );
  return issue.eventId ? (
    <Link href={`/events/${issue.eventId}`} className="flex gap-3 px-3 py-2 hover:bg-slate-50">
      {inner}
      <span aria-hidden className="text-slate-400">
        ›
      </span>
    </Link>
  ) : (
    <div className="flex gap-3 px-3 py-2">{inner}</div>
  );
}

function PublishDialog({
  dialogRef,
  from: initialFrom,
  to: initialTo,
  open,
  onClose,
  onCheck,
  explicit,
}: {
  dialogRef: React.RefObject<HTMLDialogElement | null>;
  from: string;
  to: string;
  open: boolean;
  onClose: () => void;
  onCheck: (from: string, to: string) => void;
  /** Dates were handed in (from Check Schedule), so don't replace them with Everything Unpublished. */
  explicit: boolean;
}) {
  const [problems, setProblems] = useState<number | null>(null);
  const router = useRouter();
  const [from, setFrom] = useState(initialFrom);
  const [last, setLast] = useState(initialTo);
  const [preview, setPreview] = useState<{
    shifts: number;
    people: number;
    limited: boolean;
    items: PublishItem[];
    names: Record<number, string>;
  } | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // Games and positions left out of this publish (Nov 30 list, Jake): the list under the dates lets them be unchecked.
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  // Publish opens on Everything Unpublished unless dates were handed in or the dates were changed (Dec 7 list, Jake).
  const touched = useRef(explicit);
  // Publish without notifying anyone (Dec 7 list, Jake).
  const [quiet, setQuiet] = useState(false);
  const valid = !!from && !!last && last >= from;
  const end = valid ? new Date(Date.parse(`${last}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10) : "";
  // Quick picks besides the week on screen (Nov 27 list, Jake): the month, one day, or everything unpublished.
  const [ahead, setAhead] = useState<{ from: string; to: string } | null>(null);
  useEffect(() => {
    let stale = false;
    unpublishedRange()
      .then((r) => {
        if (stale) return;
        setAhead(r);
        if (r && !touched.current) {
          setFrom(r.from);
          setLast(r.to);
        }
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, []);
  const month = { from: `${initialFrom.slice(0, 7)}-01`, to: monthEnd(initialFrom) };
  // The week runs Sunday to Saturday around the first date on screen.
  const weekFrom = addDaysKey(initialFrom, -new Date(`${initialFrom}T00:00:00Z`).getUTCDay());
  const presets = [
    { label: "One Day", from: initialFrom, to: initialFrom },
    { label: "Current Week", from: weekFrom, to: addDaysKey(weekFrom, 6) },
    { label: `Current Month (${monthName(initialFrom)})`, from: month.from, to: month.to },
    { label: "Dates on Screen", from: initialFrom, to: initialTo },
    ...(ahead ? [{ label: `Everything Unpublished (through ${shortDay(ahead.to)})`, from: ahead.from, to: ahead.to }] : []),
  ];

  useEffect(() => {
    if (!open || !valid) return;
    let stale = false;
    publishPreview({ from, to: end }).then((p) => {
      if (stale) return;
      setPreview(p);
      // New dates start with everything listed checked.
      setSkipped(new Set());
    });
    scheduleCheck({ from, to: end }).then((c) => !stale && setProblems(c.issues.length));
    return () => {
      stale = true;
    };
  }, [open, from, end, valid, result]);

  const items = preview?.items ?? [];
  const chosen = items.filter((i) => !skipped.has(i.key));
  const chosenShifts = publishTotals(chosen).shifts;
  // How many different people the notification reaches, and how many open spots would go out to qualified people.
  // Same counting as the publish action and Who Gets Notified (src/lib/publish-totals.ts), so the headline and the list agree.
  const totals = publishTotals(chosen);
  const notifyPeople = totals.notified;
  const notifyOpen = totals.openSpots;
  // Who Gets Notified (Dec 14 walkthrough, idea 7): one row per person with what they would hear about, from the games still checked.
  const recipients = (() => {
    const byId = new Map<number, { added: number; changed: number; open: boolean }>();
    for (const i of chosen) {
      for (const n of i.notices) {
        const r = byId.get(n.personId) ?? { added: 0, changed: 0, open: false };
        r.added += n.added;
        r.changed += n.changed;
        byId.set(n.personId, r);
      }
      for (const id of i.openIds) {
        const r = byId.get(id) ?? { added: 0, changed: 0, open: false };
        r.open = true;
        byId.set(id, r);
      }
    }
    return [...byId].map(([id, r]) => ({ id, name: preview?.names[id] ?? "Someone", ...r })).sort((a, b) => a.name.localeCompare(b.name));
  })();
  const toggle = (key: string) =>
    setSkipped((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const run = () =>
    startTransition(async () => {
      const r = await publishSchedule({ from, to: end, exclude: items.filter((i) => skipped.has(i.key)).flatMap((i) => i.shiftIds), notify: !quiet });
      if (r.shifts > 0) celebrate("onair");
      const text =
        r.shifts === 0
          ? "Nothing new to publish."
          : r.quiet
            ? `Published ${r.shifts} ${r.shifts === 1 ? "shift" : "shifts"} without notifying anyone.`
            : `Published ${r.shifts} ${r.shifts === 1 ? "shift" : "shifts"} and notified ${r.notified} ${r.notified === 1 ? "person" : "people"}${
                r.openNotified ? ` (${r.openNotified} of them about open shifts)` : ""
              }${r.emailed ? ` (${r.emailed} by email)` : ""}.`;
      setResult(text);
      router.refresh();
      // Done: close and confirm, instead of leaving the dialog open on "Publishing…" (Nov 27 list, Jake).
      toast(text);
      dialogRef.current?.close();
    });

  return (
    <Dialog dialogRef={dialogRef} title="Publish schedule" onClose={onClose}>
      <div className="space-y-4 p-4 sm:p-6">
        <p className="text-sm text-slate-600">
          Publishing finalizes these dates. The crew see their shifts on their My Schedule page and get a notification listing what is new or changed.
        </p>
        {preview?.limited && (
          <p className="rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900">
            You can publish the trainings and Office Hours you oversee. An administrator publishes everything else.
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <label className="text-sm">
            <span className="label">Start date</span>
            <input
              type="date"
              className="input"
              value={from}
              onChange={(e) => {
                touched.current = true;
                setFrom(e.target.value);
              }}
            />
          </label>
          <label className="text-sm">
            <span className="label">End date</span>
            <input
              type="date"
              className="input"
              value={last}
              onChange={(e) => {
                touched.current = true;
                setLast(e.target.value);
              }}
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-1 text-xs" role="group" aria-label="Dates to publish">
          {presets.map((p) => {
            const on = from === p.from && last === p.to;
            return (
              <button
                key={p.label}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  touched.current = true;
                  setFrom(p.from);
                  setLast(p.to);
                }}
                className={`rounded-full px-3 py-1 font-medium ${on ? "bg-brand text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
        {valid && preview && !result && (
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm" role="status">
            {preview.shifts === 0
              ? "Everything in these dates is already published."
              : `${chosenShifts} of ${preview.shifts} new or changed ${preview.shifts === 1 ? "shift" : "shifts"} will be published.`}
          </p>
        )}
        {valid && !result && items.length > 0 && (
          <fieldset className="rounded-xl border border-slate-200">
            <legend className="sr-only">What to publish</legend>
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-xs">
              <span className="font-semibold text-slate-700">
                {chosen.length} of {items.length} selected
              </span>
              <span className="flex gap-3">
                <button type="button" className="font-medium text-brand hover:underline" onClick={() => setSkipped(new Set())}>
                  Select All
                </button>
                <button type="button" className="font-medium text-brand hover:underline" onClick={() => setSkipped(new Set(items.map((i) => i.key)))}>
                  Select None
                </button>
              </span>
            </div>
            <ul className="max-h-60 divide-y divide-slate-100 overflow-y-auto text-sm">
              {items.map((i) => (
                <li key={i.key}>
                  <label className="flex cursor-pointer items-start gap-3 px-3 py-2 hover:bg-slate-50">
                    <input type="checkbox" className="mt-1" checked={!skipped.has(i.key)} onChange={() => toggle(i.key)} />
                    <span className="min-w-0 flex-1">
                      <span className="font-medium">{i.title}</span>
                      <span className="text-slate-600"> · {i.positionName}</span>
                      <span className="block text-xs text-slate-500">
                        {shortDay(i.day)} · {i.shiftIds.length} {i.shiftIds.length === 1 ? "shift" : "shifts"}
                        {i.people ? ` · ${i.people} ${i.people === 1 ? "person" : "people"}` : " · no one picked yet"}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
        {valid && !result && !!problems && (
          // Left-aligned, with the link right after the words (Dec 1 list, Jake: the warning sat shifted to the right).
          <p
            className="flex flex-wrap items-center justify-start gap-x-3 gap-y-1 rounded-lg bg-amber-50 px-3 py-2 text-left text-sm text-amber-900"
            role="status"
          >
            <span>
              {problems} {problems === 1 ? "thing" : "things"} to look at first, like unfilled spots or double-booked people.
            </span>
            <button type="button" className="font-semibold whitespace-nowrap underline" onClick={() => onCheck(from, last)}>
              See Them
            </button>
          </p>
        )}
        {result && (
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
            {result}
          </p>
        )}
        {/* This Will Notify XX People (Dec 7 list, Jake), with a Don't Notify choice. */}
        {valid && !result && chosenShifts > 0 && (
          <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900" role="note">
            <p>
              <strong>{quiet ? "No one will be notified." : `This will notify ${notifyPeople} ${notifyPeople === 1 ? "person" : "people"}.`}</strong>{" "}
              {quiet
                ? "The shifts go live on My Schedule, but no email or push is sent."
                : `Each gets an email and push${totals.people ? ` about their shifts (${totals.people} ${totals.people === 1 ? "person has" : "people have"} one)` : ""}${notifyOpen ? `${totals.people ? ", and" : ""} ${totals.openPeople} qualified ${totals.openPeople === 1 ? "person hears" : "people hear"} about ${notifyOpen} open ${notifyOpen === 1 ? "spot" : "spots"}` : ""}. Someone with a shift who is also qualified for an open spot is counted once. Uncheck anything you aren’t ready to share.`}
            </p>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={quiet} onChange={(e) => setQuiet(e.target.checked)} />
              Don&rsquo;t Notify Anyone
            </label>
            {!quiet && recipients.length > 0 && (
              <details className="rounded-lg border border-amber-300 bg-white">
                <summary className="cursor-pointer px-3 py-2 font-semibold">Who Gets Notified ({recipients.length})</summary>
                <ul className="max-h-48 divide-y divide-slate-100 overflow-y-auto border-t border-amber-200 text-slate-900">
                  {recipients.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2">
                      <span className="font-medium">{r.name}</span>
                      <span className="flex flex-wrap gap-1 text-xs">
                        {r.added > 0 && <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-900">Added {r.added}</span>}
                        {r.changed > 0 && <span className="rounded-full bg-sky-100 px-2 py-0.5 font-medium text-sky-900">Changed {r.changed}</span>}
                        {r.open && <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-800">Open Spots</span>}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="border-t border-amber-200 px-3 py-2 text-xs text-slate-700">
                  Added is a shift they have not been told about. Changed is a shift they already had that moved or was edited. Open Spots means they
                  are qualified and free for a spot nobody has taken yet. Publishing does not send anything about a person being taken off a shift.
                </p>
              </details>
            )}
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-100 px-4 sm:px-6 py-3">
        <button type="button" className="btn-secondary" onClick={() => dialogRef.current?.close()}>
          {result ? "Done" : "Cancel"}
        </button>
        <button type="button" className="btn-primary" disabled={!valid || pending || !chosenShifts} data-pending={pending} onClick={run}>
          {pending
            ? "Publishing…"
            : chosenShifts
              ? `Publish ${chosenShifts} ${chosenShifts === 1 ? "Shift" : "Shifts"}${quiet ? " Quietly" : ""}`
              : "Publish"}
        </button>
      </div>
    </Dialog>
  );
}

type ToolProps = {
  dialogRef: React.RefObject<HTMLDialogElement | null>;
  start: string;
  types: Map<number, TypeInfo>;
  open: boolean;
  onClose: () => void;
};

/**
 * The schedule's Publish button and Tools menu (Delete schedule, Copy and
 * paste schedule, each in its own pop-up; Print Schedule, Save as PDF and
 * Export Schedule for what's in view, Jake 2026-10-15).
 */
export function ScheduleTools({
  date,
  from,
  to,
  showTypes,
  unpublished,
  canPublish,
  canDelete = true,
  canCopyImport = true,
  exportQuery,
}: {
  /** Delete Schedule is for administrators (Nov 30 list, Jake). */
  canDelete?: boolean;
  /** Copy and Paste Schedule and Import Schedule are for administrators (Dec 1 list, Jake). */
  canCopyImport?: boolean;
  /** The dates, filter and employee in view, for Save as PDF and Export Schedule. */
  exportQuery: string;
  date: string;
  from: string;
  to: string;
  showTypes: TypeInfo[];
  unpublished: number;
  /** Administrators publish everything; schedulers only what Admin settings allows. */
  canPublish: boolean;
}) {
  const [menu, setMenu] = useState(false);
  const [opened, setOpened] = useState<"delete" | "copy" | "publish" | "check" | null>(null);
  const [round, setRound] = useState(0); // remounts a pop-up so it starts fresh each time
  const refs = {
    delete: useRef<HTMLDialogElement>(null),
    copy: useRef<HTMLDialogElement>(null),
    publish: useRef<HTMLDialogElement>(null),
    check: useRef<HTMLDialogElement>(null),
  };
  const menuBox = useRef<HTMLDivElement>(null);
  const types = new Map(showTypes.map((t) => [t.id, t]));

  useEffect(() => {
    if (opened) refs[opened].current?.showModal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, round]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => menuBox.current && !menuBox.current.contains(e.target as Node) && setMenu(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);

  // Dates carried from Check Schedule to Publish and back, so both look at the same days.
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const show = (which: "delete" | "copy" | "publish" | "check", dates: { from: string; to: string } | null = null) => {
    setMenu(false);
    setRange(dates);
    setRound((r) => r + 1);
    setOpened(which);
  };
  const close = () => setOpened(null);
  const lastDay = new Date(Date.parse(`${to}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

  return (
    <>
      <span className="hidden sm:contents">
        <button type="button" className="btn-secondary" onClick={() => show("check")}>
          Check Schedule
        </button>
      </span>
      {/* With Ready to Publish gone, a missing button looked broken: say why there's nothing to publish (walkthrough, Dec 7). */}
      {!canPublish && <span className="self-center text-sm text-slate-600">Nothing of yours to publish</span>}
      {canPublish && (
        <button type="button" className="btn-primary relative" onClick={() => show("publish")}>
          Publish
          {unpublished > 0 && (
            <span
              className="ml-1 rounded-full bg-accent px-1 text-xs font-semibold text-white"
              title={`${unpublished} unpublished ${unpublished === 1 ? "shift" : "shifts"}, the ones the Publish window opens on`}
            >
              {unpublished}
            </span>
          )}
        </button>
      )}
      <div ref={menuBox} className="relative">
        <button type="button" className="btn-secondary" aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu(!menu)}>
          Tools ▾
        </button>
        {menu && (
          <div role="menu" className="absolute right-0 z-30 mt-1 w-56 rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
            {/* On phones these two leave the header and live here (Jake, 2026-11-13). */}
            <div className="sm:hidden">
              <button
                type="button"
                role="menuitem"
                className="block w-full px-4 py-3 text-left text-sm hover:bg-slate-50"
                onClick={() => show("check")}
              >
                Check Schedule
              </button>
              <Link href="/coverage" role="menuitem" className="block w-full px-4 py-3 text-left text-sm hover:bg-slate-50">
                Coverage
              </Link>
              <div className="my-1 border-t border-slate-100" />
            </div>
            <button
              type="button"
              role="menuitem"
              className="block w-full px-4 py-2 text-left text-sm hover:bg-slate-50"
              onClick={() => {
                setMenu(false);
                // After the menu closes, so it isn't in the printout.
                setTimeout(() => window.print(), 50);
              }}
            >
              Print Schedule
            </button>
            <a
              href={`/schedule/schedule.pdf?${exportQuery}`}
              download
              role="menuitem"
              className="block w-full px-4 py-2 text-left text-sm hover:bg-slate-50"
              onClick={() => setMenu(false)}
            >
              Save as PDF
            </a>
            <a
              href={`/schedule/export.csv?${exportQuery}`}
              download
              role="menuitem"
              className="block w-full px-4 py-2 text-left text-sm hover:bg-slate-50"
              onClick={() => setMenu(false)}
            >
              Export Schedule
            </a>
            <div className="my-1 border-t border-slate-100" />
            {canCopyImport && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className="block w-full px-4 py-2 text-left text-sm hover:bg-slate-50"
                  onClick={() => show("copy")}
                >
                  Copy and Paste Schedule
                </button>
                <Link href="/schedule/import" role="menuitem" className="block w-full px-4 py-2 text-left text-sm hover:bg-slate-50">
                  Import Schedule
                </Link>
              </>
            )}
            {canDelete && (
              <button
                type="button"
                role="menuitem"
                className="block w-full px-4 py-2 text-left text-sm text-red-700 hover:bg-red-50"
                onClick={() => show("delete")}
              >
                Delete Schedule
              </button>
            )}
          </div>
        )}
      </div>
      {opened === "delete" && <DeleteDialog key={round} dialogRef={refs.delete} start={date} types={types} open onClose={close} />}
      {opened === "copy" && <CopyDialog key={round} dialogRef={refs.copy} start={date} types={types} open onClose={close} />}
      {opened === "publish" && (
        <PublishDialog
          key={round}
          dialogRef={refs.publish}
          from={range?.from ?? from}
          to={range?.to ?? lastDay}
          open
          onClose={close}
          onCheck={(f, t) => show("check", { from: f, to: t })}
          explicit={!!range}
        />
      )}
      {opened === "check" && (
        <CheckDialog
          key={round}
          dialogRef={refs.check}
          from={range?.from ?? from}
          to={range?.to ?? lastDay}
          auto={!range}
          open
          onClose={close}
          onPublish={canPublish ? (f, t) => show("publish", { from: f, to: t }) : undefined}
        />
      )}
    </>
  );
}
