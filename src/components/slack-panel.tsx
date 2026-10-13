"use client";

import Link from "next/link";
import { useState } from "react";
import { Empty } from "@/components/ui";
import type { SlackChannelFeed } from "@/lib/slack";

const stamp = (d: Date) => new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** The newest messages in the department's Slack channels, one tab per channel. */
export function SlackPanel({ feeds, admin }: { feeds: SlackChannelFeed[] | null; admin: boolean }) {
  const [pick, setPick] = useState(0);
  if (!feeds)
    return (
      <Empty>
        Slack isn&apos;t connected yet.
        {admin && (
          <>
            {" "}
            <Link href="/admin#slack" className="font-medium text-brand hover:underline">
              Connect it in Admin settings
            </Link>
          </>
        )}
      </Empty>
    );
  const feed = feeds[Math.min(pick, feeds.length - 1)];
  return (
    <div className="card overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-2">
        {feeds.length > 1 ? (
          <div className="-mx-1 flex min-w-0 flex-wrap gap-1" role="tablist" aria-label="Slack channels">
            {feeds.map((f, i) => (
              <button
                key={f.id}
                role="tab"
                aria-selected={f === feed}
                onClick={() => setPick(i)}
                className={`rounded-md px-2 py-1 text-sm font-semibold break-all ${f === feed ? "bg-brand-light text-brand" : "text-slate-500 hover:bg-slate-50"}`}
              >
                #{f.name}
              </button>
            ))}
          </div>
        ) : (
          <span className="truncate py-1 text-sm font-semibold">#{feed.name}</span>
        )}
        <a
          href={`https://slack.com/app_redirect?channel=${feed.id}`}
          target="_blank"
          rel="noreferrer"
          className="shrink-0 py-1 text-sm font-medium text-brand hover:underline"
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
