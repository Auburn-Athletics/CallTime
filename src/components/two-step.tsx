"use client";

import { useActionState, useState, useTransition } from "react";
import {
  beginTwoStepSetup,
  confirmTwoStepSetup,
  finishSecondStep,
  makeNewBackupCodes,
  turnOffTwoStep,
  type BackupCodesResult,
  type TwoStepSetup,
} from "@/app/actions";

// 2-Step Sign-In (Jake, 2026-11-20): src/lib/two-step.ts.

const APPS = "Google Authenticator, Microsoft Authenticator, 1Password, or the iPhone's Passwords app";

function Alert({ error, ok }: { error?: string; ok?: string }) {
  if (error)
    return (
      <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
        {error}
      </p>
    );
  if (ok)
    return (
      <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
        {ok}
      </p>
    );
  return null;
}

/** The box for an app code (6 digits) or a backup code (10 letters and digits). */
function CodeInput({ label = "Code from your authenticator app", focus = false }: { label?: string; focus?: boolean }) {
  return (
    <label className="block text-sm">
      <span className="label">{label}</span>
      <input
        name="code"
        required
        autoComplete="one-time-code"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={12}
        placeholder="123456"
        className="input text-center text-2xl tracking-[0.3em] tabular-nums"
        // eslint-disable-next-line jsx-a11y/no-autofocus -- it appears right after the person signs in or presses a button, so focus moves to it
        autoFocus={focus}
      />
    </label>
  );
}

/** Sign in, step 2: the code from the authenticator app, or a backup code. */
export function SecondStepForm({ next }: { next: string }) {
  const [state, finish, pending] = useActionState(finishSecondStep, null);
  return (
    <div className="space-y-3">
      <form action={finish} className="space-y-4">
        <input type="hidden" name="next" value={next} />
        <div>
          <p className="font-medium">2-Step Sign-In</p>
          <p className="text-sm text-slate-600">Open your authenticator app and type the 6-digit code it shows for CallTime.</p>
        </div>
        <CodeInput focus />
        <Alert error={state?.error} />
        <button className="btn-primary w-full" disabled={pending}>
          {pending ? "Checking…" : "Sign In"}
        </button>
      </form>
      <details className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
        <summary className="cursor-pointer font-medium text-brand">Lost your phone?</summary>
        <p className="mt-2">
          Type one of the backup codes you saved when you turned on 2-step sign-in (like ABCDE-23456) in the box above. Each one works once. No backup
          codes? Ask an administrator to turn off your 2-step sign-in.
        </p>
      </details>
      <p className="text-center text-sm">
        <a href={`/sign-in?next=${encodeURIComponent(next)}`} className="font-medium text-brand hover:underline">
          Start Over
        </a>
      </p>
    </div>
  );
}

/** Backup codes, shown once, with Copy and Download. */
function BackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = `CallTime backup codes (each works once)\n\n${codes.join("\n")}\n`;
  return (
    <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
      <p className="font-medium text-amber-900">Save your backup codes</p>
      <p className="text-amber-900">
        If you lose your phone, each of these signs you in once instead of the app&rsquo;s code. Keep them somewhere safe, like your password manager.
        You won&rsquo;t see them again.
      </p>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-1 font-mono text-base tracking-wider text-slate-900">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-secondary"
          onClick={() =>
            navigator.clipboard?.writeText(text).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
        >
          {copied ? "Copied" : "Copy Codes"}
        </button>
        <a className="btn-secondary" download="calltime-backup-codes.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`}>
          Download
        </a>
        <button type="button" className="btn-primary" onClick={onDone}>
          I Saved Them
        </button>
      </div>
    </div>
  );
}

/** Profile › Sign-In: turn 2-step sign-in on or off, and make new backup codes. */
export function TwoStepSettings({ on, backupLeft }: { on: boolean; backupLeft: number }) {
  const [isOn, setIsOn] = useState(on);
  const [left, setLeft] = useState(backupLeft);
  const [setup, setSetup] = useState<TwoStepSetup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [open, setOpen] = useState<"backup" | "off" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [starting, start] = useTransition();

  const [confirmed, confirm, confirming] = useActionState(async (prev: BackupCodesResult | null, form: FormData) => {
    const r = await confirmTwoStepSetup(prev, form);
    if (r.backupCodes) {
      setIsOn(true);
      setSetup(null);
      setCodes(r.backupCodes);
      setLeft(r.backupCodes.length);
    }
    return r;
  }, null);
  const [renewed, renew, renewing] = useActionState(async (prev: BackupCodesResult | null, form: FormData) => {
    const r = await makeNewBackupCodes(prev, form);
    if (r.backupCodes) {
      setOpen(null);
      setCodes(r.backupCodes);
      setLeft(r.backupCodes.length);
    }
    return r;
  }, null);
  const [offState, turnOff, turningOff] = useActionState(async (prev: { error?: string; ok?: string } | null, form: FormData) => {
    const r = await turnOffTwoStep(prev, form);
    if (r.ok) {
      setIsOn(false);
      setOpen(null);
      setMessage(r.ok);
    }
    return r;
  }, null);

  return (
    <div className="space-y-3 border-t border-slate-100 pt-4" id="two-step">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-medium">2-Step Sign-In</p>
          <p className="text-slate-500">
            {isOn
              ? `On. Signing in with your password or an emailed code also asks for the code from your authenticator app. Backup codes left: ${left}.`
              : "Off. Turn it on so signing in also asks for a code from an app on your phone. Someone who learns your password still can't get in."}
          </p>
        </div>
        {!isOn && !setup && (
          <button
            type="button"
            className="btn-secondary shrink-0"
            disabled={starting}
            onClick={() =>
              start(async () => {
                setMessage(null);
                setSetup(await beginTwoStepSetup());
              })
            }
          >
            {starting ? "Starting…" : "Turn On"}
          </button>
        )}
      </div>
      {message && !isOn && <Alert ok={message} />}

      {setup?.error && <Alert error={setup.error} />}
      {setup?.qrSvg && (
        <div className="space-y-3 rounded-lg border border-slate-200 p-4">
          <p>
            <strong>1.</strong> Get an authenticator app if you don&rsquo;t have one ({APPS}).
          </p>
          <p>
            <strong>2.</strong> In the app, add an account and scan this QR code. On this phone? Press Open in Authenticator App instead.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <div
              className="size-44 shrink-0 rounded-lg p-1"
              // Real white behind the code in dark mode too, so cameras can read it.
              style={{ background: "#ffffff" }}
              role="img"
              aria-label="QR code to add CallTime to your authenticator app"
              dangerouslySetInnerHTML={{ __html: setup.qrSvg }}
            />
            <div className="min-w-0 space-y-2">
              <a href={setup.uri} className="btn-secondary inline-block">
                Open in Authenticator App
              </a>
              <p className="text-xs text-slate-500">Or type this setup key into the app:</p>
              <code className="block rounded bg-slate-100 px-2 py-1 font-mono text-sm break-all select-all">{setup.secret}</code>
            </div>
          </div>
          <form action={confirm} className="space-y-3">
            <p>
              <strong>3.</strong> Type the 6-digit code the app now shows for CallTime.
            </p>
            <CodeInput label="Code" />
            <Alert error={confirmed?.error} />
            <div className="flex gap-2">
              <button className="btn-primary" disabled={confirming}>
                {confirming ? "Checking…" : "Turn On 2-Step Sign-In"}
              </button>
              <button type="button" className="btn-secondary" onClick={() => setSetup(null)}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {codes && (
        <>
          <Alert ok={confirmed?.ok && !renewed ? confirmed.ok : renewed?.ok} />
          <BackupCodes codes={codes} onDone={() => setCodes(null)} />
        </>
      )}

      {isOn && !codes && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={() => setOpen(open === "backup" ? null : "backup")}>
            New Backup Codes
          </button>
          <button type="button" className="btn-secondary text-red-700" onClick={() => setOpen(open === "off" ? null : "off")}>
            Turn Off
          </button>
        </div>
      )}
      {isOn && open && !codes && (
        <form action={open === "backup" ? renew : turnOff} className="space-y-3 rounded-lg border border-slate-200 p-3">
          <p className="text-slate-600">
            {open === "backup"
              ? "To make new backup codes, type the code from your authenticator app. Your old backup codes stop working."
              : "To turn off 2-step sign-in, type the code from your authenticator app or a backup code."}
          </p>
          <CodeInput focus />
          <Alert error={open === "backup" ? renewed?.error : offState?.error} />
          <button className={open === "backup" ? "btn-primary" : "btn-danger"} disabled={renewing || turningOff}>
            {open === "backup" ? (renewing ? "Making…" : "Make New Backup Codes") : turningOff ? "Turning Off…" : "Turn Off 2-Step Sign-In"}
          </button>
        </form>
      )}
    </div>
  );
}
