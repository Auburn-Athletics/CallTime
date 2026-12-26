"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { removePushSubscription, saveChannelPrefs, savePushSubscription, sendTestNotification } from "@/app/notification-actions";
import type { NotifyEvent } from "@/db/schema";
import { CHANNELS, eventsFor, type NotifyPrefs } from "@/lib/notify-options";

type NotifyChannel = keyof NotifyPrefs;

type DeviceState = "checking" | "unsupported" | "blocked" | "off" | "on";

/** The browser's push subscription for this device, and turning it on or off. */
export function usePushDevice(vapidKey: string) {
  const [state, setState] = useState<DeviceState>("checking");
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setState("unsupported");
    if (Notification.permission === "denied") return setState("blocked");
    navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => reg.pushManager.getSubscription())
      .then(async (sub) => {
        if (!sub) return setState("off");
        // Made with other keys, it can't get CallTime's pushes: drop it so turning push on makes a new one.
        if (!sameKey(sub, vapidKey)) {
          await sub.unsubscribe();
          return setState("off");
        }
        // Save it again in case the server lost it (removed after a failed push, or saved under someone else).
        await savePushSubscription(sub.toJSON());
        setState("on");
      })
      .catch(() => setState("unsupported"));
  }, [vapidKey]);

  const enable = async () => {
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return (setState(permission === "denied" ? "blocked" : "off"), false);
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const old = await reg.pushManager.getSubscription();
      if (old && !sameKey(old, vapidKey)) await old.unsubscribe();
      const sub =
        old && sameKey(old, vapidKey)
          ? old
          : await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidKey) });
      await savePushSubscription(sub.toJSON());
      setState("on");
      return true;
    } catch {
      setState("unsupported");
      return false;
    }
  };
  const disable = async () => {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await removePushSubscription(sub.endpoint);
      await sub.unsubscribe();
    }
    setState("off");
  };
  return { state, enable, disable };
}

/** Whether a subscription was made with this VAPID public key (true when the browser doesn't say). */
function sameKey(sub: PushSubscription, vapidKey: string) {
  const key = sub.options?.applicationServerKey;
  if (!key) return true;
  const want = urlBase64ToUint8Array(vapidKey);
  const have = new Uint8Array(key);
  return have.length === want.length && have.every((b, i) => b === want[i]);
}

function urlBase64ToUint8Array(base64: string) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

const DEVICE_NOTE: Record<DeviceState, string> = {
  checking: "",
  unsupported: "This browser can't get push notifications. On iPhone, add the app to your Home Screen first, then open it from there.",
  blocked: "Notifications are blocked for this site. Allow them in your browser or phone settings.",
  off: "Not turned on for this device yet.",
  on: "On for this device.",
};

/**
 * Email and push notification switches. Turning one on (or
 * tapping it) opens a box to pick what to be notified about.
 */
export function NotificationSettings({
  prefs: allPrefs,
  email,
  vapidKey,
  admin = false,
}: {
  prefs: NotifyPrefs;
  email: string | null;
  vapidKey: string;
  /** Administrators also choose alerts about requests waiting on them. */
  admin?: boolean;
}) {
  const EVENTS = eventsFor(admin);
  const shown = new Set(EVENTS.map((e) => e.id));
  const prefs = { email: allPrefs.email.filter((e) => shown.has(e)), push: allPrefs.push.filter((e) => shown.has(e)) };
  const [editing, setEditing] = useState<{ channel: NotifyChannel; events: NotifyEvent[]; round: number } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const push = usePushDevice(vapidKey);
  const [, quickSave, saving] = useActionState(saveChannelPrefs, null);
  const [test, sendTest, testing] = useActionState(sendTestNotification, null);

  const open = (channel: NotifyChannel, events: NotifyEvent[]) => {
    setEditing({ channel, events, round: Date.now() });
    setTimeout(() => dialog.current?.showModal());
  };
  const turnOff = (channel: NotifyChannel) => {
    const form = new FormData();
    form.set("channel", channel);
    startTransition(() => quickSave(form));
    if (channel === "push") push.disable();
  };
  const where: Record<NotifyChannel, string> = {
    email: email ? `To ${email}` : "Add an email to your profile first.",
    push: DEVICE_NOTE[push.state],
  };

  return (
    <div>
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {CHANNELS.map((c) => {
          const on = prefs[c.id].length > 0 && (c.id !== "push" || push.state === "on");
          return (
            <li key={c.id} className="flex items-center gap-3 px-4 py-3">
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={c.label}
                disabled={saving}
                onClick={async () => {
                  if (on) return turnOff(c.id);
                  if (c.id === "push" && push.state !== "on" && !(await push.enable())) return;
                  open(c.id, prefs[c.id].length ? prefs[c.id] : EVENTS.map((e) => e.id));
                }}
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-brand" : "bg-slate-300"}`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? "translate-x-5" : ""}`}
                />
              </button>
              <button type="button" onClick={() => (on ? open(c.id, prefs[c.id]) : undefined)} className="min-w-0 flex-1 text-left" disabled={!on}>
                <span className="block text-sm font-medium">{c.label}</span>
                <span className="block truncate text-xs text-slate-500">{where[c.id]}</span>
              </button>
              {on && (
                <button type="button" onClick={() => open(c.id, prefs[c.id])} className="shrink-0 text-sm font-medium text-brand hover:underline">
                  {prefs[c.id].length} of {EVENTS.length} alerts
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <form action={sendTest} className="mt-3 flex flex-wrap items-center gap-3">
        <button className="btn-secondary text-sm" disabled={testing}>
          {testing ? "Sending…" : "Send Me a Test"}
        </button>
        {test && (
          <p className={`text-sm ${test.error ? "text-red-700" : "text-emerald-800"}`} role={test.error ? "alert" : "status"}>
            {test.error ?? test.ok}
          </p>
        )}
      </form>

      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog */}
      <dialog
        ref={dialog}
        aria-label="Notification alerts"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto w-[min(26rem,calc(100vw-1.5rem))] rounded-xl p-0 shadow-xl backdrop:bg-black/50"
      >
        {editing && (
          <AlertsForm key={editing.round} channel={editing.channel} initial={editing.events} events={EVENTS} close={() => dialog.current?.close()} />
        )}
      </dialog>
    </div>
  );
}

function AlertsForm({
  channel,
  initial,
  events: EVENTS,
  close,
}: {
  channel: NotifyChannel;
  initial: NotifyEvent[];
  events: ReturnType<typeof eventsFor>;
  close: () => void;
}) {
  const [picked, setPicked] = useState(new Set(initial));
  const [state, action, pending] = useActionState(async (prev: { error?: string; ok?: string } | null, form: FormData) => {
    const r = await saveChannelPrefs(prev, form);
    if (r?.ok) close();
    return r;
  }, null);
  const label = CHANNELS.find((c) => c.id === channel)!.label;
  return (
    <form action={action} className="p-4 sm:p-6">
      <input type="hidden" name="channel" value={channel} />
      <h2 className="text-lg font-semibold">{label}</h2>
      <p className="mb-4 text-sm text-slate-500">Notify me when:</p>
      {/* Administrators' own alerts (Jake, 2026-10-21): on to start with, and each one can be turned off. */}
      {[EVENTS.filter((e) => !e.adminOnly), EVENTS.filter((e) => e.adminOnly)].map(
        (group, i) =>
          group.length > 0 && (
            <div key={i} className={i ? "mt-4 border-t border-slate-100 pt-3" : ""}>
              {i > 0 && <p className="px-2 pb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">Administrator Alerts</p>}
              <div className="space-y-1">
                {group.map((e) => (
                  <label key={e.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-slate-50">
                    <input
                      type="checkbox"
                      name="events"
                      value={e.id}
                      checked={picked.has(e.id)}
                      onChange={() => {
                        const next = new Set(picked);
                        if (next.has(e.id)) next.delete(e.id);
                        else next.add(e.id);
                        setPicked(next);
                      }}
                      className="h-4 w-4 accent-brand"
                    />
                    {e.label}
                  </label>
                ))}
              </div>
            </div>
          ),
      )}
      {state?.error && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          {state.error}
        </p>
      )}
      <div className="mt-6 flex gap-2">
        <button className="btn-primary flex-1" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" className="btn-secondary" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}
