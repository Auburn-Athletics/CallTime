import Link from "next/link";
import { createPerson } from "@/app/actions";
import { ProfileFields, QualificationFields } from "@/components/person-form";
import { PageHeader } from "@/components/ui";
import { AddedNotice } from "@/components/added-notice";
import { getPerson } from "@/lib/data";
import { listPositions, listShowTypes } from "@/lib/data";
import { requirePage } from "@/lib/permissions";
import { EMAIL_TAKEN } from "@/lib/auth-rules";

export const metadata = { title: "Add person" };

export default async function NewPersonPage({ searchParams }: { searchParams: Promise<{ error?: string; added?: string }> }) {
  await requirePage("admin");
  const { error, added } = await searchParams;
  const justAdded = added ? await getPerson(Number(added), { here: true }) : null;
  const [positions, showTypes] = await Promise.all([listPositions(), listShowTypes()]);
  return (
    <>
      <PageHeader title="Add person" subtitle="Or send new hires the sign-up link so they fill in their own profile." />
      {justAdded && <AddedNotice name={`${justAdded.firstName} ${justAdded.lastName}`} href={`/staff/${justAdded.id}`} another />}
      {error === "email" && (
        <p role="alert" className="mb-4 max-w-3xl rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {EMAIL_TAKEN} Nothing was saved.
        </p>
      )}
      <form action={createPerson} className="card max-w-3xl space-y-6 p-4 sm:p-6">
        <ProfileFields />
        <hr className="border-slate-100" />
        <QualificationFields positions={positions} showTypes={showTypes} />
        <div className="flex gap-2">
          <button className="btn-primary">Add Person</button>
          <button name="then" value="another" className="btn-secondary">
            Add and Add Another
          </button>
          <Link href="/staff" className="btn-secondary">
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
}
