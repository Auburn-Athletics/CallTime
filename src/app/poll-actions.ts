"use server";

import { and, eq, gt, lte } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { pollChoices, polls, pollVotes } from "@/db/schema";
import { audit } from "@/lib/audit";
import { personByScheduleToken } from "@/lib/data";
import { requireRole } from "@/lib/permissions";
import { sendPollResults } from "@/lib/polls";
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
});

/** Dashboard › New Poll (administrators). */
export async function createPoll(input: unknown): Promise<Result> {
  const me = await requireRole("admin");
  const parsed = newPoll.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const p = parsed.data;
  const opensAt = fromInputValue(p.opensAt);
  const closesAt = fromInputValue(p.closesAt);
  const now = nowLocal();
  if (closesAt <= opensAt) return { error: "The poll has to close after it opens." };
  if (closesAt <= now) return { error: "Pick a closing time that hasn't passed yet." };
  const db = await getDb();
  await db.transaction(async (tx) => {
    const [poll] = await tx
      .insert(polls)
      .values({ question: p.question, anonymous: p.anonymous, opensAt: opensAt < now ? now : opensAt, closesAt, createdById: me.id, createdAt: now })
      .returning();
    await tx.insert(pollChoices).values(p.choices.map((label, i) => ({ pollId: poll.id, label, sortOrder: i })));
  });
  await audit("poll.created", `Started a poll: "${p.question}" (${p.choices.join(", ")}).`);
  revalidatePath("/", "layout");
  return { ok: "Poll started." };
}

/** Voting, or changing a vote, while the poll is open. Signed in, or from a My schedule link. */
export async function votePoll(input: { pollId: number; choiceId: number; token?: string }): Promise<Result> {
  const person = input.token ? await personByScheduleToken(input.token) : await currentPerson();
  if (!person?.active || !person.approved) return { error: "Sign in again, then vote." };
  const now = nowLocal();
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

/** Ends a poll now and emails the results to the administrators. */
export async function closePollNow(pollId: number): Promise<Result> {
  await requireRole("admin");
  const now = nowLocal();
  const db = await getDb();
  const [poll] = await db
    .update(polls)
    .set({ closesAt: now })
    .where(and(eq(polls.id, pollId), gt(polls.closesAt, now)))
    .returning();
  if (!poll) return { error: "That poll has already closed." };
  if (poll.opensAt > now) await db.update(polls).set({ opensAt: now }).where(eq(polls.id, pollId));
  await sendPollResults(now);
  await audit("poll.closed", `Closed the poll "${poll.question}" early.`);
  revalidatePath("/", "layout");
  return { ok: "Poll closed. The results were emailed to the administrators." };
}

export async function deletePoll(pollId: number): Promise<Result> {
  await requireRole("admin");
  const db = await getDb();
  const [poll] = await db.delete(polls).where(eq(polls.id, pollId)).returning();
  if (poll) await audit("poll.deleted", `Deleted the poll "${poll.question}".`);
  revalidatePath("/", "layout");
  return { ok: "Poll deleted." };
}
