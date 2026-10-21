"use client";

import { useActionState, useEffect, useState } from "react";
import type { AddressSuggestion } from "@/lib/geo";
import { saveWeatherPlace } from "./actions";

/**
 * Admin settings › Integration › Weather: search for the city Game Day Weather
 * is for (Jake, 2026-10-21). Suggestions come in as the name is typed.
 */
export function WeatherPlaceForm({ current, isDefault }: { current: string; isDefault: boolean }) {
  const [state, action, saving] = useActionState(saveWeatherPlace, null);
  const [typed, setTyped] = useState("");
  const [picked, setPicked] = useState<AddressSuggestion | null>(null);
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [active, setActive] = useState(-1);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    if (picked || typed.trim().length < 3) {
      setSuggestions([]);
      return;
    }
    const ask = new AbortController();
    const timer = setTimeout(() => {
      setSearching(true);
      fetch(`/api/address-suggest?kind=city&q=${encodeURIComponent(typed)}`, { signal: ask.signal })
        .then((r) => (r.ok ? r.json() : []))
        .then((list: AddressSuggestion[]) => {
          setSuggestions(list);
          setActive(-1);
        })
        .catch(() => {})
        .finally(() => setSearching(false));
    }, 300);
    return () => {
      clearTimeout(timer);
      ask.abort();
    };
  }, [typed, picked]);
  const pick = (s: AddressSuggestion) => {
    setTyped(s.label);
    setPicked(s);
    setSuggestions([]);
  };
  return (
    <div className="space-y-3">
      <p className="text-sm">
        Weather is for <span className="font-semibold">{current}</span>
        {isDefault && <span className="text-slate-500"> (the starting place)</span>}.
      </p>
      <form
        key={state?.ok ?? "city"}
        action={(form) => {
          action(form);
          setTyped("");
          setPicked(null);
        }}
        className="flex flex-wrap items-end gap-2"
      >
        {picked && (
          <>
            <input type="hidden" name="name" value={picked.label} />
            <input type="hidden" name="lat" value={picked.lat} />
            <input type="hidden" name="lng" value={picked.lng} />
          </>
        )}
        <div className="relative min-w-0 flex-1 text-sm sm:max-w-md">
          <label htmlFor="weather-city" className="label">
            City
          </label>
          <input
            id="weather-city"
            maxLength={120}
            className="input w-full"
            autoComplete="off"
            role="combobox"
            aria-expanded={suggestions.length > 0}
            aria-controls="weather-city-list"
            aria-autocomplete="list"
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
              setPicked(null);
            }}
            onKeyDown={(e) => {
              if (!suggestions.length) return;
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setActive((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + suggestions.length) % suggestions.length);
              } else if (e.key === "Enter" && active >= 0) {
                e.preventDefault();
                pick(suggestions[active]);
              } else if (e.key === "Escape") setSuggestions([]);
            }}
            onBlur={() => setTimeout(() => setSuggestions([]), 150)}
            placeholder="Start typing a city, like Starkville"
          />
          {suggestions.length > 0 && (
            <ul
              id="weather-city-list"
              role="listbox"
              className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg"
            >
              {suggestions.map((s, i) => (
                <li
                  key={s.label}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pick(s);
                  }}
                  className={`cursor-pointer px-3 py-2 ${i === active ? "bg-slate-100" : "hover:bg-slate-50"}`}
                >
                  {s.label}
                </li>
              ))}
            </ul>
          )}
        </div>
        <button className="btn-primary whitespace-nowrap" disabled={saving || !picked}>
          {saving ? "Saving…" : "Save City"}
        </button>
        {!isDefault && (
          <button name="reset" value="1" className="btn-secondary whitespace-nowrap" disabled={saving}>
            Use the Starting Place
          </button>
        )}
      </form>
      {searching && !suggestions.length && <p className="text-xs text-slate-500">Searching…</p>}
      {state?.error && (
        <p className="text-sm text-red-700" role="alert">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p className="text-sm text-emerald-700" role="status">
          {state.ok}
        </p>
      )}
      <p className="text-xs text-slate-500">The National Weather Service covers the United States only.</p>
    </div>
  );
}
