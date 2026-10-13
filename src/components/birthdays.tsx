import Link from "next/link";
import { Avatar, Empty } from "@/components/ui";
import { addDays, formatShortDay } from "@/lib/time";

type Birthday = { id: number; name: string; firstName: string; lastName: string; photoVersion: string | null; on: string };

const COLORS = ["#e86100", "#13294b", "#0ea5e9", "#22c55e", "#eab308", "#ec4899", "#8b5cf6"];

/** A burst of confetti across the top of its box. Fixed positions so server and browser agree. */
function Confetti() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {Array.from({ length: 28 }, (_, i) => (
        <span
          key={i}
          className="confetti-piece"
          style={{ left: `${(i * 37) % 100}%`, background: COLORS[i % COLORS.length], animationDelay: `${(i % 7) * 0.12}s` }}
        />
      ))}
    </div>
  );
}

const list = (names: string[]) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/**
 * Across the top of the Dashboard on someone's birthday. The birthday person
 * gets their own greeting; everyone else is told whose birthday it is.
 */
export function BirthdayBanner({ today, meId }: { today: Birthday[]; meId: number }) {
  if (!today.length) return null;
  const mine = today.some((b) => b.id === meId);
  const others = today.filter((b) => b.id !== meId);
  return (
    <div className="relative mb-6 overflow-hidden rounded-2xl border border-orange-200 bg-gradient-to-r from-orange-50 via-amber-50 to-pink-50 p-4 sm:p-5">
      <Confetti />
      <div className="relative flex items-center gap-4">
        <span className="balloon text-4xl" aria-hidden>
          {mine ? "🎉" : "🎂"}
        </span>
        <div className="min-w-0">
          {mine ? (
            <>
              <p className="text-lg font-bold text-brand">Happy birthday, {today.find((b) => b.id === meId)!.firstName}!</p>
              <p className="text-sm text-slate-700">
                The whole crew is celebrating you today.
                {others.length > 0 && ` You share it with ${list(others.map((b) => b.firstName))}.`}
              </p>
            </>
          ) : (
            <>
              <p className="text-lg font-bold text-brand">It&apos;s {list(others.map((b) => b.firstName))}&apos;s birthday today!</p>
              <p className="text-sm text-slate-700">Be sure to wish {others.length === 1 ? "them" : "them all"} a happy birthday.</p>
            </>
          )}
        </div>
        <div className="ml-auto hidden -space-x-2 sm:flex">
          {today.slice(0, 4).map((b) => (
            <span key={b.id} className="rounded-full ring-2 ring-white">
              <Avatar person={b} size={40} />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function countdown(on: string, day: string) {
  if (on === day) return "Today!";
  if (on === addDays(day, 1)) return "Tomorrow";
  const n = Math.round((Date.parse(on) - Date.parse(day)) / 86_400_000);
  return `In ${n} days`;
}

/** The Dashboard's birthdays panel: a balloon each, today's ones lit up. */
export function BirthdayList({ list, day }: { list: Birthday[]; day: string }) {
  if (!list.length) return <Empty>No birthdays in the next 7 days.</Empty>;
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {list.map((b, i) => {
        const isToday = b.on === day;
        return (
          <li
            key={b.id}
            className={`relative flex items-center gap-3 overflow-hidden rounded-xl border p-3 ${
              isToday ? "border-orange-200 bg-gradient-to-r from-orange-50 to-pink-50" : "border-slate-200 bg-white"
            }`}
          >
            {isToday && <Confetti />}
            <span className="relative">
              <Avatar person={b} size={44} />
              <span className="balloon absolute -top-2 -right-2 text-lg" style={{ animationDelay: `${i * 0.3}s` }} aria-hidden>
                🎈
              </span>
            </span>
            <div className="relative min-w-0 flex-1">
              <Link href={`/staff/${b.id}`} className="block truncate font-semibold hover:underline">
                {b.name}
              </Link>
              <p className="text-xs text-slate-500">{formatShortDay(`${b.on} 00:00:00`)}</p>
            </div>
            <span
              className={`relative shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                isToday ? "bg-accent text-white" : "bg-slate-100 text-slate-600"
              }`}
            >
              {countdown(b.on, day)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
