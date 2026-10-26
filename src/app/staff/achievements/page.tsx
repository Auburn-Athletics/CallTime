import Link from "next/link";
import { after } from "next/server";
import { AchievementButton, GiveAchievementButton } from "@/components/achievements";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/ui";
import { checkAchievements, listAchievements, recentUnlocks } from "@/lib/achievements";
import { listPeople, listPositions, listShowTypes } from "@/lib/data";
import { requirePage } from "@/lib/permissions";
import { formatDay } from "@/lib/time";
import { StaffTabs } from "../tabs";
import { deleteAchievement } from "./actions";

export const metadata = { title: "Achievements" };

/**
 * Staff › Achievements (Jake, 2026-10-26): badges administrators make for their staff, unlocked on
 * their own (shifts worked, availability in on time, a first shift at a new position) or given by hand.
 */
export default async function AchievementsPage() {
  await requirePage("admin");
  // Also checked here (at most once an hour), in case the scheduled check hasn't run.
  after(() => checkAchievements().catch((e) => console.error("Achievements failed:", e)));
  const [list, recent, showTypes, positions, staff] = await Promise.all([
    listAchievements(),
    recentUnlocks(),
    listShowTypes(),
    listPositions(),
    listPeople(),
  ]);
  const typePicks = showTypes.map((t) => ({ id: t.id, name: t.name }));
  const posPicks = positions.map((p) => ({ id: p.id, name: p.name }));
  const givable = list.filter((a) => a.active).map((a) => ({ id: a.id, name: `${a.badge} ${a.name}` }));
  const people = staff
    .filter((p) => p.approved)
    .sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName))
    .map((p) => ({ id: p.id, name: `${p.lastName}, ${p.firstName}` }));

  return (
    <>
      <PageHeader
        sticky
        title="Staff"
        actions={
          <div className="flex flex-wrap gap-2">
            <GiveAchievementButton achievements={givable} people={people} />
            <AchievementButton showTypes={typePicks} positions={posPicks} />
          </div>
        }
      />
      <StaffTabs />

      <div className="grid max-w-5xl gap-6 lg:grid-cols-5">
        <section className="min-w-0 lg:col-span-3">
          <h2 className="mb-2 font-semibold">Achievements</h2>
          {list.length === 0 ? (
            <p className="card px-4 py-6 text-center text-sm text-slate-500">None yet. Use Add Achievement to make the first one.</p>
          ) : (
            <ul className="card divide-y divide-slate-100">
              {list.map((a) => (
                <li key={a.id} className={`flex items-start gap-3 px-4 py-3 ${a.active ? "" : "opacity-70"}`}>
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-amber-50 text-2xl ring-1 ring-amber-200" aria-hidden>
                    {a.badge}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {a.name}
                      {!a.active && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Off</span>}
                    </p>
                    {a.description && <p className="text-sm text-slate-600">{a.description}</p>}
                    <p className="text-xs text-slate-500">
                      {a.ruleText} · {a.holders} {a.holders === 1 ? "person has" : "people have"} it
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <AchievementButton achievement={a} showTypes={typePicks} positions={posPicks} />
                    <form action={deleteAchievement}>
                      <input type="hidden" name="id" value={a.id} />
                      <ConfirmButton
                        message={`Delete ${a.name}? Everyone who has it loses it.`}
                        className="rounded-md px-2 py-1 text-sm font-medium text-red-700 hover:bg-red-50"
                        aria-label={`Delete ${a.name}`}
                      >
                        Delete
                      </ConfirmButton>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-slate-500">
            Automatic ones are checked every hour, and right away when you save one. People see theirs in their profile and get an email or push
            notification when they unlock one. Past work counts too, but only unlocks from the last week send a notification.
          </p>
        </section>

        <section className="min-w-0 lg:col-span-2">
          <h2 className="mb-2 font-semibold">Recently Unlocked</h2>
          {recent.length === 0 ? (
            <p className="card px-4 py-6 text-center text-sm text-slate-500">No one has unlocked one yet.</p>
          ) : (
            <ul className="card divide-y divide-slate-100">
              {recent.map((r) => (
                <li key={r.id} className="flex items-start gap-3 px-4 py-2.5 text-sm">
                  <span className="text-xl" aria-hidden>
                    {r.badge}
                  </span>
                  <div className="min-w-0">
                    <Link href={`/staff/${r.personId}#achievements`} className="font-medium hover:underline">
                      {r.firstName} {r.lastName}
                    </Link>{" "}
                    unlocked {r.name}
                    {r.detail && <span className="text-slate-500"> ({r.detail})</span>}
                    <span className="block text-xs text-slate-500">
                      {formatDay(r.awardedAt)}
                      {r.awardedBy ? ` · from ${r.awardedBy}` : ""}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
