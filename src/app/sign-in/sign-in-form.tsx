"use client";

import { useActionState, useState } from "react";
import { requestSignInCode, verifySignInCode, type SignInState } from "@/app/actions";

/** Sign in with an emailed code: email first, then the 6-digit code. */
export function SignInForm({ next }: { next: string }) {
  const [sent, request, requesting] = useActionState<SignInState, FormData>(requestSignInCode, null);
  const [round, setRound] = useState(0);
  const onCode = sent?.step === "code";

  if (!onCode) {
    return (
      <form action={request} className="card space-y-4 p-5">
        <label className="block text-sm">
          <span className="label">Email</span>
          <input type="email" name="email" required autoComplete="email" className="input" autoFocus defaultValue={sent?.email} />
        </label>
        {sent?.error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
            {sent.error}
          </p>
        )}
        <button className="btn-primary w-full" disabled={requesting}>
          {requesting ? "Sending…" : "Email me a code"}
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
          Send a new code
        </button>
        <span className="text-slate-400"> · </span>
        <a href={`/sign-in?next=${encodeURIComponent(next)}`} className="font-medium text-brand hover:underline">
          Use a different email
        </a>
      </form>
    </div>
  );
}

/** The code box; a fresh one (no old error) each time a new code is sent. */
function CodeStep({ sent, next }: { sent: NonNullable<SignInState>; next: string }) {
  const [state, verify, verifying] = useActionState<SignInState, FormData>(verifySignInCode, null);
  return (
    <form action={verify} className="card space-y-4 p-5">
      <input type="hidden" name="email" value={sent.email} />
      <input type="hidden" name="next" value={next} />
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
