import { redirect } from "next/navigation";
import { notifyPrefs } from "@/lib/notify";
import { vapidKeys } from "@/lib/push";
import { currentPerson } from "@/lib/session";
import { SetupGuide } from "./setup-guide";

export const metadata = { title: "Set Up Notifications" };

/**
 * Shown right after someone's first sign-in, until they finish or skip it (and
 * any time from Profile › Notifications › Setup Guide): a step-by-step guide to
 * getting their notifications working.
 */
export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const me = await currentPerson();
  if (!me) redirect("/sign-in");
  const { next } = await searchParams;
  const [prefs, { publicKey }] = await Promise.all([notifyPrefs(me.id), vapidKeys()]);
  const to = next?.startsWith("/") && !next.startsWith("//") ? next : "/";
  return <SetupGuide firstName={me.firstName} email={me.email} prefs={prefs} vapidKey={publicKey} next={to} admin={me.role === "admin"} />;
}
