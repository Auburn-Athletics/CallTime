"use client";

import { useActionState } from "react";
import { saveAdminTwoStep } from "@/app/admin/actions";
import type { AdminTwoStepRule } from "@/lib/admin-two-step";

/** Admin settings › Sign-In › Require 2-Step for Administrators (Dec 23 2026): off unless turned on with a start date. */
export function AdminTwoStepForm({ rule }: { rule: AdminTwoStepRule }) {
  const [state, action, pending] = useActionState(saveAdminTwoStep, null);
  return (
    <form action={action} className="mt-3 flex flex-wrap items-end gap-3 text-sm">
      <label className="flex items-center gap-2">
        <input type="checkbox" name="on" defaultChecked={rule.on} />
        <span className="font-medium">Require 2-Step Sign-In or Face ID for administrators</span>
      </label>
      <label>
        <span className="label">Starting</span>
        <input type="date" name="startsOn" defaultValue={rule.startsOn ?? ""} className="input w-44" />
      </label>
      <button className="btn-secondary" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </button>
      {state?.ok && (
        <span className="text-emerald-700" role="status">
          {state.ok}
        </span>
      )}
      {state?.error && (
        <span className="text-red-700" role="alert">
          {state.error}
        </span>
      )}
    </form>
  );
}
