"use client";

import { useActionState } from "react";

type Result = { error?: string; ok?: string } | null;

/**
 * A form for a Time Clock action that answers with an error (security review, 2026-11-18): saving a clock-out
 * before the clock-in, someone's own time, a closed pay period. The reason shows under the buttons instead of
 * the page quietly staying as it was.
 */
export function PunchForm({
  action,
  className,
  dark,
  children,
}: {
  action: (form: FormData) => Promise<Result>;
  className?: string;
  dark?: boolean;
  children: React.ReactNode;
}) {
  const [state, run] = useActionState(async (_prev: Result, form: FormData) => (await action(form)) ?? null, null);
  return (
    <form action={run} className={className}>
      {children}
      {state?.error && (
        <p role="alert" className={`basis-full text-xs font-medium whitespace-normal ${dark ? "text-red-300" : "text-red-700"}`}>
          {state.error}
        </p>
      )}
    </form>
  );
}
