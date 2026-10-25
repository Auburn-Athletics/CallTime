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
    let saving = 0;
    let waiting: { form: HTMLFormElement; started: boolean; timer: number }[] = [];
    const unlock = (form: HTMLFormElement) => {
      form.removeAttribute("aria-busy");
      waiting = waiting.filter((w) => w.form !== form);
    };
    const settle = () => {
      if (saving > 0) return;
      for (const w of waiting.filter((w) => w.started)) {
        clearTimeout(w.timer);
        unlock(w.form);
      }
    };

    const realFetch = window.fetch;
    window.fetch = function (input: RequestInfo | URL, init?: RequestInit) {
      const action = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)).has("next-action");
      if (!action) return realFetch.call(window, input, init);
      saving++;
      for (const w of waiting) w.started = true;
      const done = () => {
        saving--;
        // React draws the answer right after it arrives; unlock once it has.
        setTimeout(settle, 50);
      };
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
      // If no save starts soon (nothing to send, or the browser stopped it), let it be sent again.
      const timer = window.setTimeout(() => {
        const w = waiting.find((w) => w.form === form);
        if (w && !w.started) unlock(form);
        // A save that never answers still frees the form after a while, so nobody is stuck.
        else if (w) w.timer = window.setTimeout(() => unlock(form), 30_000);
      }, 1500);
      waiting.push({ form, started: false, timer });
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
