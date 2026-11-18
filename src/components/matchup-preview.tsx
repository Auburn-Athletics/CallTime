"use client";

import { useRef, useState, useTransition } from "react";
import { matchupPreview } from "@/app/actions";
import type { LastGame, MatchupResult, TeamSide } from "@/lib/matchup";
import { formatDay, formatShortDay, formatTime } from "@/lib/time";
import { XIcon } from "@/components/ui";

/**
 * Matchup Preview, beside Crew List on an employee's upcoming shifts (Jake,
 * 2026-10-26): a box with both teams side by side. `token` is set on a My
 * schedule link page.
 */
export function MatchupPreview({ shiftId, token, label }: { shiftId: number; token?: string; label?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [result, setResult] = useState<MatchupResult | null>(null);
  const [loading, startLoading] = useTransition();
  const open = () => {
    dialog.current?.showModal();
    // A preview already loaded stays; it's only looked up again the next time the page opens.
    if (!result?.matchup) {
      setResult(null);
      startLoading(async () => setResult(await matchupPreview(shiftId, token)));
    }
  };
  const m = result?.matchup;

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
      >
        Matchup Preview
      </button>
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog */}
      <dialog
        ref={dialog}
        aria-label="Matchup Preview"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto max-h-[min(46rem,calc(100dvh-2rem))] w-[min(34rem,calc(100vw-1.5rem))] rounded-xl p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/40"
      >
        <div className="p-5 text-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Matchup Preview</h2>
              {label && <p className="text-slate-500">{label}</p>}
              {m && (
                <p className="text-slate-500">
                  {m.sport}
                  {m.startsAt && ` · ${formatDay(m.startsAt)}, ${formatTime(m.startsAt)}`}
                  {m.venue && ` · ${m.venue}`}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100"
              aria-label="Close"
            >
              <XIcon />
            </button>
          </div>
          {loading || !result ? (
            <p className="mt-4 rounded-lg bg-slate-50 px-3 py-3 text-slate-500">Looking up the matchup…</p>
          ) : !m ? (
            <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-amber-900" role="alert">
              {result.error ?? "There's no matchup preview for this game yet."}
            </p>
          ) : (
            <Preview m={m} />
          )}
        </div>
      </dialog>
    </>
  );
}

function Preview({ m }: { m: NonNullable<MatchupResult["matchup"]> }) {
  // The visitor on the left, as on a scoreboard.
  const [left, right] = m.us.home ? [m.them, m.us] : [m.us, m.them];
  const row = (title: string, show: (t: TeamSide) => React.ReactNode, has: (t: TeamSide) => unknown) =>
    has(left) || has(right) ? (
      <tr key={title} className="border-t border-slate-100">
        <td className="w-[38%] py-2 pr-2 text-center font-medium time">{has(left) ? show(left) : "—"}</td>
        <th scope="row" className="py-2 text-center text-xs font-semibold tracking-wide whitespace-nowrap text-slate-500 uppercase">
          {title}
        </th>
        <td className="w-[38%] py-2 pl-2 text-center font-medium time">{has(right) ? show(right) : "—"}</td>
      </tr>
    ) : null;
  const ratingLabel = left.rating?.label ?? right.rating?.label ?? "RPI";

  return (
    <>
      {m.sample && <p className="mt-3 rounded-lg bg-sky-50 px-3 py-2 text-sky-900">Sample numbers: this demo&apos;s games are made up.</p>}
      <table data-nosort className="mt-4 w-full table-fixed">
        <caption className="sr-only">
          {left.name} {m.neutral ? "vs." : "at"} {right.name}
        </caption>
        <thead>
          <tr>
            <Team t={left} />
            <th className="text-center text-xs font-normal text-slate-400">{m.neutral ? "vs." : "at"}</th>
            <Team t={right} />
          </tr>
        </thead>
        <tbody>
          {row(
            "Record",
            (t) => t.record,
            (t) => t.record,
          )}
          {row(
            "Conf.",
            (t) => t.confRecord,
            (t) => t.confRecord,
          )}
          {row(
            "Ranking",
            (t) => `No. ${t.rank}`,
            (t) => t.rank,
          )}
          {row(
            ratingLabel,
            (t) => t.rating!.rank,
            (t) => t.rating,
          )}
          {row(
            "Streak",
            (t) => (
              <span className={t.streak!.startsWith("Won") ? "text-emerald-700" : t.streak!.startsWith("Lost") ? "text-red-700" : ""}>
                {t.streak}
              </span>
            ),
            (t) => t.streak,
          )}
          {row(
            "Last Game",
            (t) => (
              <Last g={t.lastGame!} />
            ),
            (t) => t.lastGame,
          )}
        </tbody>
      </table>
      {(left.leaders.length > 0 || right.leaders.length > 0) && (
        <>
          <h3 className="mt-5 mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">Stat Leaders</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {[left, right].map((t) => (
              <section key={t.name} className="rounded-lg border border-slate-200">
                <h4 className="border-b border-slate-100 px-3 py-1.5 font-semibold">{t.name}</h4>
                {t.leaders.length ? (
                  <ul className="divide-y divide-slate-100">
                    {t.leaders.map((l) => (
                      <li key={l.category} className="px-3 py-1.5">
                        <span className="block text-xs text-slate-500">{l.category}</span>
                        <span className="font-medium">{l.name}</span> <span className="text-slate-600">{l.value}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="px-3 py-2 text-slate-500">Not out yet.</p>
                )}
              </section>
            ))}
          </div>
        </>
      )}
      {!m.sample && <p className="mt-4 text-xs text-slate-400">From ESPN and NCAA.com. Rankings are the AP or coaches poll Top 25.</p>}
    </>
  );
}

function Team({ t }: { t: TeamSide }) {
  return (
    <th scope="col" className="pb-2 text-center align-bottom font-semibold">
      {t.logo && (
        // eslint-disable-next-line @next/next/no-img-element -- a logo from ESPN's image server
        <img src={t.logo} alt="" width={44} height={44} className="mx-auto mb-1 h-11 w-11 object-contain" />
      )}
      <span className="block leading-tight">
        {t.rank && <span className="mr-1 text-xs font-normal text-slate-500">{t.rank}</span>}
        {t.name}
      </span>
    </th>
  );
}

function Last({ g }: { g: LastGame }) {
  const tone = g.result === "W" ? "text-emerald-700" : g.result === "L" ? "text-red-700" : "text-slate-700";
  return (
    <span className="block leading-tight">
      <span className={tone}>
        {g.result} {g.score}
      </span>
      <span className="block text-xs font-normal text-slate-500">
        {g.atVs} {g.opponent}
        {g.day && ` · ${formatShortDay(`${g.day} 12:00:00`)}`}
      </span>
    </span>
  );
}
