"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/components/toaster";
import { copyCrewFrom, crewSources } from "@/app/actions";
import { formatShortDay } from "@/lib/time";

type Source = { id: number; title: string; callTime: string; crew: number };

/**
 * Use Crew From on a game's page (Jake, 2026-11-17): pick a past game of the same sport and its crew fills this game's
 * empty spots, position by position, as far as each person is free and qualified. Nothing is published.
 */
export function UseCrewFrom({ eventId, label }: { eventId: number; label?: string }) {
  const [open, setOpen] = useState(false);
  const [games, setGames] = useState<Source[] | null>(null);
  const [result, setResult] = useState<{ error?: string; ok?: string }>();
  const [pending, start] = useTransition();
  const router = useRouter();
  const toggle = () => {
    setOpen((o) => !o);
    setResult(undefined);
    if (!games)
      start(async () => {
        const r = await crewSources(eventId);
        if (r.error) setResult({ error: r.error });
        setGames(r.games ?? []);
      });
  };
  const use = (g: Source) =>
    start(async () => {
      const r = await copyCrewFrom(eventId, g.id);
      setResult(r);
      setOpen(false);
      // The page showed the old crew until it was reloaded (Dec 1 list, Jake): draw it again, and say what happened.
      router.refresh();
      toast(r.error ?? r.ok ?? "Done", r.error ? "error" : "ok");
    });
  return (
    <div className="relative">
      <button type="button" className="btn-secondary" aria-expanded={open} onClick={toggle}>
        Use Crew From…{label ? ` (${label})` : ""}
      </button>
      {open && (
        <div className="card absolute right-0 z-20 mt-2 w-80 max-w-[90vw] p-2 text-left text-sm shadow-lg">
          <p className="px-2 py-1 text-xs text-slate-500">Fill the empty spots with the crew from:</p>
          {!games || pending ? (
            <p className="px-2 py-2 text-slate-500">Loading…</p>
          ) : games.length ? (
            <ul>
              {games.map((g) => (
                <li key={g.id}>
                  <button
                    type="button"
                    onClick={() => use(g)}
                    className="flex w-full items-baseline justify-between gap-3 rounded-md px-2 py-2 text-left hover:bg-slate-50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{g.title}</span>
                      <span className="text-xs text-slate-500">{formatShortDay(g.callTime)}</span>
                    </span>
                    <span className="shrink-0 text-xs text-slate-500">{g.crew} crew</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-2 py-2 text-slate-500">No earlier games of this kind have a crew yet.</p>
          )}
        </div>
      )}
      {result && (
        <p
          className={`absolute right-0 z-10 mt-2 w-80 max-w-[90vw] rounded-lg px-3 py-2 text-sm shadow ${result.error ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"}`}
          role={result.error ? "alert" : "status"}
        >
          {result.error ?? result.ok}
        </p>
      )}
    </div>
  );
}
