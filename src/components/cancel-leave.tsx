"use client";

import { useState, useTransition } from "react";
import { cancelLeave } from "@/app/actions";
import { toast } from "@/components/toaster";
import { useRouter } from "next/navigation";

/**
 * Cancel Leave (Dec 1 list, Jake): an employee takes back a request that's waiting, or leave that's already approved.
 * It asks first, because cancelling approved leave makes them schedulable on those days again.
 */
export function CancelLeave({ id, approved, token }: { id: number; approved: boolean; token?: string }) {
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const router = useRouter();
  if (!asking)
    return (
      <button type="button" className="text-sm font-medium text-red-700 hover:underline" onClick={() => setAsking(true)}>
        {approved ? "Cancel Approved Leave" : "Cancel Request"}
      </button>
    );
  return (
    <span className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="Confirm cancelling leave">
      <span className="text-slate-700">
        {approved ? "Cancel this approved leave? You'll be schedulable on those days again." : "Cancel this leave request?"}
      </span>
      <button
        type="button"
        className="btn-danger btn-sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await cancelLeave(id, token);
            toast(r.error ?? r.ok ?? "Done", r.error ? "error" : "ok");
            setAsking(false);
            router.refresh();
          })
        }
      >
        {pending ? "Cancelling…" : "Yes, Cancel It"}
      </button>
      <button type="button" className="btn-secondary btn-sm" onClick={() => setAsking(false)}>
        Keep It
      </button>
    </span>
  );
}
