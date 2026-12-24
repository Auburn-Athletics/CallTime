"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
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
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  // Where focus was before the search opened (the button, or wherever Ctrl+K was pressed); it goes back there on close.
  const opener = useRef<HTMLElement | null>(null);
  const router = useRouter();
  const listId = useId();
  const optionId = (n: number) => `${listId}-${n}`;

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
  // A native modal dialog (as in the crew picker) keeps Tab inside it and hides the rest of the page from screen readers.
  useEffect(() => {
    const d = dialog.current;
    if (!open || !d || d.open) return;
    const focused = document.activeElement;
    opener.current = focused instanceof HTMLElement && focused !== document.body ? focused : trigger.current;
    d.showModal();
    input.current?.focus();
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

  const close = () => dialog.current?.close();
  // Runs however the dialog closes (Escape, the backdrop, a result).
  const onClose = () => {
    setOpen(false);
    setQ("");
    setHits([]);
    opener.current?.focus();
  };
  const go = (h: SearchHit) => {
    // Going to another page: focus belongs there, not back on the button.
    opener.current = null;
    close();
    // Settings links carry ?section= and a #card, which a full load follows best (as Admin settings' own search does).
    if (h.href.includes("#")) window.location.href = h.href;
    else router.push(h.href);
  };
  // Results come in groups (People, Games…), each labelled by its name.
  const groups: { name: string; items: { hit: SearchHit; n: number }[] }[] = [];
  hits.forEach((hit, n) => {
    const last = groups[groups.length - 1];
    if (last?.name === hit.group) last.items.push({ hit, n });
    else groups.push({ name: hit.group, items: [{ hit, n }] });
  });
  const expanded = open && hits.length > 0;
  const status = !q.trim()
    ? "Type a name, a game, or a word like “payroll”."
    : hits.length
      ? `${hits.length} result${hits.length === 1 ? "" : "s"}. Arrow keys move, Enter opens.`
      : pending
        ? ""
        : `Nothing matches “${q.trim()}”. Try another word.`;

  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen(true)}
        aria-keyshortcuts="Control+K Meta+K"
        aria-haspopup="dialog"
        title="Search (Ctrl+K)"
        className={`tap flex h-10 items-center gap-2 rounded-full px-3 text-sm ring-brand/30 hover:ring-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current ${
          // The bar is colored on phones, and on computers too when there's a secondary color.
          light ? "bg-white/15 text-current" : "bg-white/15 text-current md:bg-slate-100 md:text-slate-600"
        }`}
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
        <span className="sr-only lg:not-sr-only">Search</span>
        <kbd className="hidden rounded border border-current/30 px-1 text-xs lg:inline" aria-hidden>
          Ctrl K
        </kbd>
      </button>
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog */}
      <dialog
        ref={dialog}
        onClose={onClose}
        aria-label="Search"
        data-sheet="off" className="mx-auto mt-[10vh] w-[min(36rem,calc(100vw-2rem))] overflow-hidden rounded-xl bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-black/50"
        onClick={(e) => e.target === dialog.current && close()}
      >
        {open && (
          <>
            <input
              ref={input}
              type="search"
              role="combobox"
              aria-expanded={expanded}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={expanded && hits[active] ? optionId(active) : undefined}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  close();
                }
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((a) => Math.min(hits.length - 1, a + 1));
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((a) => Math.max(0, a - 1));
                }
                if (e.key === "Enter" && hits[active]) {
                  e.preventDefault();
                  go(hits[active]);
                }
              }}
              placeholder="Search people, games, pages, settings and help"
              aria-label="Search"
              autoComplete="off"
              className="w-full border-b border-slate-200 px-4 py-4 text-base outline-none focus-visible:border-b-2 focus-visible:border-brand"
            />
            <div id={listId} role="listbox" aria-label="Results" className="max-h-[60vh] overflow-y-auto">
              {groups.map((g) => (
                <div key={g.items[0].n} role="group" aria-labelledby={`${listId}-g${g.items[0].n}`}>
                  <div
                    id={`${listId}-g${g.items[0].n}`}
                    role="presentation"
                    className="px-4 pt-3 pb-1 text-xs font-semibold tracking-wide text-slate-600 uppercase"
                  >
                    {g.name}
                  </div>
                  {g.items.map(({ hit: h, n }) => (
                    // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- the keyboard moves through results from the search box
                    <div
                      key={`${h.href}-${n}`}
                      id={optionId(n)}
                      role="option"
                      aria-selected={n === active}
                      tabIndex={-1}
                      onMouseEnter={() => setActive(n)}
                      onClick={() => go(h)}
                      className={`cursor-pointer px-4 py-2 ${n === active ? "bg-slate-100" : ""}`}
                    >
                      <span className="block text-sm font-medium">{h.title}</span>
                      {h.detail && <span className="block text-xs text-slate-600">{h.detail}</span>}
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <p className="px-4 py-3 text-sm text-slate-600" role="status">
              {status}
            </p>
          </>
        )}
      </dialog>
    </>
  );
}
