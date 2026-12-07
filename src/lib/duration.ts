// One way to write a running or counted-down time everywhere (Dec 7 list, Jake: confirm all timer formats match).
// Timers on the Dashboard, the game-day card and the clock button, and worked totals on the Time Clock, all read H:MM
// (Dec 7 list, Jake: match H:MM on the Dashboard and Time Clock), or "3d 4h 05m" past a day.
const pad = (n: number) => String(n).padStart(2, "0");

/** Seconds as H:MM, for a clock counting up or down: 3725 → "1:02". Whole minutes, never rounded up. */
export const clockText = (seconds: number) => {
  const m = Math.floor(Math.max(0, seconds) / 60);
  return `${Math.floor(m / 60)}:${pad(m % 60)}`;
};

/** Seconds left as H:MM, or days, hours and minutes once a day or more out: 100000 → "1d 3h 46m". */
export const countdownText = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  const d = Math.floor(s / 86400);
  if (d === 0) return clockText(s);
  return `${d}d ${Math.floor((s % 86400) / 3600)}h ${pad(Math.floor((s % 3600) / 60))}m`;
};

/** Whole minutes as H:MM, for worked totals: 75 → "1:15". */
export const hoursMinutesText = (minutes: number) => {
  const m = Math.max(0, Math.round(minutes));
  return `${Math.floor(m / 60)}:${pad(m % 60)}`;
};
