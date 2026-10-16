"use client";

import { useActionState, useState } from "react";
import type { Place } from "@/lib/geo";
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
  const locate = () => {
    setLocError(undefined);
    setFinding(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setHere({ lat: pos.coords.latitude, lng: pos.coords.longitude });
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
        <label className="block text-sm">
          <span className="label">Address</span>
          <input
            name="address"
            maxLength={200}
            className="input"
            placeholder={here ? "Using your location" : "Street, city, state"}
            disabled={!!here}
          />
        </label>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary whitespace-nowrap" onClick={here ? () => setHere(null) : locate} disabled={finding}>
            {finding ? "Finding…" : here ? "Type Address" : "Use My Location"}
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
