import "server-only";
import { and, asc, eq, gt, inArray, isNull, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { currentDepartmentId, myDepartmentIds } from "@/lib/department";
import { people, personPositions, pollChoices, polls, pollVotes, positions } from "@/db/schema";
import { notify, notifyAdmins } from "@/lib/notify";
import { addDays, formatDay, formatTime, nowLocal } from "@/lib/time";

/** How long a closed poll's results stay on administrators' Dashboard. */
const CLOSED_DAYS = 14;

export type PollChoice = { id: number; label: string; votes: number; voters: string[] };
export type Poll = {
  id: number;
  question: string;
  anonymous: boolean;
  opensAt: string;
  closesAt: string;
  state: "upcoming" | "open" | "closed";
  /** Who it asks: "Everyone", or the positions' names. */
  audience: string;
  /** This person can vote in it (it's open and asks them). */
  canVote: boolean;
  /** This person runs it: every administrator, and the scheduler who started it. They see the counts, Close Now and Delete. */
  manage: boolean;
  myChoiceId: number | null;
  /** Counts and voters: the people who run it only (voters left empty for anonymous polls). */
  choices: PollChoice[];
  totalVotes: number;
};

/** Whether a poll asks this person: everyone, or the people qualified for one of its positions. */
export const asks = (positionIds: number[] | null, mine: Set<number>) => !positionIds?.length || positionIds.some((id) => mine.has(id));

/** The positions a person is qualified for. */
async function positionsOf(personId: number) {
  const db = await getDb();
  const rows = await db.select({ id: personPositions.positionId }).from(personPositions).where(eq(personPositions.personId, personId));
  return new Set(rows.map((r) => r.id));
}

/**
 * The polls on someone's Dashboard: the open ones that ask them, to vote in,
 * and the ones they run (every poll for administrators, their own for a
 * scheduler; Jake, 2026-10-21) still to open or recently closed, with the
 * counts. Everyone else sees only their own vote.
 */
export async function pollsFor(personId: number, role: "admin" | "scheduler" | "employee", now = nowLocal()): Promise<Poll[]> {
  const db = await getDb();
  // Polls in any of their departments to vote in; the ones they run are this department's.
  const [here, depts] = await Promise.all([currentDepartmentId(), myDepartmentIds(personId)]);
  const [all, mine, names] = await Promise.all([
    db
      .select()
      .from(polls)
      .where(and(gt(polls.closesAt, `${addDays(now.slice(0, 10), -CLOSED_DAYS)} 00:00:00`), inArray(polls.departmentId, depts.length ? depts : [0])))
      .orderBy(asc(polls.closesAt), asc(polls.id)),
    positionsOf(personId),
    db.select({ id: positions.id, name: positions.name }).from(positions),
  ]);
  const manages = (p: (typeof all)[number]) =>
    (here == null || p.departmentId === here) && (role === "admin" || (role === "scheduler" && p.createdById === personId));
  const isOpen = (p: (typeof all)[number]) => p.opensAt <= now && p.closesAt > now;
  const rows = all.filter((p) => manages(p) || (isOpen(p) && asks(p.positionIds, mine)));
  if (!rows.length) return [];
  const positionName = new Map(names.map((n) => [n.id, n.name]));
  const ids = rows.map((p) => p.id);
  const [choices, votes] = await Promise.all([
    db.select().from(pollChoices).where(inArray(pollChoices.pollId, ids)).orderBy(asc(pollChoices.sortOrder), asc(pollChoices.id)),
    db
      .select({
        pollId: pollVotes.pollId,
        personId: pollVotes.personId,
        choiceId: pollVotes.choiceId,
        firstName: people.firstName,
        lastName: people.lastName,
      })
      .from(pollVotes)
      .innerJoin(people, eq(people.id, pollVotes.personId))
      .where(inArray(pollVotes.pollId, ids)),
  ]);
  const order = { open: 0, upcoming: 1, closed: 2 };
  return rows
    .map((p) => {
      const mineVotes = votes.filter((v) => v.pollId === p.id);
      const manage = manages(p);
      return {
        id: p.id,
        question: p.question,
        anonymous: p.anonymous,
        opensAt: p.opensAt,
        closesAt: p.closesAt,
        state: (p.opensAt > now ? "upcoming" : p.closesAt > now ? "open" : "closed") as Poll["state"],
        audience: p.positionIds?.length
          ? p.positionIds
              .map((id) => positionName.get(id))
              .filter(Boolean)
              .join(", ") || "Positions since removed"
          : "Everyone",
        canVote: isOpen(p) && asks(p.positionIds, mine),
        manage,
        myChoiceId: mineVotes.find((v) => v.personId === personId)?.choiceId ?? null,
        choices: choices
          .filter((c) => c.pollId === p.id)
          .map((c) => {
            const picked = mineVotes.filter((v) => v.choiceId === c.id);
            return {
              id: c.id,
              label: c.label,
              votes: manage ? picked.length : 0,
              voters: manage && !p.anonymous ? picked.map((v) => `${v.firstName} ${v.lastName}`).sort() : [],
            };
          }),
        totalVotes: manage ? mineVotes.length : 0,
      };
    })
    .sort((a, b) => order[a.state] - order[b.state] || (a.state === "closed" ? b.closesAt.localeCompare(a.closesAt) : 0));
}

/** May this person vote in this poll right now? */
export async function canVoteIn(pollId: number, personId: number, now = nowLocal()) {
  const db = await getDb();
  const [poll] = await db
    .select()
    .from(polls)
    .where(and(eq(polls.id, pollId), lte(polls.opensAt, now), gt(polls.closesAt, now)));
  return !!poll && asks(poll.positionIds, await positionsOf(personId));
}

/** The results as an email: each choice's votes and share, with names unless the poll is anonymous. */
export async function pollResultsText(pollId: number) {
  const db = await getDb();
  const [poll] = await db.select().from(polls).where(eq(polls.id, pollId));
  if (!poll) return null;
  const [choices, votes, staff] = await Promise.all([
    db.select().from(pollChoices).where(eq(pollChoices.pollId, pollId)).orderBy(asc(pollChoices.sortOrder), asc(pollChoices.id)),
    db
      .select({ choiceId: pollVotes.choiceId, personId: pollVotes.personId, firstName: people.firstName, lastName: people.lastName })
      .from(pollVotes)
      .innerJoin(people, eq(people.id, pollVotes.personId))
      .where(eq(pollVotes.pollId, pollId)),
    db
      .select({ id: people.id, firstName: people.firstName, lastName: people.lastName })
      .from(people)
      .where(and(eq(people.active, true), eq(people.approved, true), isNull(people.removedAt))),
    poll.positionIds?.length
      ? db
          .select({ personId: personPositions.personId })
          .from(personPositions)
          .where(inArray(personPositions.positionId, poll.positionIds))
          .then((r) => new Set(r.map((x) => x.personId)))
      : null,
  ]).then(([c, v, everyone, asked]) => [c, v, asked ? everyone.filter((p) => asked.has(p.id)) : everyone] as const);
  const pct = (n: number) => (votes.length ? Math.round((n / votes.length) * 100) : 0);
  const ranked = choices
    .map((c) => ({ ...c, picked: votes.filter((v) => v.choiceId === c.id) }))
    .sort((a, b) => b.picked.length - a.picked.length || a.sortOrder - b.sortOrder);
  const voted = new Set(votes.map((v) => v.personId));
  const missing = staff.filter((p) => !voted.has(p.id));
  const name = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`;
  const lines = [
    `"${poll.question}"`,
    `Open ${formatDay(poll.opensAt)} ${formatTime(poll.opensAt)} – ${poll.opensAt.slice(0, 10) === poll.closesAt.slice(0, 10) ? "" : `${formatDay(poll.closesAt)} `}${formatTime(poll.closesAt)}`,
    `${votes.length} ${votes.length === 1 ? "person" : "people"} voted.`,
    "",
    ...ranked.map(
      (c) =>
        `${c.label}: ${c.picked.length} ${c.picked.length === 1 ? "vote" : "votes"} (${pct(c.picked.length)}%)` +
        (poll.anonymous || !c.picked.length ? "" : ` – ${c.picked.map(name).sort().join(", ")}`),
    ),
    ...(poll.anonymous ? ["", "This poll was anonymous, so only the counts are shown."] : []),
    ...(!poll.anonymous && missing.length ? ["", `Didn't vote (${missing.length}): ${missing.map(name).sort().join(", ")}`] : []),
  ];
  return { poll, text: lines.join("\n") };
}

/**
 * Emails each closed poll's results to the administrators (and the scheduler who started it), once (Jake,
 * 2026-10-21: never after every vote). Runs with the shift reminders and when
 * a poll is closed early; claiming the row first means two servers can't both send.
 */
export async function sendPollResults(now = nowLocal()) {
  const db = await getDb();
  const due = await db
    .update(polls)
    .set({ resultsSentAt: now })
    .where(and(isNull(polls.resultsSentAt), lte(polls.closesAt, now)))
    .returning({ id: polls.id });
  for (const { id } of due) {
    const results = await pollResultsText(id);
    if (!results) continue;
    const message = { subject: `Poll results: ${results.poll.question}`, text: results.text };
    await notifyAdmins("poll_results", message);
    // A scheduler who started the poll gets the results too (Jake, 2026-10-21).
    const creator = results.poll.createdById;
    if (creator) {
      const [who] = await db.select({ role: people.role, active: people.active }).from(people).where(eq(people.id, creator));
      if (who?.active && who.role !== "admin") await notify(creator, "poll_results", message);
    }
  }
  return due.length;
}
