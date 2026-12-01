/**
 * How many of a position a show type starts with when it's picked: the
 * position's Default Crew Size from Staff › Positions (Jake, 2026-10-21), else 1.
 * Auburn's four utilities and five cameras (2026-10-13) were copied into it by migration 0043.
 */
export const defaultCount = (position?: { defaultCount: number | null } | null): number => position?.defaultCount ?? 1;

/**
 * Positions only some games use, like Observe (Jake, 2026-10-14): a new game
 * starts with them unchecked, and imported games leave them off. The Only Some
 * Games checkbox on Staff › Positions decides (Jake, 2026-11-01); without one,
 * "observ" in the name still counts.
 */
export function addedOnSelectGames(p: { name: string; someGames?: boolean | null }): boolean {
  return p.someGames ?? /observ/i.test(p.name);
}

/** Whether a show type is a clock-in shift, like "Office Hours - CLOCK IN" (Dec 1 list, Jake): "clock in" in its name. */
export const isClockInType = (t: { name: string } | null | undefined): boolean => !!t && /clock[\s-]*in/i.test(t.name);

/** Trainings and clock-in shifts: the only show types Full-Time Staff add, edit and delete (Dec 1 list, Jake). */
export const isStaffShiftType = (t: { name: string; isTraining?: boolean | null } | null | undefined): boolean =>
  isTrainingType(t) || isClockInType(t);

/** Whether a show type is a training: its Training checkbox (Jake, 2026-11-01), else "train" in its name. */
export const isTrainingType = (t: { name: string; isTraining?: boolean | null } | null | undefined): boolean =>
  !!t && (t.isTraining ?? /train/i.test(t.name));
