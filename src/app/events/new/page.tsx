import { NewGameForm } from "@/components/new-game-form";
import { Empty, PageHeader } from "@/components/ui";
import { listPositions, listShowTypesWithPositions } from "@/lib/data";
import { formatDay, today } from "@/lib/time";
import { canManageGames, requirePage } from "@/lib/permissions";

export const metadata = { title: "New Game" };

export default async function NewGamePage({ searchParams }: { searchParams: Promise<{ date?: string; show?: string }> }) {
  const viewer = await requirePage("scheduler");
  const { date, show } = await searchParams;
  const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today();
  const [allShowTypes, positions] = await Promise.all([listShowTypesWithPositions(), listPositions()]);
  // Schedulers add games only for their own show types.
  const showTypes = allShowTypes.filter((t) => canManageGames(viewer, t.id));
  if (!showTypes.length) {
    return (
      <>
        <PageHeader title="New Game" />
        <Empty>Adding games needs a show type in your Full-Time Staff permissions. Ask an administrator.</Empty>
      </>
    );
  }
  return (
    <>
      <PageHeader title="New Game" subtitle={formatDay(`${day} 00:00:00`)} />
      <NewGameForm
        day={day}
        showTypes={showTypes}
        allPositions={positions.map((p) => ({ id: p.id, name: p.name }))}
        initialShowTypeId={Number(show) || undefined}
      />
    </>
  );
}
