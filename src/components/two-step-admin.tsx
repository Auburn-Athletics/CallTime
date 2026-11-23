import { resetTwoStep } from "@/app/actions";
import { ConfirmButton } from "@/components/confirm-button";

/**
 * Staff › person › Admin actions (administrators only): whether their 2-Step Sign-In is on, and Turn It Off
 * for a lost phone with no backup codes left (Jake, 2026-11-20).
 */
export function TwoStepAdminRow({ person, isMe, on }: { person: { id: number; firstName: string }; isMe: boolean; on: boolean }) {
  return (
    <>
      <dt className="text-slate-500">2-Step Sign-In</dt>
      <dd className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={on ? "font-medium text-emerald-700" : "text-slate-600"}>{on ? "On" : "Off"}</span>
        {on && !isMe && (
          <form action={resetTwoStep}>
            <input type="hidden" name="id" value={person.id} />
            <ConfirmButton
              message={`Turn off ${person.firstName}'s 2-step sign-in? Do this only if they lost their phone and their backup codes. They're signed out everywhere and sign in with their password or an emailed code, then can set it up again.`}
              className="font-medium text-red-700 hover:underline"
            >
              Turn It Off
            </ConfirmButton>
          </form>
        )}
        {on && isMe && <span className="text-xs text-slate-500">Yours is changed in Profile › Sign-In.</span>}
      </dd>
    </>
  );
}
