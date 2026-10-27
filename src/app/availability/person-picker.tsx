"use client";

import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState } from "react";
import { XIcon, CheckIcon } from "@/components/ui";

const squash = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z0-9 ]/g, "");

/**
 * Picks whose availability to show (Jake, 2026-10-19): type to search, then
 * check one or more employees. One shows their week to edit; two or more show
 * when the most of them are free. Administrators can also pick All employees.
 */
export function PersonPicker({
  people,
  selected,
  all = false,
  date,
  allowAll = false,
}: {
  people: { id: number; name: string }[];
  selected: number[];
  all?: boolean;
  date: string;
  allowAll?: boolean;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const nameOf = new Map(people.map((p) => [p.id, p.name]));

  const go = (ids: number[], everyone = false) => {
    const who = everyone ? "person=all" : ids.length === 1 ? `person=${ids[0]}` : ids.length ? `people=${ids.join(",")}` : "";
    router.push(`/availability?${who ? `${who}&` : ""}date=${date}`);
  };
  const toggle = (pid: number) => go(selected.includes(pid) ? selected.filter((x) => x !== pid) : [...selected, pid]);

  const words = squash(text).trim().split(/\s+/).filter(Boolean);
  const shown = useMemo(() => people.filter((p) => words.every((w) => squash(p.name).includes(w))), [people, words.join(" ")]); // eslint-disable-line react-hooks/exhaustive-deps
  const options = [...(allowAll && !words.length ? [{ id: 0, name: "All employees" }] : []), ...shown];
  const pick = (o: { id: number }) => (o.id === 0 ? go([], !all) : toggle(o.id));

  return (
    <div className="w-full max-w-xl space-y-2">
      <div
        ref={box}
        className="relative"
        onBlur={(e) => {
          if (!box.current?.contains(e.relatedTarget as Node)) setOpen(false);
        }}
      >
        <input
          type="text"
          role="combobox"
          aria-label="Search employees"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? `${id}-${active}` : undefined}
          autoComplete="off"
          placeholder={selected.length || all ? "Add another employee" : "Search employees"}
          value={text}
          className="input"
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(Math.max(a + (e.key === "ArrowDown" ? 1 : -1), 0), Math.max(options.length - 1, 0)));
            } else if (e.key === "Enter" && open && options[active]) {
              e.preventDefault();
              pick(options[active]);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
        />
        {open && (
          <ul
            id={`${id}-list`}
            role="listbox"
            aria-multiselectable
            className="absolute z-40 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 text-sm shadow-lg"
          >
            {options.length === 0 ? (
              <li className="px-3 py-2 text-slate-500">No one matches &ldquo;{text}&rdquo;</li>
            ) : (
              options.map((o, i) => {
                const on = o.id === 0 ? all : selected.includes(o.id);
                return (
                  <li
                    key={o.id}
                    id={`${id}-${i}`}
                    role="option"
                    aria-selected={on}
                    // mousedown so the input keeps focus and the list stays open for the next pick.
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pick(o);
                    }}
                    onMouseEnter={() => setActive(i)}
                    className={`flex cursor-pointer items-center gap-2.5 px-3 py-2 ${i === active ? "bg-brand-light" : ""} ${o.id === 0 ? "border-b border-slate-100 font-medium" : ""}`}
                  >
                    <span
                      aria-hidden
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] ${on ? "border-brand bg-brand text-white" : "border-slate-400"}`}
                    >
                      {on && <CheckIcon className="h-3 w-3" />}
                    </span>
                    {o.name}
                  </li>
                );
              })
            )}
          </ul>
        )}
      </div>
      {(selected.length > 0 || all) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {all ? (
            <Chip label="All employees" onRemove={() => go([])} />
          ) : (
            selected.map((pid) => <Chip key={pid} label={nameOf.get(pid) ?? "Employee"} onRemove={() => toggle(pid)} />)
          )}
          {(selected.length > 1 || all) && (
            <button type="button" onClick={() => go([])} className="px-1 text-sm font-medium text-brand hover:underline">
              Clear
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Chip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-brand-light py-1 pr-1 pl-3 text-sm font-medium text-slate-800">
      {label}
      <button type="button" onClick={onRemove} aria-label={`Remove ${label}`} className="rounded-full px-1.5 text-slate-600 hover:bg-white/70">
        <XIcon />
      </button>
    </span>
  );
}
