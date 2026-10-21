"use client";

import { useState, useTransition } from "react";
import { previewWeekAhead, saveWeekAhead } from "./actions";
import { rules } from "@/lib/rules";
import { WEEKDAY_LONG } from "@/lib/time";

const CHOICES = [
  { id: "off", label: "Off" },
  { id: "weekly", label: "Weekly" },
  { id: "biweekly", label: "Every 2 Weeks" },
  { id: "monthly", label: "Monthly" },
];

const covers = (choice: string) => {
  const day = WEEKDAY_LONG[rules().weekAheadDay];
  return {
    off: "You won't get it.",
    weekly: `Every ${day}, covering that week.`,
    biweekly: `Every other ${day}, covering those two weeks.`,
    monthly: `The first ${day} of each month, covering the weeks until the next one.`,
  }[choice];
};

/** Admin settings › Notifications › The Week Ahead: how often this administrator gets it (Jake, 2026-10-21). */
export function WeekAheadSetting({ choice: initial, email }: { choice: string; email: string | null }) {
  const [choice, setChoice] = useState(initial);
  const [message, setMessage] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label="How often" className="inline-flex max-w-full flex-wrap rounded-lg border border-orange-200 bg-white p-0.5">
        {CHOICES.map((c) => (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={choice === c.id}
            disabled={pending}
            onClick={() =>
              start(async () => {
                setChoice(c.id);
                setMessage((await saveWeekAhead(c.id)) ?? null);
              })
            }
            className={`shrink-0 rounded-md px-3 py-1.5 text-sm font-medium ${choice === c.id ? "bg-accent text-white" : "text-slate-600 hover:bg-slate-100"}`}
          >
            {c.label}
          </button>
        ))}
      </div>
      <p className="text-sm text-slate-600">
        {covers(choice)}
        {choice !== "off" && email && <> Sent to {email}.</>}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn-secondary"
          disabled={pending}
          onClick={() => start(async () => setMessage((await previewWeekAhead()) ?? null))}
        >
          Send Me a Preview
        </button>
        {message && (
          <span className={`text-sm ${message.error ? "text-red-700" : "text-emerald-700"}`} role={message.error ? "alert" : "status"}>
            {message.error ?? message.ok}
          </span>
        )}
      </div>
    </div>
  );
}
