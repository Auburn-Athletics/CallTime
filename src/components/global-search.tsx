"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { searchEverything, type SearchHit } from "@/app/search-actions";

/**
 * Search Everything (Jake, 2026-11-17): a search button in the header, and Ctrl+K (⌘K on a Mac), that finds pages,
 * people, games, settings and help, and jumps straight to one. Arrow keys move, Enter opens, Escape closes.
 */
export function GlobalSearch({ light }: { light?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [active, setActive] = useState(0);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    if (open) setTimeout(() => input.current?.focus(), 0);
  }, [open]);
  useEffect(() => {
    if (!q.trim()) {
      setHits([]);
      return;
    }
    const t = setTimeout(
      () =>
        start(async () => {
          setHits(await searchEverything(q));
          setActive(0);
        }),
      150,
    );
    return () => clearTimeout(t);
  }, [q]);

  const close = () => {
    setOpen(false);
    setQ("");
    setHits([]);
  };
  const go = (h: SearchHit) => {
    close();
    // Settings links carry ?section= and a #card, which a full load follows best (as Admin settings' own search does).
    if (h.href.includes("#")) window.location.href = h.href;
    else router.push(h.href);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search (Ctrl+K)"
        title="Search (Ctrl+K)"
        className={`flex h-10 items-center gap-2 rounded-full px-3 text-sm ring-brand/30 hover:ring-4 focus-visible:ring-4 ${
          // The bar is colored on phones, and on computers too when there's a secondary color.
          light ? "bg-white/15 text-current" : "bg-white/15 text-current md:bg-slate-100 md:text-slate-600"
        }`}
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
        <span className="hidden lg:inline">Search</span>
        <kbd className="hidden rounded border border-current/30 px-1 text-xs opacity-70 lg:inline">Ctrl K</kbd>
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/40 p-4 pt-[10vh]" onClick={close}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Search"
            className="w-full max-w-xl overflow-hidden rounded-xl bg-white text-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <input
              ref={input}
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") close();
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((a) => Math.min(hits.length - 1, a + 1));
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((a) => Math.max(0, a - 1));
                }
                if (e.key === "Enter" && hits[active]) go(hits[active]);
              }}
              placeholder="Search people, games, pages, settings and help"
              aria-label="Search"
              autoComplete="off"
              className="w-full border-b border-slate-200 px-4 py-4 text-base outline-none"
            />
            <ul className="max-h-[60vh] overflow-y-auto py-1" role="listbox" aria-label="Results">
              {hits.map((h, n) => (
                <li key={`${h.group}-${h.href}-${n}`} role="option" aria-selected={n === active}>
                  {(n === 0 || hits[n - 1].group !== h.group) && (
                    <p className="px-4 pt-3 pb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">{h.group}</p>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setActive(n)}
                    onClick={() => go(h)}
                    className={`block w-full px-4 py-2 text-left ${n === active ? "bg-slate-100" : ""}`}
                  >
                    <span className="block text-sm font-medium">{h.title}</span>
                    {h.detail && <span className="block text-xs text-slate-500">{h.detail}</span>}
                  </button>
                </li>
              ))}
              {q.trim() && !pending && hits.length === 0 && (
                <li className="px-4 py-3 text-sm text-slate-500">Nothing matches &ldquo;{q.trim()}&rdquo;. Try another word.</li>
              )}
              {!q.trim() && <li className="px-4 py-3 text-sm text-slate-500">Type a name, a game, or a word like &ldquo;payroll&rdquo;.</li>}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
