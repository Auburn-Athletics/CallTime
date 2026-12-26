import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { deleteEvent, updateEvent } from "@/app/actions";
import { EventFields } from "@/components/event-form";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/ui";
import { getEvent, listShowTypes } from "@/lib/data";
import { canManageGames, deleteCheck, isAdmin, requirePage } from "@/lib/permissions";

export const metadata = { title: "Edit event" };

export default async function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requirePage("scheduler");
  const { id } = await params;
  const [event, showTypes] = await Promise.all([getEvent(Number(id)), listShowTypes()]);
  if (!event) notFound();
  if (!canManageGames(viewer, event.showTypeId)) redirect(`/events/${event.id}`);
  // Schedulers delete only the trainings they oversee (Nov 27 list, Jake).
  const mayDelete = (await deleteCheck(viewer))(event.showTypeId);
  return (
    <>
      <PageHeader
        title="Edit event"
        subtitle={event.groupId ? `${event.title} · ${showTypes.find((t) => t.id === event.showTypeId)?.name ?? "No show type"} crew` : event.title}
      />
      <form action={updateEvent} className="card max-w-3xl p-4 sm:p-6">
        <input type="hidden" name="id" value={event.id} />
        <EventFields event={event} showTypes={showTypes.filter((t) => canManageGames(viewer, t.id))} allowNone={isAdmin(viewer)} />
        <p className="mt-4 text-xs text-slate-500">
          Shifts that use the event&apos;s call or end time move with it.
          {event.groupId &&
            " This game has two crews: the name, place and notes change for both. Times change for this crew, and for the other crew too if it had the same times."}
        </p>
        <div className="mt-6 flex gap-2">
          <button className="btn-primary">Save</button>
          <Link href={`/events/${event.id}`} className="btn-secondary">
            Cancel
          </Link>
        </div>
      </form>
      {mayDelete && (
        <form action={deleteEvent} className="mt-6 max-w-3xl">
          <input type="hidden" name="id" value={event.id} />
          <ConfirmButton
            message={event.groupId ? "Delete this game, both its crews, and all their shifts?" : "Delete this event and all its shifts?"}
            className="btn-danger"
          >
            Delete Game
          </ConfirmButton>
        </form>
      )}
    </>
  );
}
