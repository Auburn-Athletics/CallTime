import "server-only";
import { graduationTerm, worksAt } from "@/lib/people";
import { listPeople, listPositions, listShowTypesWithPositions, type PersonWithPositions } from "@/lib/data";

export type StaffSearch = { q?: string; list?: string; show?: string; position?: string; page?: string };
export const STAFF_LISTS = { all: "All staff", pending: "Waiting for approval", inactive: "Inactive", notes: "Employee Notes" } as const;
export type StaffList = keyof typeof STAFF_LISTS;

/**
 * The staff list for a set of filters (from the Staff tab's URL): everyone,
 * people waiting for approval, inactive people, or one show type and a
 * position within it, then narrowed by name. The page and the export share it.
 */
export async function staffList(search: StaffSearch, opts: { hidePending?: boolean; noteIds?: Set<number> } = {}) {
  const q = search.q?.trim() ?? "";
  let list: StaffList = search.list && search.list in STAFF_LISTS ? (search.list as StaffList) : "all";
  // Full-Time Staff don't see who is waiting for approval (Dec 1 list, Jake); Employee Notes is for administrators,
  // so it needs the people who have a note handed in.
  if ((list === "pending" && opts.hidePending) || (list === "notes" && !opts.noteIds)) list = "all";
  const [everyone, pendingAll, positions, showTypes] = await Promise.all([
    listPeople({ includeInactive: true }),
    opts.hidePending ? Promise.resolve([]) : listPeople({ pendingOnly: true }),
    listPositions(),
    listShowTypesWithPositions(),
  ]);
  const pending = pendingAll;
  const active = everyone.filter((p) => p.active);
  // Employee Notes: everyone with a note, active or not, so the notes are all in one place (Dec 1 list, Jake).
  const withNotes = opts.noteIds ? everyone.filter((p) => !p.removedAt && opts.noteIds!.has(p.id)) : [];
  // Deleted people stay in reports but leave the Staff lists.
  const inactive = everyone.filter((p) => !p.active && !p.removedAt);

  const show = showTypes.find((t) => t.id === (Number(search.show) || undefined));
  const positionId = show ? Number(search.position) || undefined : undefined;
  // Positions listed under a show type: the ones it uses, or all of them if it has none set.
  const positionsOf = (t: (typeof showTypes)[number]) =>
    t.positions.length ? t.positions.map((p) => ({ id: p.positionId, name: p.positionName })) : positions.map((p) => ({ id: p.id, name: p.name }));
  const inShow = (p: PersonWithPositions, typeId: number, posId?: number) => (posId ? worksAt(p, posId, typeId) : p.showTypeIds.includes(typeId));

  const base = show
    ? active.filter((p) => inShow(p, show.id, positionId))
    : list === "pending"
      ? pending
      : list === "inactive"
        ? inactive
        : list === "notes"
          ? withNotes
          : active;
  const people = q ? base.filter((p) => `${p.firstName} ${p.lastName} ${p.lastName}, ${p.firstName}`.toLowerCase().includes(q.toLowerCase())) : base;
  const positionName = show && positionId ? positionsOf(show).find((p) => p.id === positionId)?.name : undefined;
  const heading = show ? `${show.name}${positionName ? ` · ${positionName}` : ""}` : STAFF_LISTS[list];

  return { q, list, show, positionId, people, heading, active, inactive, pending, withNotes, showTypes, positions, positionsOf, inShow };
}

export const graduationLabel = graduationTerm;
