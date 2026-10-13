"use client";

import { useActionState } from "react";
import { saveSlack } from "./actions";

function Message({ state }: { state: { error?: string; ok?: string } | null }) {
  if (state?.error)
    return (
      <p className="text-sm text-red-700" role="alert">
        {state.error}
      </p>
    );
  if (state?.ok)
    return (
      <p className="text-sm text-emerald-700" role="status">
        {state.ok}
      </p>
    );
  return null;
}

function Connected({ label, remove, pending }: { label: string; remove: boolean; pending: boolean }) {
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm">
      <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-800">Connected to {label}</span>
      {remove && (
        <button name="remove" value="1" className="text-sm font-medium text-red-700 hover:underline" disabled={pending} formNoValidate>
          Disconnect
        </button>
      )}
    </p>
  );
}

/** Slack bot token and channel IDs, with the steps to get them. */
export function SlackForm({ hasToken, channels }: { hasToken: boolean; channels: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(saveSlack, null);
  const connected = hasToken && channels.length > 0;
  return (
    <form action={action} className="space-y-3">
      {connected && <Connected label={channels.map((c) => `#${c.name}`).join(", ")} remove pending={pending} />}
      <details className="text-sm text-slate-600" open={!connected}>
        <summary className="cursor-pointer font-medium text-slate-700">How to connect Slack</summary>
        <ol className="mt-2 ml-5 list-decimal space-y-1">
          <li>
            Go to{" "}
            <a href="https://api.slack.com/apps" target="_blank" rel="noreferrer" className="text-brand underline">
              api.slack.com/apps
            </a>
            , choose Create New App, then From scratch. Name it (for example Crew Scheduler) and pick your workspace.
          </li>
          <li>
            Open OAuth &amp; Permissions. Under Bot Token Scopes add <code>channels:history</code>, <code>channels:read</code>,{" "}
            <code>groups:history</code>, <code>groups:read</code> and <code>users:read</code>.
          </li>
          <li>Choose Install to Workspace (a workspace admin may need to approve it), then copy the Bot User OAuth Token.</li>
          <li>
            In each channel you want to show, type <code>/invite @Crew Scheduler</code> (your app&apos;s name).
          </li>
          <li>Open each channel&apos;s name and copy the Channel ID at the bottom of the About tab.</li>
        </ol>
      </details>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="label">Bot User OAuth Token</span>
          <input
            name="token"
            type="password"
            autoComplete="off"
            className="input"
            placeholder={hasToken ? "Saved. Paste only to replace" : "xoxb-…"}
            required={!hasToken}
          />
        </label>
        <label className="block text-sm">
          <span className="label">Channel IDs, one per line</span>
          <textarea
            name="channels"
            rows={3}
            autoComplete="off"
            className="input font-mono"
            placeholder={"C0123ABCDEF\nC0456GHIJKL"}
            defaultValue={channels.map((c) => c.id).join("\n")}
            required
          />
        </label>
      </div>
      <p className="text-xs text-slate-500">To stop showing a channel, delete its line and save.</p>
      <button className="btn-primary" disabled={pending}>
        {pending ? "Checking…" : connected ? "Save" : "Connect Slack"}
      </button>
      <Message state={state} />
    </form>
  );
}
