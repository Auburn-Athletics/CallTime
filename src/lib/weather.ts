import "server-only";

// Game day weather on the Dashboard (Jake, 2026-10-14), from the National
// Weather Service: free, no key, and allowed for commercial use. It covers the
// US only, about 7 days ahead (hourly for about 6½).
//
// The place is picked in Admin settings › Integration (Jake, 2026-10-21); until
// then it's Auburn, Alabama, or WEATHER_LAT and WEATHER_LON when they're set.

import { weatherPlace } from "@/lib/settings";

const BASE = process.env.WEATHER_API_BASE ?? "https://api.weather.gov";
// The Weather Service asks every app to name itself.
const HEADERS = { "User-Agent": "CrewScheduler (crewscheduler-one.vercel.app)", Accept: "application/geo+json" };

/** One period from the Weather Service: an hour, or a day or night. Times are the place's local time with an offset. */
export type Period = {
  startTime: string;
  endTime: string;
  isDaytime: boolean;
  temperature: number;
  shortForecast: string;
  probabilityOfPrecipitation?: { value: number | null } | null;
  windSpeed?: string;
};

export type DayWeather = { day: string; high: number | null; low: number | null; rain: number | null; forecast: string; icon: string };
export type HourWeather = { temp: number; rain: number | null; forecast: string; icon: string; wind: string };
export type Forecast = { days: DayWeather[]; hours: Period[] };

async function get<T>(url: string, revalidate: number): Promise<T> {
  const res = await fetch(url, { headers: HEADERS, next: { revalidate }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Weather Service ${res.status}`);
  return res.json();
}

// After a failed lookup the Dashboard stops asking for a few minutes, so each page load doesn't wait on a dead service and log a stack trace.
const RETRY_AFTER_FAILURE_MS = 5 * 60_000;
let retryAt = 0;

/** The forecast for the department's place, or null when the Weather Service can't be reached. Kept 30 minutes. */
export async function loadForecast(): Promise<Forecast | null> {
  if (Date.now() < retryAt) return null;
  try {
    // The Weather Service takes at most four decimal places.
    const { lat, lng } = await weatherPlace();
    const point = await get<{ properties: { forecast: string; forecastHourly: string } }>(
      `${BASE}/points/${lat.toFixed(4)},${lng.toFixed(4)}`,
      86_400,
    );
    const [daily, hourly] = await Promise.all([
      get<{ properties: { periods: Period[] } }>(point.properties.forecast, 1800),
      get<{ properties: { periods: Period[] } }>(point.properties.forecastHourly, 1800),
    ]);
    return { days: byDay(daily.properties.periods), hours: hourly.properties.periods };
  } catch (e) {
    retryAt = Date.now() + RETRY_AFTER_FAILURE_MS;
    const why = e instanceof Error ? ((e.cause as { code?: string } | undefined)?.code ?? e.message) : String(e);
    console.error(`Weather: forecast unavailable (${why}); trying again in 5 minutes.`);
    return null;
  }
}

/** "2026-10-14T15:00:00-05:00" → "2026-10-14 15:00:00", the app's local time. */
const local = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 19)}`;
const rainOf = (p: Period) => p.probabilityOfPrecipitation?.value ?? null;

/** The day and night periods folded into one entry a day: the day's high, the night's low. */
export function byDay(periods: Period[]): DayWeather[] {
  const days = new Map<string, DayWeather>();
  for (const p of periods) {
    const day = p.startTime.slice(0, 10);
    const d = days.get(day) ?? { day, high: null, low: null, rain: null, forecast: p.shortForecast, icon: iconFor(p.shortForecast, p.isDaytime) };
    if (p.isDaytime) {
      d.high = p.temperature;
      d.forecast = p.shortForecast;
      d.icon = iconFor(p.shortForecast, true);
    } else d.low = p.temperature;
    const rain = rainOf(p);
    if (rain != null) d.rain = Math.max(d.rain ?? 0, rain);
    days.set(day, d);
  }
  return [...days.values()];
}

/** The hourly forecast for a local time like an event's call time, or null when it's past or not forecast yet. */
export function weatherAt(hours: Period[], at: string): HourWeather | null {
  const p = hours.find((h) => local(h.startTime) <= at && at < local(h.endTime));
  if (!p) return null;
  return { temp: p.temperature, rain: rainOf(p), forecast: p.shortForecast, icon: iconFor(p.shortForecast, p.isDaytime), wind: p.windSpeed ?? "" };
}

/** A picture for the Weather Service's short forecast, like "Chance Showers And Thunderstorms". */
export function iconFor(forecast: string, daytime = true): string {
  const f = forecast.toLowerCase();
  if (f.includes("thunder")) return "⛈️";
  if (f.includes("snow") || f.includes("sleet") || f.includes("ice")) return "🌨️";
  if (f.includes("rain") || f.includes("shower") || f.includes("drizzle")) return "🌧️";
  if (f.includes("fog") || f.includes("haze") || f.includes("smoke")) return "🌫️";
  if (f.includes("partly") || f.includes("mostly cloudy")) return daytime ? "⛅" : "☁️";
  if (f.includes("mostly sunny") || f.includes("mostly clear")) return daytime ? "🌤️" : "🌙";
  if (f.includes("cloud") || f.includes("overcast")) return "☁️";
  if (f.includes("wind") || f.includes("breez")) return "💨";
  return daytime ? "☀️" : "🌙";
}
