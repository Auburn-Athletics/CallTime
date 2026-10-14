import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { requirePage } from "@/lib/permissions";
import { GAME_COLUMNS } from "@/lib/game-import";
import { ImportGames } from "./import-games";

export const metadata = { title: "Import games" };

/** Schedulers: add a season of games from a spreadsheet instead of one at a time. */
export default async function ImportGamesPage() {
  await requirePage("scheduler");
  return (
    <div className="max-w-3xl">
      <Link href="/schedule" className="mb-3 inline-block text-sm text-brand hover:underline">
        ‹ Schedule
      </Link>
      <PageHeader title="Import games" subtitle="Add a season's games from an Excel (.xlsx) or CSV file." />
      <div className="mb-4 space-y-2 text-sm text-slate-600">
        <p>
          One game per row. The first row names the columns: <strong>Date</strong>, <strong>Game</strong>, <strong>Show type</strong>,{" "}
          <strong>Call time</strong> and <strong>End</strong> are needed; On air, Venue, Sport, Network and Notes are optional. Show types must match
          ones you schedule. Times like 5:30 PM or 17:30 both work; an end before the call time is after midnight.
        </p>
        <p>
          Each game gets its show type&apos;s usual positions, empty and unpublished, ready for crew. Games already on the schedule with the same name
          and call time are left out, so you can import an updated file again.
        </p>
        <p>
          Start from a template:{" "}
          <a download href="/schedule/import/template?format=xlsx" className="font-medium text-brand hover:underline">
            Excel
          </a>{" "}
          ·{" "}
          <a download href="/schedule/import/template?format=csv" className="font-medium text-brand hover:underline">
            CSV
          </a>
          <span className="text-slate-400"> · Columns: {GAME_COLUMNS.map((c) => c.header).join(", ")}</span>
        </p>
      </div>
      <ImportGames />
    </div>
  );
}
