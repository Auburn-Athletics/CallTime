import type { SportDef } from "@/lib/matchup-sports";

// Line icons for each sport (Jake, 2026-11-02), drawn in the current text color on a 24px grid.
const PATHS: Record<string, string> = {
  football:
    "M5.6 18.4C3 15.8 3.5 9.6 6.6 6.6s9.2-3.6 11.8-1c2.6 2.6 2 8.8-1 11.8s-9.2 3.6-11.8 1zM9.5 14.5l5-5M10.5 11l2.5 2.5M12 9.5l2.5 2.5M5 14l5 5M14 5l5 5",
  basketball: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M3 12h18M12 3v18M5.6 5.6c3 3 3 9.8 0 12.8M18.4 5.6c-3 3-3 9.8 0 12.8",
  baseball: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M6 5.5c1.8 1.6 2.8 4 2.8 6.5S7.8 16.9 6 18.5M18 5.5c-1.8 1.6-2.8 4-2.8 6.5s1 4.9 2.8 6.5",
  volleyball: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 12c0-4 2-7 5.5-8M12 12c-3.5 2-7 2.2-9 .5M12 12c3.5 2 5 5 4.7 8",
  soccer:
    "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7.5l4 2.9-1.5 4.7h-5L8 10.4zM12 3v4.5M16 10.4l4.5-1.5M14.5 15.1l2.7 3.8M9.5 15.1l-2.7 3.8M8 10.4 3.5 8.9",
};
const KEY: Record<string, string> = {
  football: "football",
  wbb: "basketball",
  mbb: "basketball",
  baseball: "baseball",
  softball: "baseball",
  volleyball: "volleyball",
  msoc: "soccer",
  wsoc: "soccer",
};

export function SportIcon({ sport, className = "h-4 w-4" }: { sport: SportDef | undefined; className?: string }) {
  const d = sport && PATHS[KEY[sport.key]];
  if (!d) return null;
  return (
    <svg
      viewBox="0 0 24 24"
      className={`shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      // Decorative (Dec 7 list, Jake: screen readers read duplicates): the sport's name is always written beside it.
      aria-hidden="true"
      focusable="false"
    >
      <path d={d} />
    </svg>
  );
}
