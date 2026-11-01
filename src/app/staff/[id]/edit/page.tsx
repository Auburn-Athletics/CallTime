import Link from "next/link";
import { notFound } from "next/navigation";
import { updatePerson } from "@/app/actions";
import { JoinedAndNotes, ProfileFields } from "@/components/person-form";
import { PageHeader } from "@/components/ui";
import { getPerson } from "@/lib/data";
import { requirePage } from "@/lib/permissions";

export const metadata = { title: "Edit details" };

export default async function EditPersonPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePage("admin");
  const { id } = await params;
  const person = await getPerson(Number(id), { here: true });
  if (!person) notFound();
  return (
    <>
      <Link href={`/staff/${person.id}`} className="mb-3 inline-block text-sm text-brand hover:underline">
        ‹ {person.lastName}, {person.firstName}
      </Link>
      <PageHeader title="Edit details" />
      <form action={updatePerson} className="card max-w-3xl space-y-6 p-5">
        <input type="hidden" name="id" value={person.id} />
        <ProfileFields
          person={person}
          photoUrl={person.photoVersion ? `/people/${person.id}/photo?v=${encodeURIComponent(person.photoVersion)}` : null}
        />
        <hr className="border-slate-100" />
        <div className="grid gap-4">
          <JoinedAndNotes notes={person.notes} joinedOn={person.joinedOn} />
        </div>
        <div className="flex gap-2">
          <button className="btn-primary">Save</button>
          <Link href={`/staff/${person.id}`} className="btn-secondary">
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
}
