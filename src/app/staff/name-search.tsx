"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

/** Search by name on the staff list. The list narrows as you type; no Search button needed. */
export function NameSearch({ q }: { q: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [value, setValue] = useState(q);
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const search = (text: string) => {
    const next = new URLSearchParams(params);
    if (text.trim()) next.set("q", text.trim());
    else next.delete("q");
    // A search looks through everyone in the list, so it starts on the first page.
    next.delete("page");
    const qs = next.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };

  return (
    <form
      role="search"
      className="relative w-full sm:w-64"
      onSubmit={(e) => {
        e.preventDefault();
        clearTimeout(timer.current);
        search(value);
      }}
    >
      <input
        type="search"
        name="q"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          clearTimeout(timer.current);
          const text = e.target.value;
          timer.current = setTimeout(() => search(text), 150);
        }}
        placeholder="Search by name"
        className="input"
        aria-label="Search by name"
        autoComplete="off"
      />
      {pending && (
        <span
          className="pointer-events-none absolute top-1/2 right-9 h-4 w-4 -translate-y-1/2 animate-spin rounded-full border-2 border-slate-300 border-t-brand"
          aria-hidden
        />
      )}
    </form>
  );
}
