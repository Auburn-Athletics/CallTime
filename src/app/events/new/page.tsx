import Link from "next/link";
import { createEvent } from "@/app/actions";
import { EventFields } from "@/components/event-form";
import { PageHeader } from "@/components/ui";
import { listShowTypes, listTemplates } from "@/lib/data";

export const metadata = { title: "New event" };

export default async function NewEventPage({ searchParams }: { searchParams: Promise<{ date?: string; show?: string }> }) {
  const { date, show } = await searchParams;
  const [showTypes, templates] = await Promise.all([listShowTypes(), listTemplates()]);
  return (
    <>
      <PageHeader title="New event" subtitle="Pick a crew template to create every position in one step." />
      <form action={createEvent} className="card max-w-3xl p-5">
        <EventFields
          showTypes={showTypes}
          templates={templates}
          defaults={{ date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined, showTypeId: Number(show) || undefined }}
        />
        <div className="mt-6 flex gap-2">
          <button className="btn-primary">Create event</button>
          <Link href="/schedule" className="btn-secondary">
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
}
