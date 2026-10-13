export const metadata = { title: "Profile submitted" };

export default function ThanksPage() {
  return (
    <div className="mx-auto max-w-md pt-12 text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-2xl text-emerald-700">✓</div>
      <h1 className="text-2xl font-semibold tracking-tight">Profile submitted</h1>
      <p className="mt-2 text-slate-600">Your scheduler will review it and add you to the crew. You can close this page.</p>
    </div>
  );
}
