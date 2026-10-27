"use client";

import { useState, useTransition } from "react";
import { wishBirthday } from "@/app/birthday-actions";
import { CheckIcon } from "@/components/ui";

/** Wish Happy Birthday on the Dashboard's birthday banner (Jake, 2026-10-27): once a year per coworker. */
export function WishBirthdayButton({ personId, firstName, wished }: { personId: number; firstName: string; wished: boolean }) {
  const [done, setDone] = useState(wished);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  if (done)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-white/80 px-3 py-1.5 text-sm font-medium text-emerald-700 ring-1 ring-emerald-200">
        <CheckIcon className="h-4 w-4" /> You wished {firstName} a happy birthday
      </span>
    );
  return (
    <span className="inline-flex flex-col">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await wishBirthday(personId);
            if (r.error) setError(r.error);
            else setDone(true);
          })
        }
        className="btn-primary btn-sm"
      >
        {pending ? "Sending…" : `🎂 Wish ${firstName} Happy Birthday`}
      </button>
      {error && (
        <span role="alert" className="mt-1 text-xs text-red-700">
          {error}
        </span>
      )}
    </span>
  );
}
