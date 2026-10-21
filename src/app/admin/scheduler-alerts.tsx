"use client";

import { useState, useTransition } from "react";
import { Avatar } from "@/components/ui";
import { saveSchedulerAlert } from "./actions";
import { Pager } from "./permissions";

type Scheduler = { id: number; firstName: string; lastName: string; photoVersion: string | null; scope: string };

const PAGE_SIZE = 20;

/**
 * Scheduler Alerts (Jake, 2026-10-21): which schedulers get an email when someone releases or asks to
 * pick up a shift in what they schedule. 20 at a time with a search, like Permissions and the Staff tab.
 */
export function SchedulerAlerts({ schedulers, initial }: { schedulers: Scheduler[]; initial: number[] }) {
  const [on, setOn] = useState(() => new Set(initial));
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [pending, start] = useTransition();
  const q = query.trim().toLowerCase();
  const matching = schedulers.filter((s) => !q || `${s.firstName} ${s.lastName}`.toLowerCase().includes(q));
  const pages = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
  const at = Math.min(page, pages - 1);
  const shown = matching.slice(at * PAGE_SIZE, (at + 1) * PAGE_SIZE);
  const save = (who: number | "all", value: boolean) =>
    start(async () => {
      // Shown right away; the saved list replaces it.
      setOn((cur) => {
        const next = new Set(cur);
        for (const id of who === "all" ? schedulers.map((s) => s.id) : [who]) {
          if (value) next.add(id);
          else next.delete(id);
        }
        return next;
      });
      const { ids } = await saveSchedulerAlert(who, value);
      setOn(new Set(ids));
    });

  if (!schedulers.length) return <p className="text-sm text-slate-500">No schedulers yet. Make someone a scheduler under Permissions below.</p>;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(0);
          }}
          placeholder="Search schedulers"
          aria-label="Search schedulers"
          className="input w-auto min-w-0 flex-1"
        />
        <button type="button" className="btn-secondary" disabled={pending} onClick={() => save("all", true)}>
          Turn On for All
        </button>
        <button type="button" className="btn-secondary" disabled={pending} onClick={() => save("all", false)}>
          Turn Off for All
        </button>
      </div>
      {shown.length === 0 ? (
        <p className="rounded-lg border border-slate-200 px-3 py-4 text-center text-sm text-slate-500">No schedulers match.</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {shown.map((s) => {
            const checked = on.has(s.id);
            return (
              <li key={s.id} className="flex items-center gap-3 px-3 py-2.5">
                <Avatar person={s} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {s.lastName}, {s.firstName}
                  </p>
                  <p className="truncate text-xs text-slate-500">{s.scope || "Nothing to schedule yet"}</p>
                </div>
                <span className={`text-sm font-medium ${checked ? "text-emerald-700" : "text-slate-500"}`}>{checked ? "On" : "Off"}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  aria-label={`Release and pickup emails for ${s.firstName} ${s.lastName}`}
                  disabled={pending}
                  onClick={() => save(s.id, !checked)}
                  className={`relative h-6 w-11 shrink-0 rounded-full transition ${checked ? "bg-brand" : "bg-slate-300"}`}
                >
                  <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? "left-5.5" : "left-0.5"}`} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {matching.length > PAGE_SIZE && (
        <Pager
          first={at * PAGE_SIZE + 1}
          last={at * PAGE_SIZE + shown.length}
          total={matching.length}
          onPrev={at > 0 ? () => setPage(at - 1) : undefined}
          onNext={at < pages - 1 ? () => setPage(at + 1) : undefined}
        />
      )}
    </div>
  );
}
