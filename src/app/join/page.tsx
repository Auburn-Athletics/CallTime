import Link from "next/link";
import { submitProfile } from "@/app/actions";
import { ProfileFields } from "@/components/person-form";

export const metadata = { title: "Create your profile" };

// The link schedulers send to new hires. It creates a profile that waits for approval.
export default function JoinPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold tracking-tight">Create your crew profile</h1>
      <p className="mt-1 mb-6 text-sm text-slate-500">Welcome aboard. Fill in every field once and your scheduler will add you to the roster.</p>
      <form action={submitProfile} className="card p-5">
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
        <button className="btn-primary mt-4 w-full sm:w-auto">Submit profile</button>
      </form>
    </div>
  );
}
