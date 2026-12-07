"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { approvePunches, undoApprovePunches } from "@/app/actions";
import { toast } from "@/components/toaster";

/**
 * Approve the time sheets that match their shift (walkthrough, Dec 7, Jake): clocked in and out within 5 minutes of the
 * scheduled times, so there's nothing to check. The rest still go to Time Clock › Manage. The toast can undo it.
 */
export function ApproveMatching({ ids, minutes }: { ids: number[]; minutes: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (!ids.length) return null;
  const approve = () =>
    start(async () => {
      const form = new FormData();
      ids.forEach((id) => form.append("punchIds", String(id)));
      const r = await approvePunches(form);
      const done = r.approvedIds ?? [];
      toast(
        r.ok ?? r.error ?? "Done",
        r.error ? "error" : "ok",
        done.length
          ? {
              run: async () => {
                const f = new FormData();
                done.forEach((id) => f.append("punchIds", String(id)));
                const u = await undoApprovePunches(f);
                toast(u?.ok ?? u?.error ?? "Undone", u?.error ? "error" : "ok");
                router.refresh();
              },
            }
          : undefined,
      );
      router.refresh();
    });
  return (
    <p className="mb-3 flex flex-wrap items-center gap-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900 ring-1 ring-emerald-200">
      <span className="flex-1">
        {ids.length} {ids.length === 1 ? "matches" : "match"} the schedule within {minutes} minutes at both ends.
      </span>
      <button type="button" className="btn-primary" onClick={approve} disabled={pending}>
        {pending ? "Approving…" : `Approve ${ids.length} That Match`}
      </button>
    </p>
  );
}
