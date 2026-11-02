// Matchup Preview (Jake, 2026-10-26): which college sport a game is, from its
// Sport field, then its title, then its show type, so the button only shows on
// games a preview can be found for. Safe for the browser.

export type SportDef = {
  key: string;
  label: string;
  /** ESPN's sport/league path. */
  espn: string;
  /** ESPN scoreboard group for all of Division I (its default is only the Top 25 for some sports). */
  groups?: string;
  /** NCAA.com rankings that rate every team, tried in order: RPI, or the NET for basketball. */
  ratings?: { label: "RPI" | "NET"; path: string }[];
  match: RegExp;
};

const NET = (who: "men" | "women"): SportDef["ratings"] => [{ label: "NET", path: `basketball-${who}/d1/ncaa-${who}s-basketball-net-rankings` }];

export const SPORTS: SportDef[] = [
  { key: "football", label: "Football", espn: "football/college-football", groups: "80", match: /\bfootball\b/i },
  {
    key: "wbb",
    label: "Women's Basketball",
    espn: "basketball/womens-college-basketball",
    groups: "50",
    ratings: NET("women"),
    match: /\bwbb\b|\bwomen'?s\s+(basketball|hoops)\b/i,
  },
  {
    key: "mbb",
    label: "Men's Basketball",
    espn: "basketball/mens-college-basketball",
    groups: "50",
    ratings: NET("men"),
    match: /\bmbb\b|\bbasketball\b|\bhoops\b/i,
  },
  {
    key: "baseball",
    label: "Baseball",
    espn: "baseball/college-baseball",
    ratings: [{ label: "RPI", path: "baseball/d1/rpi" }],
    match: /\bbaseball\b/i,
  },
  {
    key: "softball",
    label: "Softball",
    espn: "softball/college-softball",
    ratings: [
      { label: "RPI", path: "softball/d1/rpi" },
      { label: "RPI", path: "softball/d1/ncaa-softball-rpi" },
    ],
    match: /\bsoftball\b/i,
  },
  {
    key: "volleyball",
    label: "Volleyball",
    espn: "volleyball/womens-college-volleyball",
    ratings: [{ label: "RPI", path: "volleyball-women/d1/ncaa-womens-volleyball-rpi" }],
    match: /\bvolleyball\b/i,
  },
  {
    key: "msoc",
    label: "Men's Soccer",
    espn: "soccer/usa.ncaa.m.1",
    ratings: [{ label: "RPI", path: "soccer-men/d1/ncaa-mens-soccer-rpi" }],
    match: /\bmen'?s\s+soccer\b|\bmsoc\b/i,
  },
  {
    key: "wsoc",
    label: "Soccer",
    espn: "soccer/usa.ncaa.w.1",
    ratings: [{ label: "RPI", path: "soccer-women/d1/ncaa-womens-soccer-rpi" }],
    match: /\bsoccer\b|\bwsoc\b/i,
  },
];

const find = (text: string | null | undefined) => (text ? SPORTS.find((s) => s.match.test(text)) : undefined);

/** The game's sport, or undefined for practices, trainings and anything that isn't a matchup. */
export function sportOf(game: { sport?: string | null; title: string; showTypeName?: string | null }): SportDef | undefined {
  if (/\btrain/i.test(game.showTypeName ?? "") || /\b(practice|training|office hours)\b/i.test(game.title)) return undefined;
  return find(game.sport) ?? find(game.title) ?? find(game.showTypeName);
}

/**
 * A game's title without its sport when an icon shows the sport (Jake, 2026-11-02): "Women's Volleyball vs.
 * Northport" becomes "vs. Northport" so the opponent fits on a small shift card. Titles that don't read as
 * "<sport> vs./at <opponent>" stay as they are.
 */
export function withoutSport(title: string, sport: SportDef | undefined) {
  if (!sport) return title;
  const m = sport.match.exec(title);
  if (!m) return title;
  const rest = title.slice(m.index + m[0].length).trim();
  return /^(vs\.?|v\.?|at|@)\s/i.test(rest) ? rest : title;
}
