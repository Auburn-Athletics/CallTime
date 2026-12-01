import Link from "next/link";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { Empty, PageHeader } from "@/components/ui";
import { markNotificationsRead, notificationsFor } from "@/lib/data";
import { viewer } from "@/lib/permissions";
import { formatShortDay, formatTime, nowLocal } from "@/lib/time";

export const metadata = { title: "Notifications" };

/**
 * Notifications (Nov 27 list, Jake): everything CallTime has told someone, in the app, newest first, like
 * "Your leave was approved" or "Shift swap approved". Email and push still go out by their settings on the
 * profile; this is the copy that's always here. Opening the page marks them read.
 */
export default async function NotificationsPage() {
  const me = await viewer();
  if (!me) redirect("/sign-in?next=/notifications");
  const list = await notificationsFor(me.id, 100);
  after(() => markNotificationsRead(me.id, nowLocal()).catch((e) => console.error("Couldn't mark notifications read:", e)));
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Notifications" subtitle="What CallTime has sent you, newest first. Email and push settings are on your Profile." />
      {list.length ? (
        <ul className="card divide-y divide-slate-100">
          {list.map((n) => {
            const [subject, ...rest] = n.message.split("\n");
            return (
              <li key={n.id} className={`flex gap-3 p-4 text-sm ${n.readAt ? "" : "bg-sky-50/60"}`}>
                <span aria-hidden className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-sky-600"}`} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-900">
                    {!n.readAt && <span className="sr-only">New: </span>}
                    {n.path ? (
                      <Link href={n.path} className="hover:underline">
                        {subject} <span aria-hidden="true">›</span>
                      </Link>
                    ) : (
                      subject
                    )}
                  </p>
                  {rest.join("\n").trim() && <p className="mt-0.5 whitespace-pre-line text-slate-700">{rest.join("\n").trim()}</p>}
                  <p className="mt-1 text-xs text-slate-600">
                    {formatShortDay(n.createdAt)} at {formatTime(n.createdAt)}
                    {n.emailedAt && " · also emailed"}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty>Nothing yet. When a request is approved or your schedule changes, it shows up here.</Empty>
      )}
      <p className="mt-4 text-sm">
        <Link href="/profile?tab=notifications" className="font-medium text-brand hover:underline">
          Notification settings ›
        </Link>
      </p>
    </div>
  );
}
