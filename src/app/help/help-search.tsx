"use client";

import { useState } from "react";
import type { HelpTopic } from "@/lib/help";

/** The Help page's topics with a search box that narrows them as you type (Jake, 2026-11-13). */
export function HelpSearch({ topics }: { topics: HelpTopic[] }) {
  const [q, setQ] = useState("");
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = (text: string) => words.every((w) => text.toLowerCase().includes(w));
  const shown = topics
    .map((t) => ({ ...t, items: words.length ? t.items.filter((i) => hits(`${t.title} ${i.q} ${i.a}`)) : t.items }))
    .filter((t) => t.items.length);
  return (
    <>
      <label className="mb-4 block">
        <span className="sr-only">Search help</span>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search help, like “swap” or “Kronos”"
          className="input w-full"
        />
      </label>
      {!q && (
        <nav aria-label="Help topics" className="mb-6 flex flex-wrap gap-2">
          {topics.map((t) => (
            <a key={t.id} href={`#${t.id}`} className="btn-secondary btn-sm">
              {t.title}
            </a>
          ))}
        </nav>
      )}
      {shown.length === 0 && (
        <p className="card p-4 text-sm text-slate-600">Nothing matches “{q}”. Try another word, or use Leave Feedback in your account menu to ask.</p>
      )}
      <div className="space-y-6">
        {shown.map((t) => (
          <section key={t.id} id={t.id} className="card scroll-mt-4">
            <h2 className="border-b border-slate-100 p-4 font-semibold">{t.title}</h2>
            <div className="divide-y divide-slate-100">
              {t.items.map((i) => (
                <details key={i.q} open={words.length > 0} className="group p-4">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 font-medium [&::-webkit-details-marker]:hidden">
                    {i.q}
                    <span className="text-slate-400 transition-transform group-open:rotate-180" aria-hidden>
                      ▾
                    </span>
                  </summary>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{i.a}</p>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
