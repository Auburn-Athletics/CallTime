"use client";

import { useActionState } from "react";
import { emailPushSetupSteps } from "@/app/notification-actions";

/** Emails everyone without push the steps to turn it on (Reports › Notifications). */
export function SendSetupSteps({ count, disabled }: { count: number; disabled: boolean }) {
  const [state, action, pending] = useActionState(emailPushSetupSteps, null);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(`Email the push notification steps to the ${count} ${count === 1 ? "employee" : "employees"} who haven't turned it on?`))
          e.preventDefault();
      }}
      className="flex flex-col items-end gap-1"
    >
      <button className="btn-primary text-sm" disabled={pending || disabled}>
        {pending ? "Sending…" : `Email Setup Steps to ${count}`}
      </button>
      {state && (
        <p className={`text-xs ${state.error ? "text-red-700" : "text-emerald-800"}`} role={state.error ? "alert" : "status"}>
          {state.error ?? state.ok}
        </p>
      )}
    </form>
  );
}
