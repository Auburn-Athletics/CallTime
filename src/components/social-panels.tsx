import Link from "next/link";
import { Empty } from "@/components/ui";
import type { InstagramFeed, SlackFeed } from "@/lib/social";

const TZ = process.env.APP_TIME_ZONE ?? "America/Chicago";
const stamp = (d: Date) => d.toLocaleString("en-US", { timeZone: TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function NotSetUp({ what, admin, anchor }: { what: string; admin: boolean; anchor: string }) {
  return (
    <Empty>
      {admin ? (
        <>
          {what} isn&apos;t connected yet.{" "}
          <Link href={`/admin#${anchor}`} className="font-medium text-brand hover:underline">
            Connect it in Admin settings
          </Link>
        </>
      ) : (
        `${what} isn't connected yet.`
      )}
    </Empty>
  );
}

/** The newest messages in the department Slack channel. */
export function SlackPanel({ feed, admin }: { feed: SlackFeed; admin: boolean }) {
  if (!feed) return <NotSetUp what="Slack" admin={admin} anchor="slack" />;
  if ("error" in feed) return <Empty>{feed.error}</Empty>;
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-2.5">
        <span className="truncate text-sm font-semibold">#{feed.channel}</span>
        <a
          href={`https://slack.com/app_redirect?channel=${feed.channelId}`}
          target="_blank"
          rel="noreferrer"
          className="shrink-0 text-sm font-medium text-brand hover:underline"
        >
          Open in Slack ›
        </a>
      </div>
      {feed.messages.length ? (
        <ul className="max-h-[28rem] divide-y divide-slate-100 overflow-y-auto">
          {feed.messages.map((m) => (
            <li key={m.ts} className="flex gap-3 px-4 py-3">
              {m.avatar ? (
                <img src={m.avatar} alt="" className="h-9 w-9 shrink-0 rounded-md" />
              ) : (
                <span className="h-9 w-9 shrink-0 rounded-md bg-slate-200" aria-hidden />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  <span className="font-semibold">{m.name}</span> <span className="text-xs text-slate-500">{stamp(m.at)}</span>
                </p>
                {m.text && <p className="text-sm break-words whitespace-pre-line text-slate-700">{m.text}</p>}
                {(m.files > 0 || m.replies > 0) && (
                  <p className="mt-0.5 text-xs text-slate-500">
                    {[
                      m.files && `${m.files} ${m.files === 1 ? "attachment" : "attachments"}`,
                      m.replies && `${m.replies} ${m.replies === 1 ? "reply" : "replies"}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-6 text-center text-sm text-slate-500">No messages yet.</p>
      )}
    </div>
  );
}

/** The newest posts from the department Instagram account. */
export function InstagramPanel({ feed, admin }: { feed: InstagramFeed; admin: boolean }) {
  if (!feed) return <NotSetUp what="Instagram" admin={admin} anchor="instagram" />;
  if ("error" in feed) return <Empty>{feed.error}</Empty>;
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-2.5">
        <span className="truncate text-sm font-semibold">@{feed.username}</span>
        <a
          href={`https://www.instagram.com/${feed.username}/`}
          target="_blank"
          rel="noreferrer"
          className="shrink-0 text-sm font-medium text-brand hover:underline"
        >
          Open in Instagram ›
        </a>
      </div>
      {feed.posts.length ? (
        <ul className="grid grid-cols-3 gap-0.5">
          {feed.posts.map((p) => (
            <li key={p.id} className="relative aspect-square bg-slate-100">
              <a href={p.link} target="_blank" rel="noreferrer" title={p.caption.slice(0, 140)}>
                <img src={p.image} alt={p.caption.slice(0, 120) || "Instagram post"} className="h-full w-full object-cover" loading="lazy" />
                {p.video && (
                  <span className="absolute top-1.5 right-1.5 rounded bg-black/60 px-1 text-[10px] font-semibold text-white" aria-hidden>
                    ▶
                  </span>
                )}
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-6 text-center text-sm text-slate-500">No posts yet.</p>
      )}
    </div>
  );
}
