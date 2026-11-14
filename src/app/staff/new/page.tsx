import Link from "next/link";
import { createPerson } from "@/app/actions";
import { ProfileFields, QualificationFields } from "@/components/person-form";
import { PageHeader } from "@/components/ui";
import { listPositions, listShowTypes } from "@/lib/data";
import { requirePage } from "@/lib/permissions";

export const metadata = { title: "Add person" };

export default async function NewPersonPage() {
  await requirePage("admin");
  const [positions, showTypes] = await Promise.all([listPositions(), listShowTypes()]);
  return (
    <>
      <PageHeader title="Add person" subtitle="Or send new hires the sign-up link so they fill in their own profile." />
      <form action={createPerson} className="card max-w-3xl space-y-6 p-5">
        <ProfileFields />
        <hr className="border-slate-100" />
        <QualificationFields positions={positions} showTypes={showTypes} />
        <div className="flex gap-2">
          <button className="btn-primary">Add Person</button>
          <Link href="/staff" className="btn-secondary">
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
}
