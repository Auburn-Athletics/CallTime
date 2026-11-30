import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { canManageGames, requirePage } from "@/lib/permissions";
import { listSeasonTemplates } from "@/lib/data";
import { GAME_COLUMNS } from "@/lib/game-import";
import { SEASON_COLUMNS } from "@/lib/season-import";
import { SCHEDULE_COLUMNS } from "@/lib/schedule-import";
import { ImportGames } from "./import-games";

export const metadata = { title: "Import Schedule" };

const template = (kind: string, format: string, label: string) => (
  <a download href={`/schedule/import/template?kind=${kind}&format=${format}`} className="font-medium text-brand hover:underline">
    {label}
  </a>
);

/**
 * Schedule › Tools › Import Schedule (Jake, 2026-10-16): a whole schedule with
 * crews, one row per shift (what Export Schedule writes), or a season of games
 * with no crew yet, from an Excel or CSV file.
 */
export default async function ImportSchedulePage() {
  const viewer = await requirePage("scheduler");
  const templates = (await listSeasonTemplates()).filter((t) => canManageGames(viewer, t.showTypeId)).map((t) => ({ id: t.id, name: t.name }));
  return (
    <div className="max-w-3xl">
      <Link href="/schedule" className="mb-3 inline-block text-sm text-brand hover:underline">
        ‹ Schedule
      </Link>
      <PageHeader
        title="Import Schedule"
        subtitle="Add games and crews from an Excel (.xlsx) or CSV file, or a whole season from a sport's calendar (.ics)."
      />
      <div className="mb-4 space-y-3 text-sm text-slate-600">
        <div className="card space-y-1.5 p-4">
          <h2 className="font-semibold text-slate-900">A Schedule With Crews</h2>
          <p>
            One shift per row, the same columns Export Schedule makes: <strong>Date</strong>, <strong>Game</strong>, <strong>Show Type</strong>,{" "}
            <strong>Position</strong>, <strong>Call Time</strong> and <strong>End Time</strong> are needed; Employee, Venue and On Air are optional.
            Leave Employee blank for an open spot. Employees are matched by name or email.
          </p>
          <p>
            Shifts go on the game with the same name, date and show type. A game that isn&apos;t on the schedule yet is added with every usual
            position of its show type; positions the file leaves out are empty spots, ready for crew. Trainings don&apos;t need a Game: leave it blank
            and the training is named after its show type. Nothing is sent to anyone until you Publish, and rows already on the schedule are left out,
            so you can import an updated file again.
          </p>
          <p>
            Template: {template("schedule", "xlsx", "Excel")} · {template("schedule", "csv", "CSV")}
            <span className="text-slate-500"> · Columns: {SCHEDULE_COLUMNS.map((c) => c.header).join(", ")}</span>
          </p>
        </div>
        <div className="card space-y-1.5 p-4">
          <h2 className="font-semibold text-slate-900">Games Only</h2>
          <p>
            One game per row: <strong>Date</strong>, <strong>Game</strong>, <strong>Show type</strong>, <strong>Call time</strong> and{" "}
            <strong>End</strong> are needed; On air, Venue, Sport, Network, Notes, Show Level and Show Format are optional. Each game gets its show
            type&apos;s usual positions, empty and ready for crew: its sport&apos;s crew, without what its Show Level takes away, or exactly its Show
            Format&apos;s crew (like PCR-C). The Excel template has dropdowns with your show types, sports, levels, formats, venues and networks, so
            you can fill in a month at a time.
          </p>
          <p>
            Template: {template("games", "xlsx", "Excel")} · {template("games", "csv", "CSV")}
            <span className="text-slate-500"> · Columns: {GAME_COLUMNS.map((c) => c.header).join(", ")}</span>
          </p>
        </div>
        <div className="card space-y-1.5 p-4">
          <h2 className="font-semibold text-slate-900">A Whole Season From a Template</h2>
          <p>
            Save a <strong>Season Template</strong> for each sport once: its show types, sport, how games are named, crew call before the start, game
            length, venue and network. Then pick the template below and choose a file with just <strong>Date</strong>, <strong>Opponent</strong> and{" "}
            <strong>Time</strong>, like the schedule the athletics site publishes. Copy it into the Excel template, or download the sport&apos;s
            calendar (.ics) from the athletics site and import that as it is. Away and neutral-site games are left out when the template says home
            games only, and games with a TBA time wait until you import the file again.
          </p>
          <p>
            <Link href="/schedule/import/seasons" className="font-medium text-brand hover:underline">
              {templates.length ? `Season Templates (${templates.length})` : "Add a Season Template"}
            </Link>
            {" · "}Template: {template("season", "xlsx", "Excel")} · {template("season", "csv", "CSV")}
            <span className="text-slate-500"> · Columns: {SEASON_COLUMNS.map((c) => c.header).join(", ")}</span>
          </p>
        </div>
        <p>
          Show types, positions and times must match what&apos;s in CallTime. Times like 5:30 PM or 17:30 both work; an end before the call time is
          after midnight.
        </p>
      </div>
      <ImportGames templates={templates} />
    </div>
  );
}
