import { NewGameForm } from "@/components/new-game-form";
import { PageHeader } from "@/components/ui";
import { listPositions, listShowTypesWithPositions } from "@/lib/data";
import { formatDay, today } from "@/lib/time";

export const metadata = { title: "New game" };

export default async function NewGamePage({ searchParams }: { searchParams: Promise<{ date?: string; show?: string }> }) {
  const { date, show } = await searchParams;
  const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today();
  const [showTypes, positions] = await Promise.all([listShowTypesWithPositions(), listPositions()]);
  return (
    <>
      <PageHeader title="New game" subtitle={formatDay(`${day} 00:00:00`)} />
      <NewGameForm
        day={day}
        showTypes={showTypes}
        allPositions={positions.map((p) => ({ id: p.id, name: p.name }))}
        initialShowTypeId={Number(show) || undefined}
      />
    </>
  );
}
