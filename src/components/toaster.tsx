"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * A short confirmation at the bottom of the screen after an action finishes (Nov 27 list, Jake):
 * "Approved", "Released", "Saved". Dialogs close once their action is done, so this is where the
 * person sees it worked. Screen readers hear it through the live region.
 */
type Toast = { id: number; text: string; tone: "ok" | "error"; undo?: Undo };
/** An Undo button on a toast (Dec 1 list, Jake: bulk approving and Delete Schedule can be undone). It stays up longer. */
export type Undo = { label?: string; run: () => void | Promise<void> };
const EVENT = "calltime:toast";

export function toast(text: string, tone: Toast["tone"] = "ok", undo?: Undo) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { text, tone, undo } }));
}

export function Toaster() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(0);
  const router = useRouter();
  useEffect(() => {
    const show = (e: Event) => {
      const { text, tone, undo } = (e as CustomEvent<Omit<Toast, "id">>).detail;
      const id = ++next.current;
      setToasts((t) => [...t.slice(-2), { id, text, tone, undo }]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), undo ? 15000 : tone === "error" ? 8000 : 4000);
    };
    window.addEventListener(EVENT, show);
    return () => window.removeEventListener(EVENT, show);
  }, []);
  // One live region for confirmations and one alert region for errors, always on the page, so each message is read once
  // (Dec 7 list, Jake: screen readers read duplicates; every message used to sit in a live region with its own role).
  const shown = (tone: Toast["tone"]) =>
    toasts
      .filter((t) => t.tone === tone)
      .map((t) => (
        <p
          key={t.id}
          className={`pop-in pointer-events-auto max-w-md rounded-xl px-4 py-2.5 text-sm font-medium shadow-lg ${
            t.tone === "error" ? "bg-red-700 text-white" : "bg-slate-900 text-white"
          }`}
        >
          {t.tone === "ok" && <span aria-hidden="true">✓ </span>}
          {t.text}
          {t.undo && (
            <button
              type="button"
              className="ml-3 min-h-6 rounded-md bg-white/20 px-2 py-0.5 font-semibold underline hover:bg-white/30"
              onClick={async () => {
                setToasts((all) => all.filter((x) => x.id !== t.id));
                await t.undo!.run();
                router.refresh();
              }}
            >
              {t.undo.label ?? "Undo"}
            </button>
          )}
        </p>
      ));
  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div role="status" className="flex flex-col items-center gap-2">
        {shown("ok")}
      </div>
      <div role="alert" className="flex flex-col items-center gap-2">
        {shown("error")}
      </div>
    </div>
  );
}

/**
 * After a server action answers: a confirmation toast, fresh lists without a reload, and
 * `onOk` (usually closing the dialog). Errors stay in the dialog, so they're toasted only when asked.
 */
export function useActionDone(
  state: { ok?: string; error?: string } | null | undefined,
  { onOk, refresh = true, toastErrors = false }: { onOk?: () => void; refresh?: boolean; toastErrors?: boolean } = {},
) {
  const router = useRouter();
  const last = useRef(state);
  useEffect(() => {
    if (!state || state === last.current) return;
    last.current = state;
    if (state.ok) {
      toast(state.ok);
      if (refresh) router.refresh();
      onOk?.();
    } else if (state.error && toastErrors) toast(state.error, "error");
    // Only a new answer counts; onOk and the router don't change what happened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
}
