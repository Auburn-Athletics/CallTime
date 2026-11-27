const pad = (n: number) => String(n).padStart(2, "0");

/** "3 days", "2 hr 38 min", "45:07" for the seconds left before clock-in opens. */
export function opensInText(seconds: number) {
  if (seconds >= 2 * 86400) return `${Math.floor(seconds / 86400)} days`;
  if (seconds >= 3600) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return m ? `${h} hr ${m} min` : `${h} hr`;
  }
  return `${Math.floor(seconds / 60)}:${pad(seconds % 60)}`;
}
