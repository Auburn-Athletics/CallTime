"use client";

import { useActionState } from "react";
import { approveCorrection, declineCorrection } from "@/app/actions";
import { useActionDone } from "@/components/toaster";

type Result = { error?: string; ok?: string } | null;

/** Approve or Decline for one clock-out request. */
export function CorrectionButtons({ id }: { id: number }) {
  const [approved, approve, approving] = useActionState(async (_p: Result, f: FormData) => (await approveCorrection(f)) ?? null, null);
  const [declined, decline, declining] = useActionState(async (_p: Result, f: FormData) => (await declineCorrection(f)) ?? null, null);
  useActionDone(approved, { toastErrors: true });
  useActionDone(declined, { toastErrors: true });
  return (
    <div className="flex gap-2">
      <form action={decline}>
        <input type="hidden" name="correctionId" value={id} />
        <button className="btn-secondary btn-sm" disabled={approving || declining}>
          {declining ? "Declining…" : "Decline"}
        </button>
      </form>
      <form action={approve}>
        <input type="hidden" name="correctionId" value={id} />
        <button className="btn-primary btn-sm" disabled={approving || declining}>
          {approving ? "Approving…" : "Approve"}
        </button>
      </form>
    </div>
  );
}
