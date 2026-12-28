"use client";

import { useEffect, useState } from "react";

export type ProfileTab = { key: string; label: string; short?: string; content: React.ReactNode };

/**
 * Profile split into tabs (review, Jake 2026-11-26): About Me, Notifications, Sign-In and Security, My Record.
 * Every tab is on the page, so forms keep what was typed; only the picked one shows. A link to a section
 * (like /profile#notifications) opens the tab it's in, and the picked tab goes in the address as ?tab=.
 */
export function ProfileTabs({ tabs, initial }: { tabs: ProfileTab[]; initial?: string }) {
  const [current, setCurrent] = useState(tabs.some((t) => t.key === initial) ? initial! : tabs[0].key);

  useEffect(() => {
    const fromHash = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      if (!id) return;
      const panel = document.getElementById(id)?.closest<HTMLElement>("[data-tab]");
      if (panel?.dataset.tab) {
        setCurrent(panel.dataset.tab);
        requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
      }
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  const pick = (key: string) => {
    setCurrent(key);
    const url = new URL(location.href);
    url.searchParams.set("tab", key);
    url.hash = "";
    history.replaceState(null, "", url);
  };

  return (
    <>
      {/* The same boxed switcher as every other tab (SegmentTabs, docs/DESIGN.md). */}
      <div
        role="tablist"
        aria-label="Profile"
        className="mb-6 flex w-fit max-w-full overflow-x-auto rounded-lg border border-slate-200 bg-white p-0.5"
      >
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`tab-${t.key}`}
            aria-selected={current === t.key}
            aria-controls={`panel-${t.key}`}
            onClick={() => pick(t.key)}
            className={`min-h-8 shrink-0 rounded-md px-3 py-1 text-sm font-medium whitespace-nowrap ${
              current === t.key ? "bg-accent text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            {t.short ? (
              <>
                <span className="sm:hidden">{t.short}</span>
                <span className="max-sm:hidden">{t.label}</span>
              </>
            ) : (
              t.label
            )}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.key} role="tabpanel" id={`panel-${t.key}`} aria-labelledby={`tab-${t.key}`} data-tab={t.key} hidden={current !== t.key}>
          {t.content}
        </div>
      ))}
    </>
  );
}
