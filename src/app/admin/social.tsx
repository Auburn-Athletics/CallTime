"use client";

import { useActionState } from "react";
import { saveInstagram, saveSlack } from "./actions";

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

/** Slack bot token and channel ID, with the steps to get them. */
export function SlackForm({ channel }: { channel: string | null }) {
  const [state, action, pending] = useActionState(saveSlack, null);
  return (
    <form action={action} className="space-y-3">
      {channel && <Connected label={`#${channel}`} remove pending={pending} />}
      <details className="text-sm text-slate-600" open={!channel}>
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
            In the Slack channel, type <code>/invite @Crew Scheduler</code> (your app&apos;s name).
          </li>
          <li>Open the channel&apos;s name, then copy the Channel ID at the bottom of the About tab.</li>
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
            placeholder={channel ? "Saved. Paste to replace" : "xoxb-…"}
            required
          />
        </label>
        <label className="block text-sm">
          <span className="label">Channel ID</span>
          <input name="channel" autoComplete="off" className="input font-mono" placeholder="C0123ABCDEF" required />
        </label>
      </div>
      <button className="btn-primary" disabled={pending}>
        {pending ? "Checking…" : channel ? "Save new details" : "Connect Slack"}
      </button>
      <Message state={state} />
    </form>
  );
}

/** Instagram access token, with the steps to get one. */
export function InstagramForm({ username }: { username: string | null }) {
  const [state, action, pending] = useActionState(saveInstagram, null);
  return (
    <form action={action} className="space-y-3">
      {username !== null && <Connected label={username ? `@${username}` : "Instagram"} remove pending={pending} />}
      <details className="text-sm text-slate-600" open={username === null}>
        <summary className="cursor-pointer font-medium text-slate-700">How to connect Instagram</summary>
        <ol className="mt-2 ml-5 list-decimal space-y-1">
          <li>In the Instagram app, make sure the account is a Professional account (Settings, Account type and tools).</li>
          <li>
            Go to{" "}
            <a href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer" className="text-brand underline">
              developers.facebook.com/apps
            </a>
            , create an app, and add the Instagram product (API setup with Instagram login).
          </li>
          <li>Under Generate access tokens, add the department account and sign in to it, then copy the token.</li>
        </ol>
        <p className="mt-2">The app renews the token by itself every week, so you only do this once.</p>
      </details>
      <label className="block max-w-md text-sm">
        <span className="label">Access token</span>
        <input
          name="token"
          type="password"
          autoComplete="off"
          className="input"
          placeholder={username !== null ? "Saved. Paste to replace" : "IGAA…"}
          required
        />
      </label>
      <button className="btn-primary" disabled={pending}>
        {pending ? "Checking…" : username !== null ? "Save new token" : "Connect Instagram"}
      </button>
      <Message state={state} />
    </form>
  );
}
