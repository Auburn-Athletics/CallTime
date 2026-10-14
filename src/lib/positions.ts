/**
 * How many of a position a show type starts with when it's picked (Jake,
 * 2026-10-13): games use four utilities and five cameras; everything else one.
 */
export function defaultCount(positionName: string): number {
  if (/utility/i.test(positionName)) return 4;
  if (/camera/i.test(positionName)) return 5;
  return 1;
}

/**
 * Positions only some games use, like Observe (Jake, 2026-10-14): a new game
 * starts with them unchecked, and imported games leave them off.
 */
export function addedOnSelectGames(positionName: string): boolean {
  return /observ/i.test(positionName);
}
