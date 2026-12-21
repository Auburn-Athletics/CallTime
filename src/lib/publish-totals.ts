/**
 * One way to count what a Publish will do (Dec 20 list, Jake: the numbers in the Publish flow disagreed).
 * The Publish dialog, the Publish button's badge, Check Schedule and the publish action all count from the same
 * rows, and the dialog adds up what is still checked with this, so a number on one screen is the number on the next.
 *
 * - shifts: every unpublished shift that would go live, including open spots nobody has taken.
 * - people: different people who have a shift in it (they hear Added or Changed).
 * - openSpots / openPeople: open spots people can pick up, and the qualified people told about them.
 * - notified: different people who get any message at all, the people with a shift plus the open-spot people,
 *   counted once each. This is the number the dialog headline and the Who Gets Notified list both show.
 */
export type PublishCountItem = { shiftIds: number[]; personIds: number[]; openSpots: number; openIds: number[] };

export type PublishTotals = { shifts: number; people: number; openSpots: number; openPeople: number; notified: number };

export function publishTotals(items: PublishCountItem[]): PublishTotals {
  const people = new Set<number>();
  const open = new Set<number>();
  let shifts = 0;
  let openSpots = 0;
  for (const i of items) {
    shifts += i.shiftIds.length;
    openSpots += i.openSpots;
    for (const id of i.personIds) people.add(id);
    for (const id of i.openIds) open.add(id);
  }
  return { shifts, people: people.size, openSpots, openPeople: open.size, notified: new Set([...people, ...open]).size };
}
