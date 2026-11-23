"use client";

import { useActionState, useState } from "react";
import { requestSignInCode, verifySignInCode, type SignInState } from "@/app/actions";
import { signInWithPassword } from "@/app/auth-actions";
import { FaceIdSignIn, PasswordInput } from "@/components/sign-in-security";
import { SecondStepForm } from "@/components/two-step";

/**
 * Sign in (Jake, 2026-10-21): Face ID, or email and password. The emailed
 * 6-digit code is for the first sign-in and a forgotten password; signing in
 * with it then asks for a (new) password.
 */
export function SignInForm({ next }: { next: string }) {
  const [useCode, setUseCode] = useState(false);
  const [email, setEmail] = useState("");
  return useCode ? (
    <CodeSignIn next={next} email={email} back={() => setUseCode(false)} />
  ) : (
    <PasswordSignIn next={next} email={email} setEmail={setEmail} toCode={() => setUseCode(true)} />
  );
}

function PasswordSignIn({ next, email, setEmail, toCode }: { next: string; email: string; setEmail: (e: string) => void; toCode: () => void }) {
  const [state, signIn, pending] = useActionState(signInWithPassword, null);
  // 2-Step Sign-In is on for them (Jake, 2026-11-20): the password was right, now the authenticator app's code.
  if (state?.twoStep) return <SecondStepForm next={next} />;
  // Administrators and schedulers: the password was right, now the code emailed to them (security review, 2026-11-18).
  if (state?.mfa)
    return (
      <div className="space-y-3">
        <CodeStep sent={{ step: "code", ...state.mfa }} next={next} reset={false} />
        <p className="text-center text-sm">
          <a href={`/sign-in?next=${encodeURIComponent(next)}`} className="font-medium text-brand hover:underline">
            Start Over
          </a>
        </p>
      </div>
    );
  return (
    <div className="space-y-4">
      <FaceIdSignIn next={next} />
      <form action={signIn} className="space-y-4">
        <input type="hidden" name="next" value={next} />
        <label className="block text-sm">
          <span className="label">Email</span>
          <input
            type="email"
            name="email"
            required
            autoComplete="username"
            className="input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          <span className="label">Password</span>
          <PasswordInput name="password" required autoComplete="current-password" />
        </label>
        {state?.error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
            {state.error}
          </p>
        )}
        <button className="btn-primary w-full" disabled={pending}>
          {pending ? "Signing in…" : "Sign In"}
        </button>
      </form>
      <div className="rounded-lg bg-slate-50 p-3 text-center text-sm">
        <p className="text-slate-600">First time signing in, or forgot your password?</p>
        <button type="button" className="mt-1 font-medium text-brand hover:underline" onClick={toCode}>
          Email Me a Code
        </button>
      </div>
    </div>
  );
}

/** Sign in with an emailed code: email first, then the 6-digit code. */
function CodeSignIn({ next, email, back }: { next: string; email: string; back: () => void }) {
  const [sent, request, requesting] = useActionState<SignInState, FormData>(requestSignInCode, null);
  const [round, setRound] = useState(0);
  const onCode = sent?.step === "code";

  if (!onCode) {
    return (
      <form action={request} className="space-y-4">
        <p className="text-sm text-slate-600">
          We&rsquo;ll email a 6-digit code to the address on your staff profile. After you sign in, you&rsquo;ll make a password.
        </p>
        <label className="block text-sm">
          <span className="label">Email</span>
          <input type="email" name="email" required autoComplete="email" className="input" defaultValue={sent?.email ?? email} />
        </label>
        {sent?.error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
            {sent.error}
          </p>
        )}
        <button className="btn-primary w-full" disabled={requesting}>
          {requesting ? "Sending…" : "Email Me a Code"}
        </button>
        <button type="button" className="w-full text-center text-sm font-medium text-brand hover:underline" onClick={back}>
          Use My Password Instead
        </button>
      </form>
    );
  }

  return (
    <div className="space-y-3">
      <CodeStep key={round} sent={sent} next={next} />
      <form action={request} onSubmit={() => setRound((r) => r + 1)} className="text-center text-sm">
        <input type="hidden" name="email" value={sent.email} />
        <span className="text-slate-500">Didn&rsquo;t get it? </span>
        <button className="font-medium text-brand hover:underline" disabled={requesting}>
          Send a New Code
        </button>
        <span className="text-slate-500"> · </span>
        <a href={`/sign-in?next=${encodeURIComponent(next)}`} className="font-medium text-brand hover:underline">
          Start Over
        </a>
      </form>
    </div>
  );
}

/** The code box; a fresh one (no old error) each time a new code is sent. */
function CodeStep({ sent, next, reset = true }: { sent: NonNullable<SignInState>; next: string; reset?: boolean }) {
  const [state, verify, verifying] = useActionState<SignInState, FormData>(verifySignInCode, null);
  // The emailed code was right and 2-step sign-in is on: the authenticator app's code next.
  if (state?.step === "app") return <SecondStepForm next={next} />;
  return (
    <form action={verify} className="space-y-4">
      <input type="hidden" name="email" value={sent.email} />
      <input type="hidden" name="next" value={next} />
      {reset && <input type="hidden" name="reset" value="1" />}
      {sent.info && <p className="text-sm text-slate-600">{sent.info}</p>}
      {sent.testCode && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">
          Test mode: email isn&rsquo;t set up yet, so here is the code: <strong className="tracking-widest">{sent.testCode}</strong>
        </p>
      )}
      <label className="block text-sm">
        <span className="label">Sign-in code</span>
        <input
          name="code"
          required
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          placeholder="123456"
          className="input text-center text-2xl tracking-[0.5em] tabular-nums"
          // eslint-disable-next-line jsx-a11y/no-autofocus -- it appears when the person asks for it (opens the box, presses Edit or sends the code), so focus moves to it
          autoFocus
        />
      </label>
      {(state?.error ?? sent.error) && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          {state?.error ?? sent.error}
        </p>
      )}
      <button className="btn-primary w-full" disabled={verifying}>
        {verifying ? "Checking…" : "Sign in"}
      </button>
    </form>
  );
}
