"use client";

import { useActionState } from "react";
import { signIn } from "@/app/actions";

export function SignInForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signIn, null);
  return (
    <form action={action} className="card space-y-4 p-5">
      <input type="hidden" name="next" value={next} />
      <label className="block text-sm">
        <span className="label">Email</span>
        <input type="email" name="email" required autoComplete="email" className="input" autoFocus />
      </label>
      {state?.error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          {state.error}
        </p>
      )}
      <button className="btn-primary w-full" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
