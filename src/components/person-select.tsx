"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

/** `group` starts a heading in the list when it changes; `hint` is a gray line under the name (Add Clock Time, 2026-11-03). */
export type PersonOption = { value: string; label: string; group?: string; hint?: string };

const squash = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z0-9 ]/g, "");

/**
 * A searchable employee dropdown (Jake, 2026-10-19): type part of a name to
 * narrow the list, then click a name or pick it with the arrow keys and Enter.
 * Works inside a form (the picked value goes in a hidden input called `name`)
 * or on its own through `onChange`. `options` can start with entries like
 * "All employees" (value "all" or "").
 */
export function PersonSelect({
  name,
  options,
  value,
  defaultValue = "",
  onChange,
  placeholder = "Type a name",
  required,
  label,
  className = "input",
}: {
  name?: string;
  options: PersonOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  /** The accessible name when there's no visible <label> around it. */
  label?: string;
  className?: string;
}) {
  const [own, setOwn] = useState(defaultValue);
  const picked = value ?? own;
  const labelOf = (v: string) => options.find((o) => o.value === v)?.label ?? "";
  const [text, setText] = useState(labelOf(picked));
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();

  // When the value changes from outside (or the options load), show its name.
  const pickedLabel = labelOf(picked);
  useEffect(() => {
    setText(pickedLabel);
  }, [pickedLabel]);

  const typed = open && text !== labelOf(picked) ? squash(text).trim() : "";
  const shown = useMemo(() => {
    if (!typed) return options;
    const words = typed.split(/\s+/);
    return options.filter((o) => {
      const l = squash(o.label);
      return words.every((w) => l.includes(w));
    });
  }, [options, typed]);

  useEffect(() => {
    input.current?.setCustomValidity(required && !picked ? "Pick a name from the list." : "");
  }, [required, picked]);

  useEffect(() => {
    list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (o: PersonOption) => {
    if (value === undefined) setOwn(o.value);
    onChange?.(o.value);
    setText(o.label);
    setOpen(false);
  };

  return (
    <div className="relative">
      {name && <input type="hidden" name={name} value={picked} />}
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[active] ? `${id}-${active}` : undefined}
        autoComplete="off"
        placeholder={placeholder}
        required={required}
        value={text}
        className={className}
        onFocus={(e) => {
          e.target.select();
          setActive(
            Math.max(
              0,
              options.findIndex((o) => o.value === picked),
            ),
          );
        }}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onBlur={() => {
          setOpen(false);
          setText(labelOf(picked));
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) return setOpen(true);
            const step = e.key === "ArrowDown" ? 1 : -1;
            setActive((a) => Math.min(Math.max(a + step, 0), Math.max(shown.length - 1, 0)));
          } else if (e.key === "Enter" && open) {
            e.preventDefault();
            if (shown[active]) choose(shown[active]);
          } else if (e.key === "Escape" && open) {
            e.preventDefault();
            setOpen(false);
            setText(labelOf(picked));
          }
        }}
      />
      <svg viewBox="0 0 20 20" className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden>
        <path d="M6 8l4 4 4-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {open && (
        <ul
          ref={list}
          id={`${id}-list`}
          role="listbox"
          className="absolute z-40 mt-1 max-h-64 w-full min-w-56 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 text-sm shadow-lg"
        >
          {shown.length === 0 ? (
            <li className="px-3 py-2 text-slate-500">No one matches &ldquo;{text}&rdquo;</li>
          ) : (
            shown.flatMap((o, i) => [
              o.group && o.group !== shown[i - 1]?.group && (
                <li
                  key={`group-${o.group}`}
                  role="presentation"
                  className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-slate-500 uppercase"
                >
                  {o.group}
                </li>
              ),
              <li
                key={o.value}
                id={`${id}-${i}`}
                data-i={i}
                role="option"
                aria-selected={o.value === picked}
                // mousedown, not click, so the pick lands before the input's blur closes the list.
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(o);
                }}
                onMouseEnter={() => setActive(i)}
                className={`cursor-pointer px-3 py-2 ${i === active ? "bg-brand-light" : ""} ${o.value === picked ? "font-semibold" : ""}`}
              >
                {o.label}
                {o.hint && <span className="block text-xs font-normal text-slate-500">{o.hint}</span>}
              </li>,
            ])
          )}
        </ul>
      )}
    </div>
  );
}
