/**
 * What New Game fills in from earlier games (fresh-eyes review, Jake 2026-11-26): the call, on air and end times of
 * the last game of that sport (or show type), its venue and network, and the venues, networks and sports used before.
 */

export type LastGame = { day: string; start: string; onAir: string; end: string; venue: string; outlet: string };

export type NewGameHints = {
  /** By hintKey(showTypeId, sport): the newest game's times, venue and network. */
  last: Record<string, LastGame>;
  /** By sport (lower case), any show type: the venue it was last played at. */
  venueBySport: Record<string, string>;
  venues: string[];
  outlets: string[];
  sports: string[];
  /** Teams played before (Nov 27 list, Jake). */
  opponents: string[];
};

type Row = {
  showTypeId: number | null;
  sport: string | null;
  venue: string | null;
  outlet: string | null;
  opponent?: string | null;
  callTime: string;
  startsAt: string;
  endsAt: string;
};

/** "3|football" for a show type's games of one sport, "3|" for all its games. */
export const hintKey = (showTypeId: number, sport?: string | null) => `${showTypeId}|${(sport ?? "").trim().toLowerCase()}`;

const hhmm = (ts: string) => ts.slice(11, 16);

/** The newest game first per key; rows must come newest first. */
export function hintsFrom(rows: Row[]): NewGameHints {
  const last: Record<string, LastGame> = {};
  const venueBySport: Record<string, string> = {};
  const venues = new Map<string, string>();
  const outlets = new Map<string, string>();
  const sports = new Map<string, string>();
  const opponents = new Map<string, string>();
  for (const r of rows) {
    const opponent = r.opponent?.trim() ?? "";
    if (opponent && !opponents.has(opponent.toLowerCase())) opponents.set(opponent.toLowerCase(), opponent);
    const venue = r.venue?.trim() ?? "";
    const outlet = r.outlet?.trim() ?? "";
    const sport = r.sport?.trim() ?? "";
    if (venue && !venues.has(venue.toLowerCase())) venues.set(venue.toLowerCase(), venue);
    if (outlet && !outlets.has(outlet.toLowerCase())) outlets.set(outlet.toLowerCase(), outlet);
    if (sport && !sports.has(sport.toLowerCase())) sports.set(sport.toLowerCase(), sport);
    if (sport && venue && !(sport.toLowerCase() in venueBySport)) venueBySport[sport.toLowerCase()] = venue;
    if (r.showTypeId == null) continue;
    const game: LastGame = {
      day: r.callTime.slice(0, 10),
      start: hhmm(r.callTime),
      onAir: r.startsAt > r.callTime ? hhmm(r.startsAt) : "",
      end: hhmm(r.endsAt),
      venue,
      outlet,
    };
    for (const key of sport ? [hintKey(r.showTypeId, sport), hintKey(r.showTypeId)] : [hintKey(r.showTypeId)]) if (!(key in last)) last[key] = game;
  }
  const sorted = (m: Map<string, string>) => [...m.values()].sort((a, b) => a.localeCompare(b));
  return { last, venueBySport, venues: sorted(venues), outlets: sorted(outlets), sports: sorted(sports), opponents: sorted(opponents) };
}

/** The last game to copy times from: that sport's for the show type, else the show type's newest. */
export function lastGameFor(hints: NewGameHints | null, showTypeId: number | null | undefined, sport?: string | null): LastGame | null {
  if (!hints || !showTypeId) return null;
  return (sport ? hints.last[hintKey(showTypeId, sport)] : undefined) ?? hints.last[hintKey(showTypeId)] ?? null;
}
