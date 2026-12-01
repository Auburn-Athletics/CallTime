import Link from "next/link";
import { submitProfile } from "@/app/actions";
import { ProfileFields } from "@/components/person-form";
import { joinCode } from "@/lib/settings";

export const metadata = { title: "Create your profile" };

// The link schedulers send to new hires. It creates a profile that waits for approval.
// It carries the department's join code (2026-10-22); without the current one, the form doesn't show.
export default async function JoinPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams;
  if (!code || code !== (await joinCode()))
    return (
      <div className="mx-auto max-w-2xl">
        <h1 className="text-2xl font-semibold tracking-tight">Create your crew profile</h1>
        <p className="card mt-4 p-5 text-slate-700">
          This sign-up link is missing its code or is out of date. Ask your scheduler to send you the current link.
        </p>
      </div>
    );
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold tracking-tight">Create your crew profile</h1>
      <p className="mt-1 mb-6 text-sm text-slate-500">Welcome aboard. Fill in every field once and your supervisor will add you to the roster.</p>
      <form action={submitProfile} className="card p-5">
        <input type="hidden" name="code" value={code} />
        <ProfileFields joining />
        <p className="mt-6 text-sm text-slate-600">
          Your department uses this to schedule and pay you. By submitting, you agree to the{" "}
          <Link href="/terms" className="font-medium text-brand underline">
            Terms of Use
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="font-medium text-brand underline">
            Privacy Policy
          </Link>
          .
        </p>
        <button className="btn-primary mt-4 w-full sm:w-auto">Submit Profile</button>
      </form>
    </div>
  );
}
