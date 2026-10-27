"use client";

import { useActionState, useEffect, useState } from "react";
import { finishNotificationSetup, sendTestNotification } from "@/app/notification-actions";
import { NotificationSettings, usePushDevice } from "@/components/notification-settings";
import type { NotifyPrefs } from "@/lib/notify-options";
import { CheckIcon } from "@/components/ui";

type Device = "iphone" | "android" | "computer";
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const STEPS = ["Add to Home Screen", "Turn On Push", "Send a Test", "All Set"];

function detect(): { device: Device; installed: boolean } {
  const ua = navigator.userAgent;
  const iphone = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  return { device: iphone ? "iphone" : /Android/.test(ua) ? "android" : "computer", installed };
}

/**
 * The first-sign-in walkthrough (Jake, 2026-10-20): gets a new employee's
 * notifications working step by step, starting with adding CallTime to their
 * Home Screen (iPhones only allow push from there). On iPhone the Home Screen
 * app is signed in separately, so leaving here to open it keeps the guide
 * unfinished and it picks up there after they sign in.
 */
export function SetupGuide({
  firstName,
  email,
  prefs,
  vapidKey,
  next,
  admin = false,
}: {
  firstName: string;
  email: string | null;
  prefs: NotifyPrefs;
  vapidKey: string;
  admin?: boolean;
  next: string;
}) {
  const [env, setEnv] = useState<{ device: Device; installed: boolean } | null>(null);
  const [step, setStep] = useState(0);
  const [install, setInstall] = useState<InstallPrompt | null>(null);
  const [added, setAdded] = useState(false);
  const push = usePushDevice(vapidKey);
  const [test, sendTest, testing] = useActionState(sendTestNotification, null);

  useEffect(() => {
    const found = detect();
    setEnv(found);
    // Already opened from the Home Screen (or on a computer, where it isn't needed): start at push.
    if (found.installed) setStep(1);
    const keep = (e: Event) => {
      e.preventDefault();
      setInstall(e as InstallPrompt);
    };
    window.addEventListener("beforeinstallprompt", keep);
    return () => window.removeEventListener("beforeinstallprompt", keep);
  }, []);

  if (!env) return <div className="card mx-auto mt-6 h-96 max-w-lg animate-pulse" />;
  const { device, installed } = env;
  // iPhones only get push in the Home Screen app.
  const pushPossible = device !== "iphone" || installed;

  return (
    <div className="card mx-auto mt-4 max-w-lg overflow-hidden shadow-lg">
      <div className="border-b border-slate-100 px-5 pt-5 pb-4">
        <p className="text-sm font-medium text-brand">
          Step {step + 1} of {STEPS.length}
        </p>
        <h1 className="mt-0.5 text-xl font-semibold tracking-tight">
          {step === 0 ? `Welcome, ${firstName}! Let's set up your notifications` : STEPS[step]}
        </h1>
        <ol className="mt-3 flex gap-1.5" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li
              key={s}
              className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-brand" : "bg-slate-200"}`}
              aria-current={i === step ? "step" : undefined}
            >
              <span className="sr-only">
                {s}
                {i < step ? " (done)" : ""}
              </span>
            </li>
          ))}
        </ol>
      </div>

      <div className="space-y-4 p-5 text-sm text-slate-700">
        {step === 0 && (
          <>
            <p>
              CallTime tells you when your schedule is posted, when it changes and before each shift. First, put CallTime on your Home Screen so it
              opens like an app{device === "iphone" ? ". iPhones only send notifications to apps on the Home Screen." : "."}
            </p>
            {device === "iphone" &&
              (added ? (
                <div className="rounded-xl bg-sky-50 p-4 text-sky-900">
                  <p className="font-semibold">Now open CallTime from your Home Screen</p>
                  <p className="mt-1">
                    Close this page, tap the new CallTime icon on your Home Screen, and sign in there. This guide picks up where you left off.
                  </p>
                </div>
              ) : (
                <ol className="space-y-3">
                  <Instruction n={1}>
                    Tap the <strong>Share</strong> button <ShareIcon /> at the bottom of Safari (at the top on iPad).
                  </Instruction>
                  <Instruction n={2}>
                    Scroll down and tap <strong>Add to Home Screen</strong> <PlusIcon />.
                  </Instruction>
                  <Instruction n={3}>
                    Tap <strong>Add</strong> in the top right corner.
                  </Instruction>
                  <Instruction n={4}>Open CallTime from the new icon on your Home Screen and sign in.</Instruction>
                </ol>
              ))}
            {device === "android" && (
              <>
                {install ? (
                  <p>Tap the button below, then tap Install.</p>
                ) : (
                  <ol className="space-y-3">
                    <Instruction n={1}>
                      Tap the <strong>⋮</strong> menu in the top right corner of Chrome.
                    </Instruction>
                    <Instruction n={2}>
                      Tap <strong>Add to Home screen</strong> or <strong>Install app</strong>, then tap <strong>Install</strong>.
                    </Instruction>
                  </ol>
                )}
              </>
            )}
            {device === "computer" && (
              <p className="rounded-xl bg-slate-50 p-4">
                On a computer you can skip this step: notifications work right in your browser. To get them on your phone too, sign in to CallTime
                there and this guide will walk you through it.
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              {device === "iphone" ? (
                <>
                  <SkipToEmail next={next} />
                  {!added && (
                    <button type="button" className="btn-primary" onClick={() => setAdded(true)}>
                      I Added It
                    </button>
                  )}
                </>
              ) : device === "android" && install ? (
                <>
                  <button type="button" className="btn-secondary" onClick={() => setStep(1)}>
                    Not Now
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={async () => {
                      await install.prompt();
                      await install.userChoice;
                      setInstall(null);
                      setStep(1);
                    }}
                  >
                    Add to Home Screen
                  </button>
                </>
              ) : (
                <button type="button" className="btn-primary" onClick={() => setStep(1)}>
                  {device === "computer" ? "Next" : "I Added It"}
                </button>
              )}
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <p>Push notifications pop up on {device === "computer" ? "this computer" : "your phone"} like a text, even when CallTime is closed.</p>
            {push.state === "on" ? (
              <p className="flex items-center gap-2 rounded-xl bg-emerald-50 p-4 font-medium text-emerald-800" role="status">
                <CheckIcon className="h-5 w-5 shrink-0" /> Push notifications are on for this {device === "computer" ? "computer" : "phone"}.
              </p>
            ) : push.state === "blocked" ? (
              <div className="rounded-xl bg-amber-50 p-4 text-amber-900" role="alert">
                <p className="font-semibold">Notifications are blocked</p>
                <p className="mt-1">
                  {device === "iphone"
                    ? "Open your iPhone's Settings, tap Notifications, tap CallTime, and turn on Allow Notifications. Then come back here."
                    : device === "android"
                      ? "Tap the lock or settings icon next to the web address, tap Notifications, and choose Allow. Then come back here."
                      : "Click the icon next to the web address, find Notifications, and choose Allow. Then come back here."}
                </p>
              </div>
            ) : !pushPossible || push.state === "unsupported" ? (
              <div className="rounded-xl bg-amber-50 p-4 text-amber-900" role="alert">
                {device === "iphone"
                  ? "Your iPhone only allows notifications in the Home Screen app. Go back a step to add CallTime to your Home Screen, then open it from there."
                  : "This browser can't get push notifications. Try Chrome, Edge, Firefox or Safari, or use email alerts."}
              </div>
            ) : (
              <p>
                Tap the button, then tap <strong>Allow</strong> when {device === "computer" ? "your browser" : "your phone"} asks.
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button type="button" className="btn-secondary mr-auto" onClick={() => setStep(0)}>
                Back
              </button>
              {push.state === "on" ? (
                <button type="button" className="btn-primary" onClick={() => setStep(2)}>
                  Next
                </button>
              ) : (
                <>
                  <button type="button" className="btn-secondary" onClick={() => setStep(2)}>
                    Skip
                  </button>
                  {pushPossible && push.state !== "unsupported" && push.state !== "blocked" && (
                    <button type="button" className="btn-primary" disabled={push.state === "checking"} onClick={() => push.enable()}>
                      Turn On Push Notifications
                    </button>
                  )}
                </>
              )}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <p>
              Let&apos;s make sure it works. We&apos;ll send a test{push.state === "on" ? " push notification" : ""}
              {email ? `${push.state === "on" ? " and" : ""} email to ${email}` : ""}.
            </p>
            {!email && (
              <p className="rounded-xl bg-amber-50 p-4 text-amber-900">
                There&apos;s no email on your profile, so you won&apos;t get email alerts. You can add one in your profile later.
              </p>
            )}
            <form action={sendTest}>
              <button className="btn-primary btn-lg w-full" disabled={testing}>
                {testing ? "Sending…" : "Send Me a Test"}
              </button>
            </form>
            {test && (
              <div className={`rounded-xl p-4 ${test.error ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-800"}`} role="status">
                <p>{test.error ?? test.ok}</p>
                {push.state === "on" && (
                  <p className="mt-2">
                    Didn&apos;t feel a buzz? Check that your phone isn&apos;t on Do Not Disturb or a Focus, and that notifications for CallTime are
                    allowed in Settings.
                  </p>
                )}
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button type="button" className="btn-secondary mr-auto" onClick={() => setStep(1)}>
                Back
              </button>
              <button type="button" className={test ? "btn-primary" : "btn-secondary"} onClick={() => setStep(3)}>
                {test ? "Next" : "Skip"}
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <p>
              You&apos;re set. Everything is on to start; tap one to choose what it tells you about. You can change this any time in your profile.
            </p>
            <NotificationSettings prefs={prefs} email={email} vapidKey={vapidKey} admin={admin} />
            <form action={finishNotificationSetup}>
              <input type="hidden" name="next" value={next} />
              <button className="btn-primary btn-lg w-full">Done</button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

function SkipToEmail({ next }: { next: string }) {
  return (
    <form action={finishNotificationSetup}>
      <input type="hidden" name="next" value={next} />
      <button className="btn-secondary">Skip, Use Email Only</button>
    </form>
  );
}

function Instruction({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-semibold text-white">{n}</span>
      <span className="pt-0.5">{children}</span>
    </li>
  );
}

/** Safari's Share icon: a box with an arrow out the top. */
function ShareIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="mx-0.5 inline h-5 w-5 align-text-bottom text-sky-600"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden
    >
      <path d="M12 3v12M8 7l4-4 4 4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2" strokeLinecap="round" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="mx-0.5 inline h-5 w-5 align-text-bottom text-slate-600"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden
    >
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="M12 8v8M8 12h8" strokeLinecap="round" />
    </svg>
  );
}
