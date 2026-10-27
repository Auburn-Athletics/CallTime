/**
 * How many of a position a show type starts with when it's picked: the
 * position's Default Crew Size from Staff › Positions (Jake, 2026-10-21), else 1.
 * Auburn's four utilities and five cameras (2026-10-13) were copied into it by migration 0043.
 */
export const defaultCount = (position?: { defaultCount: number | null } | null): number => position?.defaultCount ?? 1;

/**
 * Positions only some games use, like Observe (Jake, 2026-10-14): a new game
 * starts with them unchecked, and imported games leave them off.
 */
export function addedOnSelectGames(positionName: string): boolean {
  return /observ/i.test(positionName);
}
