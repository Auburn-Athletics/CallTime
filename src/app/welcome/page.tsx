import { redirect } from "next/navigation";
import { finishNotificationSetup } from "@/app/notification-actions";
import { NotificationSettings } from "@/components/notification-settings";
import { notifyPrefs } from "@/lib/notify";
import { vapidKeys } from "@/lib/push";
import { currentPerson } from "@/lib/session";

export const metadata = { title: "Notifications" };

/** Asked once, right after someone's first sign-in: how they want to be notified. */
export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const me = await currentPerson();
  if (!me) redirect("/sign-in");
  const { next } = await searchParams;
  const [prefs, { publicKey }] = await Promise.all([notifyPrefs(me.id), vapidKeys()]);
  return (
    <div className="mx-auto mt-4 max-w-lg">
      <h1 className="text-2xl font-semibold tracking-tight">Welcome, {me.firstName}</h1>
      <p className="mt-1 mb-6 text-sm text-slate-500">
        How should we let you know about your schedule? Everything is on to start. Tap one to choose what it tells you about. You can change this any
        time from your profile.
      </p>
      <NotificationSettings prefs={prefs} phone={me.phone} email={me.email} vapidKey={publicKey} />
      <form action={finishNotificationSetup} className="mt-6">
        <input type="hidden" name="next" value={next ?? "/"} />
        <button className="btn-primary w-full py-3 text-base">Continue</button>
      </form>
    </div>
  );
}
