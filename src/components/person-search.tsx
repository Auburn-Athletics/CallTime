"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { Avatar, XIcon } from "@/components/ui";

type Person = { id: number; firstName: string; lastName: string; photoVersion: string | null };

/**
 * Type a name, pick a person, and the schedule narrows to just their shifts.
 * The choice lives in the URL (?person=), so every view and date jump keeps it.
 */
export function PersonSearch({ people, selected }: { people: Person[]; selected?: Person }) {
  const router = useRouter();
  const params = useSearchParams();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();

  const q = query.trim().toLowerCase();
  const matches = (
    q ? people.filter((p) => `${p.firstName} ${p.lastName} ${p.lastName}, ${p.firstName}`.toLowerCase().includes(q)) : people
  ).slice(0, 8);

  const go = (personId?: number) => {
    const next = new URLSearchParams(params.toString());
    if (personId) next.set("person", String(personId));
    else next.delete("person");
    setQuery("");
    setOpen(false);
    router.push(`/schedule?${next}`);
  };

  if (selected) {
    return (
      <div className="inline-flex items-center gap-2 rounded-full bg-brand py-1 pr-1 pl-1 text-sm text-white">
        <Avatar person={selected} size={24} />
        <span className="font-medium">
          {selected.firstName} {selected.lastName}&rsquo;s shifts
        </span>
        <button
          type="button"
          onClick={() => go()}
          className="rounded-full px-2 py-0.5 hover:bg-white/20"
          aria-label="Show everyone again"
          title="Show everyone again"
        >
          <XIcon />
        </button>
      </div>
    );
  }

  return (
    <div className="relative w-full sm:w-64">
      <input
        type="search"
        value={query}
        placeholder="Search employee…"
        aria-label="Search employee"
        role="combobox"
        aria-expanded={open && matches.length > 0}
        aria-controls={listId}
        aria-activedescendant={open && matches[active] ? `${listId}-${matches[active].id}` : undefined}
        className="input"
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setActive((a) => Math.min(a + 1, matches.length - 1));
          else if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
          else if (e.key === "Enter" && matches[active]) {
            e.preventDefault();
            go(matches[active].id);
          } else if (e.key === "Escape") setOpen(false);
          else return;
          if (e.key !== "Enter") e.preventDefault();
        }}
      />
      {open && matches.length > 0 && (
        <ul id={listId} role="listbox" className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {matches.map((p, i) => (
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- the keyboard moves through options from the search box
            <li
              key={p.id}
              id={`${listId}-${p.id}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => go(p.id)}
              className={`flex cursor-pointer items-center gap-2 px-3 py-2 text-sm ${i === active ? "bg-brand-light" : "hover:bg-slate-50"}`}
            >
              <Avatar person={p} size={24} />
              {p.lastName}, {p.firstName}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
