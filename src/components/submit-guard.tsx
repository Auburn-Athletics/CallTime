"use client";

import { useEffect } from "react";

/**
 * Stops a double tap from saving twice (Jake, 2026-10-25). When a form that saves
 * (a server action) is sent, it's marked busy and further sends of it are ignored
 * until the save is answered. Its buttons dim and show a spinner (globals.css).
 * The save is the app's own request to the server with a "Next-Action" header, so
 * this watches for those to finish. A form whose send doesn't start a save within
 * a moment (a check failed in the browser) is unlocked again. A form can opt out
 * with data-repeat.
 */
export function SubmitGuard() {
  useEffect(() => {
    // Each form waits on the save it started, not on every save in flight: a background save
    // (Live Refresh, seen marks) used to keep buttons greyed out after their own save was done (Nov 27 list).
    let waiting: { form: HTMLFormElement; button: Element | null; started: boolean; timer: number }[] = [];
    const unlock = (form: HTMLFormElement) => {
      form.removeAttribute("aria-busy");
      for (const w of waiting.filter((w) => w.form === form)) {
        clearTimeout(w.timer);
        w.button?.removeAttribute("data-busy");
      }
      waiting = waiting.filter((w) => w.form !== form);
    };

    const realFetch = window.fetch;
    window.fetch = function (input: RequestInfo | URL, init?: RequestInit) {
      const action = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)).has("next-action");
      if (!action) return realFetch.call(window, input, init);
      const mine = waiting.filter((w) => !w.started);
      for (const w of mine) w.started = true;
      // React draws the answer right after it arrives; unlock once it has.
      const done = () => setTimeout(() => mine.forEach((w) => unlock(w.form)), 50);
      const result = realFetch.call(window, input, init);
      result.then(done, done);
      return result;
    };

    const onSubmit = (e: SubmitEvent) => {
      const form = e.target;
      if (!(form instanceof HTMLFormElement) || form.hasAttribute("data-repeat")) return;
      // Only forms that save: React gives those a placeholder action, and plain search forms keep a real one.
      const action = (e.submitter?.getAttribute("formaction") ?? form.getAttribute("action") ?? "").trim();
      if (!action.startsWith("javascript:") && form.method !== "post") return;
      if (form.getAttribute("aria-busy") === "true") {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      form.setAttribute("aria-busy", "true");
      // The button that was pressed gets a spinner (globals.css), since some saves take a few seconds.
      const button = e.submitter ?? null;
      button?.setAttribute("data-busy", "true");
      // If no save starts soon (nothing to send, or the browser stopped it), let it be sent again.
      const timer = window.setTimeout(() => {
        const w = waiting.find((w) => w.form === form);
        if (w && !w.started) unlock(form);
        // A save that never answers still frees the form after a while, so nobody is stuck.
        else if (w) w.timer = window.setTimeout(() => unlock(form), 20_000);
      }, 1500);
      waiting.push({ form, button, started: false, timer });
    };

    // On the window, so this runs before React (which listens on the document) sees the send.
    window.addEventListener("submit", onSubmit, true);
    return () => {
      window.removeEventListener("submit", onSubmit, true);
      window.fetch = realFetch;
    };
  }, []);
  return null;
}
