"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { browserSupportsWebAuthn, platformAuthenticatorIsAvailable, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import {
  passkeyRegistrationOptions,
  passkeySignInOptions,
  removePasskey,
  saveSignInMethod,
  savePasskey,
  setPassword,
  signInWithPasskey,
} from "@/app/auth-actions";
import { confirmEmailChange, signOutEverywhere } from "@/app/actions";
import { MIN_PASSWORD } from "@/lib/auth-rules";
import { TwoStepSettings } from "@/components/two-step";

/** What this device calls its built-in sign-in: Face ID on iPhone, Touch ID on a Mac, and so on. */
export function useBiometricName() {
  const [name, setName] = useState("Face ID");
  useEffect(() => {
    const ua = navigator.userAgent;
    if (/iPhone|iPad/.test(ua)) setName("Face ID");
    else if (/Macintosh/.test(ua)) setName("Touch ID");
    else if (/Android/.test(ua)) setName("Fingerprint");
    else if (/Windows/.test(ua)) setName("Windows Hello");
    else setName("Passkey");
  }, []);
  return name;
}

/** Whether this browser can make and use passkeys at all (false until checked, and on the server). */
function useWebAuthn(platformOnly = false) {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!browserSupportsWebAuthn()) return;
    if (!platformOnly) return setOk(true);
    platformAuthenticatorIsAvailable().then(setOk, () => setOk(false));
  }, [platformOnly]);
  return ok;
}

/** People closing the Face ID sheet isn't an error worth showing. */
const cancelled = (e: unknown) => e instanceof Error && (e.name === "NotAllowedError" || e.name === "AbortError");

/** The sign-in page's "Sign In with Face ID" button. */
export function FaceIdSignIn({ next }: { next: string }) {
  const supported = useWebAuthn();
  const name = useBiometricName();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!supported) return null;
  const signIn = () =>
    start(async () => {
      setError(null);
      try {
        const optionsJSON = await passkeySignInOptions();
        const response = await startAuthentication({ optionsJSON });
        const r = await signInWithPasskey(response, next);
        if (r.error) setError(r.error);
        else window.location.assign(r.to ?? "/");
      } catch (e) {
        if (!cancelled(e)) setError(`${name} didn't work on this device. Use your password, or email yourself a code.`);
      }
    });
  return (
    <div className="space-y-2">
      <button type="button" className="btn-primary flex w-full items-center justify-center gap-2" onClick={signIn} disabled={pending}>
        <FaceIcon />
        {pending ? "Waiting…" : `Sign In with ${name}`}
      </button>
      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          {error}
        </p>
      )}
      <p className="flex items-center gap-3 pt-2 text-xs text-slate-500 uppercase before:h-px before:flex-1 before:bg-slate-200 after:h-px after:flex-1 after:bg-slate-200">
        or
      </p>
    </div>
  );
}

function FaceIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
      <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9.5v1M15 9.5v1M12 9.5V13h-1M9.5 16a4 4 0 0 0 5 0" />
    </svg>
  );
}

/** A password box with an eye button that shows what's typed (Jake, 2026-10-21). */
export function PasswordInput(props: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [shown, setShown] = useState(false);
  return (
    <span className="relative block">
      <input
        {...props}
        type={shown ? "text" : "password"}
        className={`input pr-11 ${props.className ?? ""}`}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
      />
      <button
        type="button"
        onClick={() => setShown((v) => !v)}
        aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-slate-500 hover:text-slate-800"
      >
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
          {shown && <path d="M4 4l16 16" />}
        </svg>
      </button>
    </span>
  );
}

/** New password (twice), plus the current one when changing it outside a fresh code sign-in. */
export function PasswordForm({
  needCurrent,
  submitLabel,
  onDone,
  min = MIN_PASSWORD,
}: {
  needCurrent: boolean;
  submitLabel: string;
  onDone: (ok: string) => void;
  /** The shortest password allowed (Admin settings › Sign-In). */
  min?: number;
}) {
  const [state, action, pending] = useActionState(async (prev: { error?: string; ok?: string } | null, form: FormData) => {
    const r = await setPassword(prev, form);
    if (r.ok) onDone(r.ok);
    return r;
  }, null);
  return (
    <form action={action} className="space-y-3">
      {/* Lets password managers save it under the right account. */}
      <input type="text" name="username" autoComplete="username" className="hidden" readOnly tabIndex={-1} aria-hidden />
      {needCurrent && (
        <label className="block text-sm">
          <span className="label">Current password</span>
          <PasswordInput name="current" required autoComplete="current-password" />
        </label>
      )}
      <label className="block text-sm">
        <span className="label">New password</span>
        <PasswordInput name="password" required minLength={min} autoComplete="new-password" />
        <span className="mt-1 block text-xs text-slate-500">At least {min} characters.</span>
      </label>
      <label className="block text-sm">
        <span className="label">Type it again</span>
        <PasswordInput name="confirm" required minLength={min} autoComplete="new-password" />
      </label>
      {state?.error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          {state.error}
        </p>
      )}
      <button className="btn-primary w-full" disabled={pending}>
        {pending ? "Saving…" : submitLabel}
      </button>
    </form>
  );
}

/** "Turn On Face ID": makes a passkey on this device for the signed-in person. */
export function TurnOnFaceId({
  onDone,
  className = "btn-primary w-full",
}: {
  onDone: (ok: string, key?: { id: string; deviceName: string }) => void;
  className?: string;
}) {
  const supported = useWebAuthn(true);
  const name = useBiometricName();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!supported)
    return <p className="text-sm text-slate-500">This browser can&apos;t use Face ID or a fingerprint to sign in. Your password works everywhere.</p>;
  const turnOn = () =>
    start(async () => {
      setError(null);
      try {
        const r = await passkeyRegistrationOptions();
        if (!r.options) return setError(r.error ?? "Try again.");
        const response = await startRegistration({ optionsJSON: r.options });
        const saved = await savePasskey(response);
        if (saved.error) setError(saved.error);
        else onDone(saved.ok!, saved.key);
      } catch (e) {
        if (e instanceof Error && e.name === "InvalidStateError") onDone(`${name} is already on for this device.`);
        else if (!cancelled(e)) setError(`${name} couldn't be turned on. Try again.`);
      }
    });
  return (
    <div className="space-y-2">
      <button type="button" className={`${className} flex items-center justify-center gap-2`} onClick={turnOn} disabled={pending}>
        <FaceIcon />
        {pending ? "Waiting…" : `Turn On ${name}`}
      </button>
      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Right after the first emailed-code sign-in (or a forgotten password): make a password, then turn on Face ID. */
export function PasswordSetup({ firstName, hasPassword, next, min }: { firstName: string; hasPassword: boolean; next: string; min?: number }) {
  const [step, setStep] = useState<"password" | "faceid">("password");
  const [done, setDone] = useState<string | null>(null);
  const name = useBiometricName();
  return (
    <div className="card mx-auto max-w-md p-6">
      {step === "password" ? (
        <>
          <h1 className="text-xl font-semibold tracking-tight">{hasPassword ? "Set a New Password" : `Welcome, ${firstName}! Make a Password`}</h1>
          <p className="mt-1 mb-5 text-sm text-slate-500">
            {hasPassword
              ? "Signed in with your emailed code. Pick a new password, or keep the one you have."
              : "Next time, sign in with your email and this password instead of waiting for a code."}
          </p>
          <PasswordForm needCurrent={false} submitLabel="Save Password" min={min} onDone={() => setStep("faceid")} />
          {hasPassword && (
            <button
              type="button"
              className="mt-3 w-full text-center text-sm font-medium text-brand hover:underline"
              onClick={() => setStep("faceid")}
            >
              Keep My Current Password
            </button>
          )}
        </>
      ) : (
        <>
          <h1 className="text-xl font-semibold tracking-tight">Sign In Faster with {name}</h1>
          <p className="mt-1 mb-5 text-sm text-slate-500">
            Turn on {name} and you won&apos;t need to type anything to sign in on this device. You can still use your password anywhere.
          </p>
          {done ? (
            <p className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
              {done}
            </p>
          ) : (
            <TurnOnFaceId onDone={(ok) => setDone(ok)} />
          )}
          <a href={next} className={`mt-3 block w-full text-center ${done ? "btn-primary" : "text-sm font-medium text-brand hover:underline"}`}>
            {done ? "Continue" : "Not Now"}
          </a>
        </>
      )}
    </div>
  );
}

type Key = { id: string; deviceName: string; createdAt: string; lastUsed: string | null };

/** Profile › Sign-In: change the password, the devices that sign in with Face ID, and 2-step sign-in. */
export function SignInSettings({
  hasPassword,
  keys,
  min,
  twoStep,
  method,
}: {
  hasPassword: boolean;
  keys: Key[];
  min?: number;
  twoStep?: { on: boolean; backupLeft: number };
  /** Only for administrators and schedulers: how they finish signing in now. */
  method?: "email" | "app" | "face_id";
}) {
  const [changing, setChanging] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [list, setList] = useState(keys);
  const [pending, start] = useTransition();
  const name = useBiometricName();
  return (
    <div className="space-y-4 text-sm">
      {method && <SignInMethodChoice method={method} faceName={name} />}
      {message && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800" role="status">
          {message}
        </p>
      )}
      <div>
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="font-medium">Password</p>
            <p className="text-slate-500">
              {hasPassword ? "Set. Sign in with your email and password." : "Not set yet. You sign in with an emailed code."}
            </p>
          </div>
          {!changing && (
            <button type="button" className="btn-secondary shrink-0" onClick={() => setChanging(true)}>
              {hasPassword ? "Change Password" : "Make a Password"}
            </button>
          )}
        </div>
        {changing && (
          <div className="mt-3 rounded-lg border border-slate-200 p-3">
            <PasswordForm
              min={min}
              needCurrent={hasPassword}
              submitLabel="Save Password"
              onDone={(ok) => {
                setChanging(false);
                setMessage(ok);
              }}
            />
            <button
              type="button"
              className="mt-2 w-full text-center text-sm font-medium text-slate-600 hover:underline"
              onClick={() => setChanging(false)}
            >
              Cancel
            </button>
            {hasPassword && <p className="mt-2 text-xs text-slate-500">Forgot it? Sign out, then email yourself a code to set a new one.</p>}
          </div>
        )}
      </div>
      <div className="border-t border-slate-100 pt-4">
        <p className="font-medium">{name} and Fingerprint</p>
        <p className="mb-2 text-slate-500">Devices that can sign in without typing anything.</p>
        {list.length > 0 && (
          <ul className="mb-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
            {list.map((k) => (
              <li key={k.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span>
                  <span className="font-medium">{k.deviceName}</span>
                  <span className="block text-xs text-slate-500">
                    Added {k.createdAt}
                    {k.lastUsed && ` · Last used ${k.lastUsed}`}
                  </span>
                </span>
                <button
                  type="button"
                  className="text-sm font-medium text-red-700 hover:underline"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      await removePasskey(k.id);
                      setList((l) => l.filter((x) => x.id !== k.id));
                    })
                  }
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        <TurnOnFaceId
          className="btn-secondary"
          onDone={(ok, key) => {
            setMessage(ok);
            if (key) setList((l) => (l.some((k) => k.id === key.id) ? l : [...l, { ...key, createdAt: "just now", lastUsed: null }]));
          }}
        />
      </div>
      {twoStep && <TwoStepSettings on={twoStep.on} backupLeft={twoStep.backupLeft} />}
      {/* Security review (2026-11-18): a lost phone or a shared computer left signed in. */}
      <form action={signOutEverywhere} className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <div>
          <p className="font-medium">Sign Out Everywhere</p>
          <p className="text-slate-500">Signs you out on every phone and computer, this one too.</p>
        </div>
        <button className="btn-secondary shrink-0">Sign Out Everywhere</button>
      </form>
    </div>
  );
}

/** Profile: the code emailed to a new address, which makes it their email (security review, 2026-11-18). */
export function ConfirmEmailChange({ newEmail, testCode }: { newEmail: string; testCode?: string }) {
  const [state, confirm, pending] = useActionState(confirmEmailChange, null);
  if (state?.ok)
    return (
      <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
        {state.ok}
      </p>
    );
  return (
    <form action={confirm} className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">
      <p className="text-amber-900">
        To use <strong>{newEmail}</strong> as your email, enter the code we just emailed to it. Until then your email stays the same.
      </p>
      {testCode && (
        <p className="text-amber-900" role="status">
          Test mode: email isn&rsquo;t set up yet, so here is the code: <strong className="tracking-widest">{testCode}</strong>
        </p>
      )}
      <label className="block">
        <span className="label">Code</span>
        <input
          name="code"
          required
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          placeholder="123456"
          className="input max-w-40 text-center tracking-[0.3em] tabular-nums"
        />
      </label>
      {state?.error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-red-800" role="alert">
          {state.error}
        </p>
      )}
      <button className="btn-primary" disabled={pending}>
        {pending ? "Checking…" : "Confirm New Email"}
      </button>
    </form>
  );
}

const METHODS: { value: "email" | "app" | "face_id"; label: string; help: string }[] = [
  { value: "email", label: "Password, then an emailed code", help: "The default. After your password, a 6-digit code is emailed to you." },
  { value: "app", label: "Password, then my authenticator app", help: "Needs 2-Step Sign-In below. The app's code replaces the emailed one." },
  {
    value: "face_id",
    label: "Face ID only",
    help: "Needs Face ID turned on below. A password alone won't sign you in. Lost the device? Email yourself a code.",
  },
];

/** Administrators and schedulers pick how they sign in (Jake, 2026-11-30). */
function SignInMethodChoice({ method, faceName }: { method: "email" | "app" | "face_id"; faceName: string }) {
  const [state, save, saving] = useActionState(saveSignInMethod, null);
  return (
    <form action={save} className="rounded-lg border border-slate-200 p-3">
      <fieldset>
        <legend className="font-medium">How I Sign In</legend>
        <p className="mb-2 text-slate-500">Administrators and full-time staff pick one. The others stay available as backups.</p>
        <div className="space-y-2">
          {METHODS.map((m) => (
            <label key={m.value} className="flex items-start gap-2">
              <input type="radio" name="method" value={m.value} defaultChecked={m.value === method} className="mt-1" />
              <span>
                <span className="font-medium">{m.value === "face_id" ? `${faceName} only` : m.label}</span>
                <span className="block text-xs text-slate-500">{m.help}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <button className="btn-secondary mt-3" disabled={saving}>
        {saving ? "Saving…" : "Save"}
      </button>
      {state?.error && (
        <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-red-800" role="alert">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800" role="status">
          {state.ok}
        </p>
      )}
    </form>
  );
}
