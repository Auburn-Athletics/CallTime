// Distances and addresses for Auto Clock-Out (Jake, 2026-10-16): the office and
// venue addresses an administrator adds, and how far from them someone can be
// before they're clocked out.

export type Place = { id: string; name: string; address: string; lat: number; lng: number };

/** Miles between two points on the earth. */
export function milesBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The closest place to a point, and how far it is. */
export function nearestPlace(places: Place[], at: { lat: number; lng: number }) {
  let best: { place: Place; miles: number } | null = null;
  for (const place of places) {
    const miles = milesBetween(place, at);
    if (!best || miles < best.miles) best = { place, miles };
  }
  return best;
}

/** "32.6024, -85.4891" typed or pasted as an address. */
export function parseCoords(text: string): { lat: number; lng: number } | null {
  const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(text);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

const CENSUS = process.env.CENSUS_GEOCODER_BASE ?? "https://geocoding.geo.census.gov";
const NOMINATIM = process.env.NOMINATIM_BASE ?? "https://nominatim.openstreetmap.org";
const HEADERS = { "User-Agent": "CallTime (crewscheduler-one.vercel.app)", Accept: "application/json" };

/**
 * Where an address is: the US Census geocoder first (free, US street
 * addresses), then OpenStreetMap (free, anywhere, and knows names like
 * "Jordan-Hare Stadium"). Null when neither finds it.
 */
export async function geocode(address: string): Promise<{ lat: number; lng: number } | null> {
  try {
    const url = `${CENSUS}/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=${encodeURIComponent(address)}`;
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(8000) });
    if (res.ok) {
      const json = (await res.json()) as { result?: { addressMatches?: { coordinates: { x: number; y: number } }[] } };
      const c = json.result?.addressMatches?.[0]?.coordinates;
      if (c) return { lat: c.y, lng: c.x };
    }
  } catch {}
  try {
    const url = `${NOMINATIM}/search?format=json&limit=1&q=${encodeURIComponent(address)}`;
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(8000) });
    if (res.ok) {
      const [hit] = (await res.json()) as { lat: string; lon: string }[];
      if (hit) return { lat: Number(hit.lat), lng: Number(hit.lon) };
    }
  } catch {}
  return null;
}

const PHOTON = process.env.PHOTON_BASE ?? "https://photon.komoot.io";

export type AddressSuggestion = { label: string; lat: number; lng: number };

type PhotonFeature = {
  geometry: { coordinates: [number, number] };
  properties: { name?: string; housenumber?: string; street?: string; city?: string; state?: string; postcode?: string; country?: string };
};

/**
 * Addresses and places that match what an administrator is typing (Jake,
 * 2026-10-16), from Photon: free, no key, OpenStreetMap data, and knows names
 * like "Jordan-Hare Stadium". `near` puts nearby matches first.
 */
export async function suggestAddresses(
  q: string,
  near?: { lat: number; lng: number } | null,
  { cities = false }: { cities?: boolean } = {},
): Promise<AddressSuggestion[]> {
  if (q.trim().length < 3) return [];
  const params = new URLSearchParams({ q: q.trim(), limit: "6", lang: "en" });
  if (near) {
    params.set("lat", String(near.lat));
    params.set("lon", String(near.lng));
  }
  // Cities and towns only, for the weather's place. If nothing matches as a city, any place will do.
  if (cities) {
    params.append("layer", "city");
    const found = await photon(params);
    if (found.length) return found;
    params.delete("layer");
  }
  return photon(params);
}

async function photon(params: URLSearchParams): Promise<AddressSuggestion[]> {
  try {
    const res = await fetch(`${PHOTON}/api/?${params}`, { headers: HEADERS, signal: AbortSignal.timeout(5000) });
    if (!res.ok) return [];
    const { features = [] } = (await res.json()) as { features?: PhotonFeature[] };
    const seen = new Set<string>();
    return features.flatMap((f) => {
      const p = f.properties;
      const street = [p.housenumber, p.street].filter(Boolean).join(" ");
      const label = [
        p.name !== p.street ? p.name : null,
        street,
        p.city !== p.name ? p.city : null,
        [p.state, p.postcode].filter(Boolean).join(" "),
        p.country !== "United States" ? p.country : null,
      ]
        .filter(Boolean)
        .join(", ");
      if (!label || seen.has(label)) return [];
      seen.add(label);
      return [{ label, lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] }];
    });
  } catch {
    return [];
  }
}
