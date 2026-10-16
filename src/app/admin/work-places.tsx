"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { AddressSuggestion, Place } from "@/lib/geo";
import { addWorkPlace, removeWorkPlace } from "./actions";

/**
 * Admin settings › Scheduling › Auto Clock-Out: the office and venues. An
 * address is looked up when it's added; standing at the place, Use My Location
 * takes this phone's spot instead.
 */
export function WorkPlaces({ places }: { places: Place[] }) {
  const [state, action, pending] = useActionState(addWorkPlace, null);
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(null);
  const [finding, setFinding] = useState(false);
  const [locError, setLocError] = useState<string>();
  const [typed, setTyped] = useState("");
  const [picked, setPicked] = useState(false);
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  // Suggestions as the address is typed (Jake, 2026-10-16), a moment after typing stops.
  useEffect(() => {
    if (picked || typed.trim().length < 3) {
      setSuggestions([]);
      return;
    }
    const ask = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/address-suggest?q=${encodeURIComponent(typed)}`, { signal: ask.signal })
        .then((r) => (r.ok ? r.json() : []))
        .then((list: AddressSuggestion[]) => {
          setSuggestions(list);
          setActive(-1);
        })
        .catch(() => {});
    }, 300);
    return () => {
      clearTimeout(timer);
      ask.abort();
    };
  }, [typed, picked]);
  const pick = (s: AddressSuggestion) => {
    setTyped(s.label);
    setPicked(true);
    setHere({ lat: s.lat, lng: s.lng });
    setSuggestions([]);
  };
  const locate = () => {
    setLocError(undefined);
    setFinding(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setHere({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setPicked(false);
        setTyped("");
        setFinding(false);
      },
      () => {
        setLocError("Couldn't get your location. Allow location for this site, or type the address.");
        setFinding(false);
      },
      { enableHighAccuracy: true, timeout: 20_000 },
    );
  };
  return (
    <div className="space-y-3">
      {places.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {places.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="font-medium">{p.name}</p>
                <p className="truncate text-xs text-slate-500">{p.address}</p>
              </div>
              <form action={removeWorkPlace}>
                <input type="hidden" name="id" value={p.id} />
                <button className="text-sm font-medium text-red-700 hover:underline">Remove</button>
              </form>
            </li>
          ))}
        </ul>
      )}
      <form
        key={state?.ok ?? "add"}
        action={(form) => {
          action(form);
          setHere(null);
          setTyped("");
          setPicked(false);
        }}
        className="grid gap-2 sm:grid-cols-[12rem_1fr_auto] sm:items-end"
      >
        {here && (
          <>
            <input type="hidden" name="lat" value={here.lat} />
            <input type="hidden" name="lng" value={here.lng} />
          </>
        )}
        <label className="block text-sm">
          <span className="label">Name</span>
          <input name="name" required maxLength={80} className="input" placeholder="Office" />
        </label>
        <div ref={box} className="relative block text-sm">
          <label htmlFor="place-address" className="label">
            Address
          </label>
          <input
            id="place-address"
            name="address"
            maxLength={200}
            className="input"
            autoComplete="off"
            role="combobox"
            aria-expanded={suggestions.length > 0}
            aria-controls="place-suggestions"
            aria-autocomplete="list"
            value={here && !picked ? "" : typed}
            onChange={(e) => {
              setTyped(e.target.value);
              setPicked(false);
              setHere(null);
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
            placeholder={here && !picked ? "Using your location" : "Start typing an address or place"}
            disabled={!!here && !picked}
          />
          {suggestions.length > 0 && (
            <ul
              id="place-suggestions"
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
        <div className="flex gap-2">
          <button
            type="button"
            className="btn-secondary whitespace-nowrap"
            onClick={here && !picked ? () => setHere(null) : locate}
            disabled={finding}
          >
            {finding ? "Finding…" : here && !picked ? "Type Address" : "Use My Location"}
          </button>
          <button className="btn-primary whitespace-nowrap" disabled={pending}>
            {pending ? "Adding…" : "Add Place"}
          </button>
        </div>
      </form>
      {(state?.error || locError) && (
        <p className="text-sm text-red-700" role="alert">
          {state?.error ?? locError}
        </p>
      )}
      {state?.ok && (
        <p className="text-sm text-emerald-700" role="status">
          {state.ok}
        </p>
      )}
    </div>
  );
}
