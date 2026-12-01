export const metadata = { title: "Profile submitted" };
import { CheckIcon } from "@/components/ui";

export default function ThanksPage() {
  return (
    <div className="mx-auto max-w-md pt-12 text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
        <CheckIcon className="h-6 w-6" />
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">Profile submitted</h1>
      <p className="mt-2 text-slate-600">Your supervisor will review it and add you to the crew. You can close this page.</p>
    </div>
  );
}
