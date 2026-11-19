"use server";

import { z } from "zod";
import { getDb } from "@/db";
import { feedback } from "@/db/schema";
import { sendEmail } from "@/lib/email";
import { inbox } from "@/lib/inbox";
import { allowHit } from "@/lib/rate-limit";
import { emailSender } from "@/lib/settings";
import { isDemo } from "@/lib/demo-mode";
import { ROLE_LABEL } from "@/lib/permissions";
import { currentPerson } from "@/lib/session";
import { formatDay, formatTime, nowLocal } from "@/lib/time";

// Leave Feedback and Request a Feature, from the photo menu, go to Jake by
// email (Jake, 2026-10-15). FEEDBACK_EMAIL can send them somewhere else.
// FEEDBACK_EMAIL, else ADMIN_EMAIL (src/lib/inbox.ts); with neither set only the department copy goes.

export type FeedbackKind = "feedback" | "feature";
export type FeedbackResult = { ok?: string; error?: string } | null;

const input = z.object({
  kind: z.enum(["feedback", "feature"]),
  name: z.string().trim().min(1).max(120),
  message: z.string().trim().min(1).max(5000),
});

export async function sendFeedback(_prev: FeedbackResult, form: FormData): Promise<FeedbackResult> {
  const me = await currentPerson();
  if (!me) return { error: "Sign in again, then send it." };
  const parsed = input.safeParse({ kind: form.get("kind"), name: form.get("name"), message: form.get("message") });
  if (!parsed.success) return { error: "Fill in your name and your message." };
  // Each one is an email, so at most 10 an hour per person (2026-10-25).
  if (!(await allowHit(`feedback:${me.id}`, 10, 3600))) return { error: "You've sent a lot in the last hour. Try again later." };
  const { kind, name, message } = parsed.data;
  const at = nowLocal();
  const when = `${formatDay(at)}, ${at.slice(0, 4)} at ${formatTime(at)}`;
  const label = kind === "feature" ? "Feature request" : "Feedback";
  const text = [
    `${label} from ${name}`,
    `Sent: ${when}`,
    `Signed in as: ${me.firstName} ${me.lastName} (${me.email ?? "no email on file"}, ${ROLE_LABEL[me.role]})`,
    "",
    kind === "feature" ? "Feature request:" : "Feedback:",
    message,
  ].join("\n");
  // Kept for the Wednesday "What Changed This Week" email. A failed save never stops the email.
  if (!isDemo())
    await getDb()
      .then((db) => db.insert(feedback).values({ kind, name, message, personId: me.id, sentAt: at }))
      .catch((e) => console.error("Saving feedback failed:", e));
  const subject = `CallTime ${label.toLowerCase()} from ${name}`;
  const to = inbox("FEEDBACK_EMAIL");
  const sentMain = to ? await sendEmail(to, subject, text, { replyTo: me.email ?? undefined, evenInDemo: true }) : false;
  // A copy for the department's own administrator, when one is set (Admin settings › Notifications, Jake 2026-10-21).
  const { feedbackCopy } = await emailSender();
  const sentCopy =
    feedbackCopy && feedbackCopy.toLowerCase() !== to?.toLowerCase() ? await sendEmail(feedbackCopy, subject, text, { replyTo: me.email ?? undefined }) : false;
  // With no address set at all it's still saved for the weekly email, so it isn't lost.
  const sent = sentMain || sentCopy || (!to && !feedbackCopy && !isDemo());
  if (!sent && isDemo()) return { ok: "Thanks! This is the demo site, so it wasn't emailed. Tell the person showing you the demo." };
  if (!sent) return { error: "It didn't send. Check your connection and try again in a minute." };
  return { ok: kind === "feature" ? "Thanks! Your feature request was sent." : "Thanks! Your feedback was sent." };
}
