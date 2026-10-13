/**
 * How many of a position a show type starts with when it's picked (Jake,
 * 2026-10-13): games use four utilities and five cameras; everything else one.
 */
export function defaultCount(positionName: string): number {
  if (/utility/i.test(positionName)) return 4;
  if (/camera/i.test(positionName)) return 5;
  return 1;
}
