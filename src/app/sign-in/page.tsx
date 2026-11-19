import { Brand } from "@/components/nav";
import { getBranding } from "@/lib/settings";
import { SignInForm } from "./sign-in-form";
import { DemoSignIn } from "./demo-sign-in";
import { isDemo } from "@/lib/demo-mode";
import { microsoftEnabled } from "@/lib/microsoft";
import { LegalLinks } from "@/components/legal";
import { ForgetCallSheet } from "@/components/offline-saver";
import { formatDay, formatTime, nowLocal } from "@/lib/time";

export const metadata = { title: "Sign in" };

/**
 * Sign in, in the department's colors and logo from Admin settings (Jake,
 * 2026-10-15): the header color fills the screen, the logo sits above the
 * form, and the secondary color, when set, edges the form.
 * Look upgrade (Jake, 2026-11-05): yard lines on the backdrop, the name as a big wordmark, and today's slate
 * (date and time in the scoreboard face) above the form.
 */
const MS_ERRORS: Record<string, string> = {
  unknown:
    "That Microsoft account's email isn't on a CallTime account here. Sign in another way, or ask an administrator to check your email on Staff.",
  shared: "Two CallTime accounts use that email, so Microsoft sign-in can't tell them apart. Ask an administrator to fix it.",
  bound: "Your CallTime account is tied to a different Microsoft account. Sign in another way, or ask an administrator.",
  failed: "Microsoft sign-in didn't finish, or that account can't be used here (guest accounts from other organizations can't). Try again with your school account.",
  expired: "That sign-in took too long. Try again.",
  busy: "Too many tries from here. Wait 15 minutes.",
};

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; ms?: string }> }) {
  const [{ next, ms }, { navColor, navText, topColor, logoUrl, departmentName }] = await Promise.all([searchParams, getBranding()]);
  const now = nowLocal();
  return (
    <>
      <div className="signin-backdrop fixed inset-0 -z-10" style={{ backgroundColor: navColor }} aria-hidden />
      <ForgetCallSheet />
      <div className="mx-auto flex max-w-sm flex-col items-center pt-6 md:pt-14" style={{ color: navText }}>
        <div className="signin-brand mb-3 flex min-h-16 max-w-full items-center justify-center">
          <Brand logoUrl={logoUrl} name={departmentName} withName className="max-h-24" />
        </div>
        <p className="time mb-6 w-full border-y border-current/20 py-1.5 text-center text-xs tracking-[0.18em] uppercase opacity-80">
          {formatDay(now)} · {formatTime(now)}
        </p>
        <div className="w-full overflow-hidden rounded-xl bg-white text-slate-900 shadow-xl">
          <div className="h-1.5" style={{ background: topColor ?? "var(--color-accent)" }} aria-hidden />
          <div className="p-6">
            <h1 className="mb-1 font-display text-3xl font-bold tracking-wide uppercase">Sign In</h1>
            {isDemo() ? (
              <>
                <p className="mb-5 text-sm text-slate-500">Pick a role to try. On a real site, staff sign in with a code emailed to them.</p>
                <DemoSignIn />
              </>
            ) : (
              <>
                <p className="mb-5 text-sm text-slate-500">Use Face ID, or your email and password.</p>
                {ms && MS_ERRORS[ms] && (
                  <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">
                    {MS_ERRORS[ms]}
                  </p>
                )}
                {/* Sign in with Microsoft (Jake, 2026-11-13), when the MICROSOFT_* settings are set. */}
                {microsoftEnabled() && (
                  <>
                    <a
                      href={`/api/auth/microsoft?next=${encodeURIComponent(next ?? "/")}`}
                      className="btn-secondary btn-lg mb-4 w-full justify-center gap-3"
                    >
                      <svg viewBox="0 0 21 21" className="h-5 w-5" aria-hidden>
                        <path fill="#f25022" d="M1 1h9v9H1z" />
                        <path fill="#7fba00" d="M11 1h9v9h-9z" />
                        <path fill="#00a4ef" d="M1 11h9v9H1z" />
                        <path fill="#ffb900" d="M11 11h9v9h-9z" />
                      </svg>
                      Sign in with Microsoft
                    </a>
                    <p className="mb-4 flex items-center gap-3 text-xs text-slate-500 before:h-px before:flex-1 before:bg-slate-200 after:h-px after:flex-1 after:bg-slate-200">
                      or
                    </p>
                  </>
                )}
                <SignInForm next={next ?? "/"} />
              </>
            )}
          </div>
        </div>
        <LegalLinks className="mt-6 text-sm" />
      </div>
    </>
  );
}
