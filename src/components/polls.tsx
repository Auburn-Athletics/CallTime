"use client";

import { useRef, useState, useTransition } from "react";
import { closePollNow, createPoll, deletePoll, votePoll } from "@/app/poll-actions";
import type { Poll } from "@/lib/polls";
import { formatDay, formatTime, toInputValue } from "@/lib/time";
import { SectionTitle, XIcon } from "@/components/ui";

const at = (local: string) => `${formatDay(local)} at ${formatTime(local)}`;

/**
 * Dashboard polls (Jake, 2026-10-21). Everyone votes in the open ones that ask
 * them (and can change their vote until it closes). Administrators and
 * schedulers also start polls, for everyone or chosen positions, see the counts
 * of the ones they run, and get the results by email when a poll closes.
 */
export function Polls({
  polls,
  canStart = false,
  positions = [],
  now,
  token,
}: {
  polls: Poll[];
  canStart?: boolean;
  positions?: { id: number; name: string }[];
  now: string;
  token?: string;
}) {
  const [creating, setCreating] = useState(0);
  if (!canStart && !polls.length) return null;
  const live = polls.filter((p) => p.state !== "closed");
  const finished = polls.filter((p) => p.state === "closed");
  return (
    <section className="mb-6" aria-labelledby="polls-title">
      <div className="mb-3 flex items-center justify-between gap-3">
        <SectionTitle id="polls-title" icon="poll">
          Polls
        </SectionTitle>
        {canStart && (
          <button type="button" className="btn-secondary" onClick={() => setCreating((n) => n + 1)}>
            New Poll
          </button>
        )}
      </div>
      {polls.length ? (
        <>
          {live.length > 0 && (
            <ul className="grid gap-3 md:grid-cols-2">
              {live.map((p) => (
                <li key={p.id}>
                  <PollCard poll={p} token={token} />
                </li>
              ))}
            </ul>
          )}
          {/* Finished polls fold away, so results don't take a screen and a half (walkthrough, 2026-11-13). */}
          {finished.length > 0 && (
            <details className={`group ${live.length ? "mt-3" : ""}`}>
              <summary className="btn-secondary btn-sm min-h-11 cursor-pointer list-none sm:min-h-0">
                <span className="group-open:hidden">Show {finished.length === 1 ? "1 Finished Poll" : `${finished.length} Finished Polls`}</span>
                <span className="hidden group-open:inline">Hide Finished Polls</span>
              </summary>
              <ul className="mt-3 grid gap-3 md:grid-cols-2">
                {finished.map((p) => (
                  <li key={p.id}>
                    <PollCard poll={p} token={token} />
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      ) : (
        <p className="card p-4 text-sm text-slate-500">No polls right now. Start one to ask everyone, or just some positions, a question.</p>
      )}
      {creating > 0 && <NewPollDialog key={creating} now={now} positions={positions} />}
    </section>
  );
}

function PollCard({ poll, token }: { poll: Poll; token?: string }) {
  const admin = poll.manage;
  const [picked, setPicked] = useState(poll.myChoiceId);
  const [message, setMessage] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const [showVoters, setShowVoters] = useState(false);
  const open = poll.state === "open";
  const voting = poll.canVote;
  const run = (fn: () => Promise<{ ok?: string; error?: string }>) =>
    start(async () => {
      setMessage(await fn());
    });

  return (
    <div className="card h-full p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="font-semibold">{poll.question}</p>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
            open
              ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
              : poll.state === "upcoming"
                ? "bg-sky-50 text-sky-800 ring-sky-200"
                : "bg-slate-100 text-slate-600 ring-slate-200"
          }`}
        >
          {open ? "Open" : poll.state === "upcoming" ? "Not open yet" : "Closed"}
        </span>
      </div>
      <p className="mt-0.5 text-xs text-slate-500">
        {open
          ? `Closes ${at(poll.closesAt)}`
          : poll.state === "upcoming"
            ? `Opens ${at(poll.opensAt)} · closes ${at(poll.closesAt)}`
            : `Closed ${at(poll.closesAt)}`}
        {admin && ` · For ${poll.audience === "Everyone" ? "everyone" : poll.audience}`}
        {admin && poll.anonymous && " · Anonymous"}
      </p>

      {voting && (
        <div className="mt-3 space-y-2" role="radiogroup" aria-label={poll.question}>
          {poll.choices.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={picked === c.id}
              disabled={pending}
              onClick={() => {
                setPicked(c.id);
                run(() => votePoll({ pollId: poll.id, choiceId: c.id, token }));
              }}
              className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm transition ${
                picked === c.id ? "border-brand bg-brand-light font-medium" : "border-slate-200 hover:bg-slate-50"
              }`}
            >
              <span
                className={`h-4 w-4 shrink-0 rounded-full border-2 ${picked === c.id ? "border-brand bg-brand ring-2 ring-white ring-inset" : "border-slate-300"}`}
              />
              {c.label}
            </button>
          ))}
          <p className="pt-1 text-xs text-slate-500" role="status">
            {message?.error ?? (picked ? "Your vote is in. You can change it until the poll closes." : "Tap an answer to vote.")}
          </p>
        </div>
      )}

      {admin && poll.state !== "upcoming" && (
        <div className="mt-3 border-t border-slate-100 pt-3">
          <p className="mb-2 text-xs font-medium text-slate-500">
            {poll.totalVotes} {poll.totalVotes === 1 ? "vote" : "votes"}
            {open ? " so far. Only the people running this poll see the counts; the results are emailed to you when it closes." : ""}
          </p>
          <ul className="space-y-2">
            {poll.choices.map((c) => {
              const share = poll.totalVotes ? Math.round((c.votes / poll.totalVotes) * 100) : 0;
              return (
                <li key={c.id} className="text-sm">
                  <div className="flex justify-between gap-2">
                    <span>{c.label}</span>
                    <span className="text-slate-600 time">
                      {c.votes} · {share}%
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-brand" style={{ width: `${share}%` }} />
                  </div>
                  {showVoters && c.voters.length > 0 && <p className="mt-1 text-xs text-slate-500">{c.voters.join(", ")}</p>}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {admin && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {!poll.anonymous && poll.totalVotes > 0 && (
            <button type="button" className="py-1 text-sm font-medium text-brand hover:underline" onClick={() => setShowVoters((v) => !v)}>
              {showVoters ? "Hide Who Voted" : "Show Who Voted"}
            </button>
          )}
          <span className="ml-auto flex gap-2">
            {poll.state !== "closed" && (
              <button
                type="button"
                className="btn-secondary text-sm"
                disabled={pending}
                onClick={() => confirm("Close this poll now and email the results?") && run(() => closePollNow(poll.id))}
              >
                Close Now
              </button>
            )}
            <button
              type="button"
              className="btn-secondary text-sm text-red-700"
              disabled={pending}
              onClick={() => confirm("Delete this poll and its votes?") && run(() => deletePoll(poll.id))}
            >
              Delete
            </button>
          </span>
          {message && !voting && (
            <p className={`w-full text-sm ${message.error ? "text-red-700" : "text-emerald-700"}`} role="status">
              {message.error ?? message.ok}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function NewPollDialog({ now, positions }: { now: string; positions: { id: number; name: string }[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [question, setQuestion] = useState("");
  const [choices, setChoices] = useState(["", ""]);
  const [opensAt, setOpensAt] = useState(toInputValue(now));
  // Three days from now at 5 PM, a reasonable default to change.
  const [closesAt, setClosesAt] = useState(() => {
    const d = new Date(Date.parse(`${now.slice(0, 10)}T00:00:00Z`) + 3 * 86_400_000);
    return `${d.toISOString().slice(0, 10)}T17:00`;
  });
  const [anonymous, setAnonymous] = useState(false);
  const [everyone, setEveryone] = useState(true);
  const [picked, setPicked] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      if (!everyone && !picked.length) return setError("Pick at least one position, or send it to everyone.");
      const r = await createPoll({ question, choices, opensAt, closesAt, anonymous, positionIds: everyone ? [] : picked });
      if (r.error) setError(r.error);
      else dialog.current?.close();
    });

  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog
    <dialog
      ref={(el) => {
        dialog.current = el;
        if (el && !el.open) el.showModal();
      }}
      aria-label="New Poll"
      onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      className="m-auto w-[min(32rem,calc(100vw-1.5rem))] rounded-xl p-0 shadow-xl backdrop:bg-black/50"
    >
      <div className="flex max-h-[92vh] flex-col">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 sm:px-6 py-4">
          <h2 className="text-lg font-semibold">New Poll</h2>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100"
            aria-label="Close"
          >
            <XIcon />
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto p-4 sm:p-6 text-sm">
          <label className="block">
            <span className="label">Question</span>
            <input
              className="input"
              value={question}
              maxLength={300}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Which night works for the crew meeting?"
            />
          </label>
          <fieldset>
            <legend className="label">Answer choices</legend>
            <div className="space-y-2">
              {choices.map((c, i) => (
                <div key={i} className="flex gap-2">
                  <input
                    className="input"
                    value={c}
                    maxLength={120}
                    aria-label={`Choice ${i + 1}`}
                    placeholder={`Choice ${i + 1}`}
                    onChange={(e) => setChoices(choices.map((x, j) => (j === i ? e.target.value : x)))}
                  />
                  {choices.length > 2 && (
                    <button
                      type="button"
                      className="rounded-md px-2 text-slate-500 hover:bg-slate-100"
                      aria-label={`Remove choice ${i + 1}`}
                      onClick={() => setChoices(choices.filter((_, j) => j !== i))}
                    >
                      <XIcon />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {choices.length < 10 && (
              <button type="button" className="mt-2 text-sm font-medium text-brand hover:underline" onClick={() => setChoices([...choices, ""])}>
                + Add a Choice
              </button>
            )}
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="label">Opens</span>
              <input type="datetime-local" className="input" value={opensAt} onChange={(e) => setOpensAt(e.target.value)} />
            </label>
            <label className="block">
              <span className="label">Closes</span>
              <input type="datetime-local" className="input" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} />
            </label>
          </div>
          <fieldset>
            <legend className="label">Who gets it</legend>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2">
                <input type="radio" name="poll-audience" checked={everyone} onChange={() => setEveryone(true)} />
                All Employees
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="poll-audience" checked={!everyone} onChange={() => setEveryone(false)} />
                Chosen Positions
              </label>
            </div>
            {!everyone && (
              <div className="mt-2 grid max-h-48 gap-2 overflow-y-auto rounded-lg border border-slate-200 p-3 sm:grid-cols-2">
                {positions.map((p) => (
                  <label key={p.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={picked.includes(p.id)}
                      onChange={(e) => setPicked(e.target.checked ? [...picked, p.id] : picked.filter((x) => x !== p.id))}
                    />
                    {p.name}
                  </label>
                ))}
              </div>
            )}
            {!everyone && <p className="mt-1 text-xs text-slate-500">Only people qualified for these positions see it and vote.</p>}
          </fieldset>
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-0.5" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} />
            <span>
              <span className="font-medium">Anonymous</span>
              <span className="block text-slate-500">You see only the counts, not who picked what.</span>
            </span>
          </label>
          <p className="rounded-lg bg-slate-50 p-3 text-slate-600">
            {everyone ? "Everyone sees" : "The people in those positions see"} it on their Dashboard while it&apos;s open. When it closes, the results
            are emailed once to the administrators and to you.
          </p>
          {error && (
            <p className="text-red-700" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-100 px-4 sm:px-6 py-3">
          <button type="button" className="btn-secondary" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button type="button" className="btn-primary" disabled={pending} onClick={save}>
            Start Poll
          </button>
        </div>
      </div>
    </dialog>
  );
}
