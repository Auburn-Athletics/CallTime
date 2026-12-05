"use client";

import Link from "next/link";
import { useState } from "react";
import type { SlackChannelFeed } from "@/lib/slack";
import { formatStamp, localOf } from "@/lib/time";

// In the department's time zone, like every other time in CallTime, not the browser's (Nov 30 list, Jake).
const stamp = (d: Date) => formatStamp(localOf(new Date(d).getTime()));

/** Slack's four-color mark, beside the channel names. */
function SlackLogo({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 54 54" className={className} aria-hidden="true" focusable="false">
      <path
        fill="#36C5F0"
        d="M19.712.133a5.381 5.381 0 0 0-5.376 5.387 5.381 5.381 0 0 0 5.376 5.386h5.376V5.52A5.381 5.381 0 0 0 19.712.133m0 14.365H5.376A5.381 5.381 0 0 0 0 19.884a5.381 5.381 0 0 0 5.376 5.387h14.336a5.381 5.381 0 0 0 5.376-5.387 5.381 5.381 0 0 0-5.376-5.386"
      />
      <path
        fill="#2EB67D"
        d="M53.76 19.884a5.381 5.381 0 0 0-5.376-5.386 5.381 5.381 0 0 0-5.376 5.386v5.387h5.376a5.381 5.381 0 0 0 5.376-5.387m-14.336 0V5.52A5.381 5.381 0 0 0 34.048.133a5.381 5.381 0 0 0-5.376 5.387v14.364a5.381 5.381 0 0 0 5.376 5.387 5.381 5.381 0 0 0 5.376-5.387"
      />
      <path
        fill="#ECB22E"
        d="M34.048 54a5.381 5.381 0 0 0 5.376-5.387 5.381 5.381 0 0 0-5.376-5.386h-5.376v5.386A5.381 5.381 0 0 0 34.048 54m0-14.365h14.336a5.381 5.381 0 0 0 5.376-5.386 5.381 5.381 0 0 0-5.376-5.387H34.048a5.381 5.381 0 0 0-5.376 5.387 5.381 5.381 0 0 0 5.376 5.386"
      />
      <path
        fill="#E01E5A"
        d="M0 34.249a5.381 5.381 0 0 0 5.376 5.386 5.381 5.381 0 0 0 5.376-5.386v-5.387H5.376A5.381 5.381 0 0 0 0 34.25m14.336-.001v14.364A5.381 5.381 0 0 0 19.712 54a5.381 5.381 0 0 0 5.376-5.387V34.25a5.381 5.381 0 0 0-5.376-5.387 5.381 5.381 0 0 0-5.376 5.387"
      />
    </svg>
  );
}

/** The newest messages in the department's Slack channels, one tab per channel. */
export function SlackPanel({ feeds, admin }: { feeds: SlackChannelFeed[] | null; admin: boolean }) {
  const [pick, setPick] = useState(0);
  // Not connected: nothing for crew, one slim line for administrators, not a whole empty card (review, Jake 2026-11-26).
  if (!feeds)
    return admin ? (
      <p className="card flex items-center gap-2 px-4 py-2.5 text-sm text-slate-500">
        <SlackLogo className="h-4 w-4 shrink-0" />
        <span>
          Slack isn&apos;t connected.{" "}
          <Link href="/admin?section=integration" className="font-medium text-brand hover:underline">
            Connect it in Admin settings
          </Link>
        </span>
      </p>
    ) : null;
  const feed = feeds[Math.min(pick, feeds.length - 1)];
  return (
    <div className="card overflow-hidden">
      <div className="flex items-start gap-3 border-b border-slate-100 px-4 py-2">
        <SlackLogo className="mt-1.5 h-5 w-5 shrink-0" />
        {feeds.length > 1 ? (
          <div className="flex min-w-0 flex-wrap rounded-lg border border-orange-200 bg-white p-0.5" role="tablist" aria-label="Slack channels">
            {feeds.map((f, i) => (
              <button
                key={f.id}
                role="tab"
                aria-selected={f === feed}
                onClick={() => setPick(i)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium break-all ${f === feed ? "bg-accent text-white" : "text-slate-600 hover:bg-slate-100"}`}
              >
                #{f.name}
              </button>
            ))}
          </div>
        ) : (
          <span className="min-w-0 truncate py-1 text-sm font-semibold">#{feed.name}</span>
        )}
        <a
          href={`https://slack.com/app_redirect?channel=${feed.id}`}
          target="_blank"
          rel="noreferrer"
          className="ml-auto shrink-0 py-1 text-sm font-medium text-brand hover:underline"
          aria-label={`Open #${feed.name} in Slack`}
        >
          Open ›
        </a>
      </div>
      {"error" in feed ? (
        <p className="px-4 py-6 text-center text-sm text-slate-500">{feed.error}</p>
      ) : feed.messages.length ? (
        <ul className="max-h-[28rem] divide-y divide-slate-100 overflow-y-auto">
          {feed.messages.map((m) => (
            <li key={m.ts} className="flex gap-3 px-4 py-3">
              {m.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element -- a small avatar Slack hosts; next/image would need every Slack image host allowed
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
