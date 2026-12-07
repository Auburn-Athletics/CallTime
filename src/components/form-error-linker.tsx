"use client";

import { useEffect } from "react";

/**
 * Ties form errors to their fields (Dec 7 list, Jake: errors were read out but weren't connected to the box they were
 * about, WCAG 3.3.1). Whenever an error message (role="alert") shows up inside a form, pop-up or group, the fields in it
 * get aria-describedby pointing at the message, so a screen reader reads it when the field is focused, and the field
 * that most likely caused it (a box the browser calls invalid, else the one last used, else the only one) gets
 * aria-invalid. The links are taken off again when the message goes away. One place, so every form gets it.
 */
const FIELDS = 'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]), select, textarea';
const LINK = "data-error-linked";
let counter = 0;

export function FormErrorLinker() {
  useEffect(() => {
    const last = new WeakMap<Element, HTMLElement>();
    const scopeOf = (el: Element) => el.closest("form, dialog, fieldset");
    const onFocus = (e: Event) => {
      const t = e.target as HTMLElement | null;
      if (!t?.matches?.(FIELDS)) return;
      const scope = scopeOf(t);
      if (scope) last.set(scope, t);
    };
    const unlinkAll = () => {
      for (const el of document.querySelectorAll<HTMLElement>(`[${LINK}]`)) {
        const keep = (el.getAttribute("aria-describedby") ?? "").split(/\s+/).filter((id) => id && !id.startsWith("calltime-err-"));
        if (keep.length) el.setAttribute("aria-describedby", keep.join(" "));
        else el.removeAttribute("aria-describedby");
        if (el.getAttribute(LINK) === "invalid") el.removeAttribute("aria-invalid");
        el.removeAttribute(LINK);
      }
    };
    const scan = () => {
      unlinkAll();
      for (const alert of document.querySelectorAll<HTMLElement>('[role="alert"]')) {
        if (!alert.textContent?.trim() || alert.closest("[aria-live]")) continue; // toasts announce themselves
        const scope = scopeOf(alert);
        if (!scope) continue;
        const controls = [...scope.querySelectorAll<HTMLElement>(FIELDS)].filter((c) => !(c as HTMLInputElement).disabled && c.offsetParent !== null);
        if (!controls.length) continue;
        if (!alert.id) alert.id = `calltime-err-${++counter}`;
        const invalid = controls.filter((c) => (c as HTMLInputElement).checkValidity?.() === false);
        const used = last.get(scope);
        const culprits = invalid.length ? invalid : used && controls.includes(used) ? [used] : controls.length === 1 ? controls : [];
        for (const c of controls) {
          const ids = new Set((c.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean));
          ids.add(alert.id);
          c.setAttribute("aria-describedby", [...ids].join(" "));
          if (culprits.includes(c)) {
            if (!c.hasAttribute("aria-invalid")) {
              c.setAttribute("aria-invalid", "true");
              c.setAttribute(LINK, "invalid");
            } else if (!c.hasAttribute(LINK)) c.setAttribute(LINK, "described");
          } else if (!c.hasAttribute(LINK)) c.setAttribute(LINK, "described");
        }
      }
    };
    let frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(scan);
    };
    const watcher = new MutationObserver(later);
    watcher.observe(document.body, { childList: true, subtree: true, characterData: true });
    document.addEventListener("focusin", onFocus);
    later();
    return () => {
      watcher.disconnect();
      document.removeEventListener("focusin", onFocus);
      cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
