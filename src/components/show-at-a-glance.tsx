"use client";

import { useRef } from "react";
import { XIcon } from "@/components/ui";
import type { GlanceData } from "@/lib/production-book";

/**
 * Show at a Glance, beside Shift Details on a shift (Jake, 2026-12-09): what this position needs from the game's
 * production book, such as the cameras, a replay operator's machine and looks, or what changed since the last game.
 */
export function ShowAtAGlance({ data, label }: { data: GlanceData; label?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="rounded-lg bg-white px-3 py-2 text-sm font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
      >
        Show at a Glance
      </button>
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog */}
      <dialog
        ref={dialog}
        aria-label="Show at a Glance"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto max-h-[min(44rem,calc(100dvh-2rem))] w-[min(34rem,calc(100vw-1.5rem))] rounded-xl p-0 text-slate-900 shadow-xl backdrop:bg-black/50"
      >
        <div className="p-4 sm:p-6 text-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Show at a Glance</h2>
              <p className="text-slate-500">{[label, data.subtitle].filter(Boolean).join(" · ")}</p>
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
          {data.sections.map((section) => (
            <section key={section.heading} className="mt-4" aria-labelledby={`glance-${section.heading.replace(/\W+/g, "-")}`}>
              <h3 id={`glance-${section.heading.replace(/\W+/g, "-")}`} className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                {section.heading}
              </h3>
              {section.note && <p className="mt-1 text-slate-600">{section.note}</p>}
              {section.cards && section.cards.length > 0 && (
                <ul className="mt-2 space-y-2">
                  {section.cards.map((card, i) => (
                    <li key={`${card.title}-${i}`} className="rounded-lg border border-slate-200 px-3 py-2">
                      <p className="font-semibold">{card.title}</p>
                      <dl className="mt-1 grid grid-cols-[7rem_1fr] gap-x-3 gap-y-0.5">
                        {card.fields.map(([name, value]) => (
                          <div key={name} className="contents">
                            <dt className="text-slate-500">{name}</dt>
                            <dd>{value}</dd>
                          </div>
                        ))}
                      </dl>
                    </li>
                  ))}
                </ul>
              )}
              {section.lines && (
                <ul className="mt-2 list-disc space-y-1 pl-6">
                  {section.lines.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      </dialog>
    </>
  );
}
