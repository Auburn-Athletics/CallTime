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
      <div role="tablist" aria-label="Profile" className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-200">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`tab-${t.key}`}
            aria-selected={current === t.key}
            aria-controls={`panel-${t.key}`}
            onClick={() => pick(t.key)}
            className={`-mb-px shrink-0 border-b-2 px-2.5 py-2 text-sm sm:px-3 font-medium whitespace-nowrap ${
              current === t.key ? "border-brand text-brand" : "border-transparent text-slate-600 hover:text-slate-900"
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
