"use server";

import { and, eq, gt, inArray, lte } from "drizzle-orm";
import { departmentForNew, inDepartment } from "@/lib/department";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { pollChoices, polls, pollVotes, positions } from "@/db/schema";
import { audit } from "@/lib/audit";
import { personByScheduleToken } from "@/lib/data";
import { isAdmin, requireRole } from "@/lib/permissions";
import { canVoteIn, sendPollResults } from "@/lib/polls";
import { currentPerson } from "@/lib/session";
import { fromInputValue, nowLocal } from "@/lib/time";

type Result = { error?: string; ok?: string };

const MAX_CHOICES = 10;
const when = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
const newPoll = z.object({
  question: z.string().trim().min(1, "Write the question.").max(300),
  choices: z
    .array(z.string().trim().max(120))
    .transform((c) => c.filter(Boolean))
    .refine((c) => c.length >= 2, "Give at least two answer choices.")
    .refine((c) => c.length <= MAX_CHOICES, `Use at most ${MAX_CHOICES} answer choices.`)
    .refine((c) => new Set(c.map((x) => x.toLowerCase())).size === c.length, "Each answer choice needs to be different."),
  opensAt: when,
  closesAt: when,
  anonymous: z.boolean(),
  /** Empty is every employee; otherwise the people qualified for these positions. */
  positionIds: z.array(z.number().int().positive()).max(100).default([]),
});

/** Dashboard › New Poll (administrators and schedulers; Jake, 2026-10-21: schedulers ask about training times). */
export async function createPoll(input: unknown): Promise<Result> {
  const me = await requireRole("scheduler");
  const parsed = newPoll.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const p = parsed.data;
  const opensAt = fromInputValue(p.opensAt);
  const closesAt = fromInputValue(p.closesAt);
  const now = nowLocal();
  if (closesAt <= opensAt) return { error: "The poll has to close after it opens." };
  if (closesAt <= now) return { error: "Pick a closing time that hasn't passed yet." };
  const db = await getDb();
  const picked = p.positionIds.length
    ? await db.select({ id: positions.id, name: positions.name }).from(positions).where(inArray(positions.id, p.positionIds))
    : [];
  if (p.positionIds.length && !picked.length) return { error: "Pick at least one position, or send it to everyone." };
  const departmentId = await departmentForNew();
  await db.transaction(async (tx) => {
    const [poll] = await tx
      .insert(polls)
      .values({
        question: p.question,
        anonymous: p.anonymous,
        positionIds: picked.length ? picked.map((x) => x.id) : null,
        opensAt: opensAt < now ? now : opensAt,
        closesAt,
        createdById: me.id,
        createdAt: now,
        departmentId,
      })
      .returning();
    await tx.insert(pollChoices).values(p.choices.map((label, i) => ({ pollId: poll.id, label, sortOrder: i })));
  });
  const to = picked.length ? ` for ${picked.map((x) => x.name).join(", ")}` : "";
  await audit("poll.created", `Started a poll${to}: "${p.question}" (${p.choices.join(", ")}).`);
  revalidatePath("/", "layout");
  return { ok: "Poll started." };
}

/** Voting, or changing a vote, while the poll is open. Signed in, or from a My schedule link. */
export async function votePoll(input: { pollId: number; choiceId: number; token?: string }): Promise<Result> {
  const person = input.token ? await personByScheduleToken(input.token) : await currentPerson();
  if (!person?.active || !person.approved) return { error: "Sign in again, then vote." };
  const now = nowLocal();
  if (!(await canVoteIn(input.pollId, person.id, now))) return { error: "This poll has closed." };
  const db = await getDb();
  const [choice] = await db
    .select({ id: pollChoices.id })
    .from(pollChoices)
    .innerJoin(polls, eq(polls.id, pollChoices.pollId))
    .where(and(eq(pollChoices.id, input.choiceId), eq(pollChoices.pollId, input.pollId), lte(polls.opensAt, now), gt(polls.closesAt, now)));
  if (!choice) return { error: "This poll has closed." };
  await db
    .insert(pollVotes)
    .values({ pollId: input.pollId, personId: person.id, choiceId: choice.id, votedAt: now })
    .onConflictDoUpdate({ target: [pollVotes.pollId, pollVotes.personId], set: { choiceId: choice.id, votedAt: now } });
  revalidatePath("/", "layout");
  return { ok: "Vote saved." };
}

/** Administrators run every poll; a scheduler runs the ones they started. */
async function runs(pollId: number) {
  const me = await requireRole("scheduler");
  const here = await inDepartment(polls.departmentId);
  return isAdmin(me) ? and(eq(polls.id, pollId), here)! : and(eq(polls.id, pollId), eq(polls.createdById, me.id), here)!;
}

/** Ends a poll now and emails the results to the administrators (and the scheduler who started it). */
export async function closePollNow(pollId: number): Promise<Result> {
  const mine = await runs(pollId);
  const now = nowLocal();
  const db = await getDb();
  const [poll] = await db
    .update(polls)
    .set({ closesAt: now })
    .where(and(mine, gt(polls.closesAt, now)))
    .returning();
  if (!poll) return { error: "That poll has already closed." };
  if (poll.opensAt > now) await db.update(polls).set({ opensAt: now }).where(eq(polls.id, pollId));
  await sendPollResults(now);
  await audit("poll.closed", `Closed the poll "${poll.question}" early.`);
  revalidatePath("/", "layout");
  return { ok: "Poll closed. The results were emailed." };
}

export async function deletePoll(pollId: number): Promise<Result> {
  const mine = await runs(pollId);
  const db = await getDb();
  const [poll] = await db.delete(polls).where(mine).returning();
  if (poll) await audit("poll.deleted", `Deleted the poll "${poll.question}".`);
  revalidatePath("/", "layout");
  return { ok: "Poll deleted." };
}
