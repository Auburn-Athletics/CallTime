import Link from "next/link";
import { redirect } from "next/navigation";
import { updateMyProfile } from "@/app/actions";
import { ProfileFields } from "@/components/person-form";
import { Avatar, PERSON_TYPE_LABEL } from "@/components/ui";
import { NotificationSettings } from "@/components/notification-settings";
import { notifyPrefs } from "@/lib/notify";
import { vapidKeys } from "@/lib/push";
import { currentPerson } from "@/lib/session";

export const metadata = { title: "My profile" };

/** The signed-in person's own page: what they gave at sign-up, and their photo. */
export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const me = await currentPerson();
  if (!me) redirect("/sign-in?next=/profile");
  const { saved } = await searchParams;
  const [prefs, { publicKey }] = await Promise.all([notifyPrefs(me.id), vapidKeys()]);

  return (
    <>
      <header className="mb-6 overflow-hidden rounded-2xl bg-brand text-white shadow-sm">
        <div className="flex flex-wrap items-center gap-4 p-5">
          <div className="rounded-full ring-4 ring-white/20">
            <Avatar person={me} size={72} />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-semibold tracking-tight">
              {me.lastName}, {me.firstName}
            </h1>
            <p className="mt-1 text-sm text-white/80">{PERSON_TYPE_LABEL[me.type]}</p>
          </div>
          <Link href={`/my/${me.scheduleToken}`} className="rounded-lg bg-white/15 px-3 py-2 text-sm font-medium hover:bg-white/25">
            My schedule
          </Link>
        </div>
      </header>

      {saved && (
        <p className="mb-4 max-w-3xl rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
          Your profile is saved.
        </p>
      )}
      <form action={updateMyProfile} className="card max-w-3xl space-y-6 p-5">
        <h2 className="font-semibold">My information</h2>
        <ProfileFields person={me} photoUrl={me.photoVersion ? `/people/${me.id}/photo?v=${encodeURIComponent(me.photoVersion)}` : null} />
        <button className="btn-primary">Save</button>
      </form>

      <section id="notifications" className="card mt-6 max-w-3xl scroll-mt-4 p-5">
        <h2 className="font-semibold">Notifications</h2>
        <p className="mb-4 text-sm text-slate-500">How we let you know about your schedule. Tap one to choose what it tells you about.</p>
        <NotificationSettings prefs={prefs} phone={me.phone} email={me.email} vapidKey={publicKey} />
      </section>
    </>
  );
}
