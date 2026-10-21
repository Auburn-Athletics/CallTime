import "server-only";
import { and, asc, eq, gt, inArray, isNull, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { people, pollChoices, polls, pollVotes } from "@/db/schema";
import { notifyAdmins } from "@/lib/notify";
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
  myChoiceId: number | null;
  /** Counts and voters: administrators only (voters left empty for anonymous polls). */
  choices: PollChoice[];
  totalVotes: number;
};

/**
 * The polls on someone's Dashboard: the open ones to vote in, and for
 * administrators also the ones still to open and the recently closed ones,
 * with the counts. Everyone else sees only their own vote.
 */
export async function pollsFor(personId: number, admin: boolean, now = nowLocal()): Promise<Poll[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(polls)
    .where(admin ? gt(polls.closesAt, `${addDays(now.slice(0, 10), -CLOSED_DAYS)} 00:00:00`) : and(lte(polls.opensAt, now), gt(polls.closesAt, now)))
    .orderBy(asc(polls.closesAt), asc(polls.id));
  if (!rows.length) return [];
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
      const mine = votes.filter((v) => v.pollId === p.id);
      return {
        id: p.id,
        question: p.question,
        anonymous: p.anonymous,
        opensAt: p.opensAt,
        closesAt: p.closesAt,
        state: (p.opensAt > now ? "upcoming" : p.closesAt > now ? "open" : "closed") as Poll["state"],
        myChoiceId: mine.find((v) => v.personId === personId)?.choiceId ?? null,
        choices: choices
          .filter((c) => c.pollId === p.id)
          .map((c) => {
            const picked = mine.filter((v) => v.choiceId === c.id);
            return {
              id: c.id,
              label: c.label,
              votes: admin ? picked.length : 0,
              voters: admin && !p.anonymous ? picked.map((v) => `${v.firstName} ${v.lastName}`).sort() : [],
            };
          }),
        totalVotes: admin ? mine.length : 0,
      };
    })
    .sort((a, b) => order[a.state] - order[b.state] || (a.state === "closed" ? b.closesAt.localeCompare(a.closesAt) : 0));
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
  ]);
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
 * Emails each closed poll's results to the administrators, once (Jake,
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
    await notifyAdmins("poll_results", { subject: `Poll results: ${results.poll.question}`, text: results.text });
  }
  return due.length;
}
