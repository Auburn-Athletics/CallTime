import Link from "next/link";
import { Avatar } from "@/components/ui";
import { WishBirthdayButton } from "@/components/wish-birthday";
import { addDays, dateLocale, weekdayHeaders, weekStart } from "@/lib/time";

type Birthday = { id: number; name: string; firstName: string; lastName: string; photoVersion: string | null; on: string };

const COLORS = ["#e86100", "#13294b", "#0ea5e9", "#22c55e", "#eab308", "#ec4899", "#8b5cf6"];

/**
 * A burst of confetti down the right side of its box, clear of the greeting (it drew over the text, walkthrough Dec 7).
 * Fixed positions so server and browser agree; none on a phone, where the text fills the box.
 */
function Confetti() {
  return (
    <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-1/4 overflow-hidden sm:block" aria-hidden>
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
export function BirthdayBanner({
  today,
  meId,
  wishes = { sentTo: [], received: 0 },
}: {
  today: Birthday[];
  meId: number;
  /** Whose birthdays this person already wished today, and how many coworkers wished them (Jake, 2026-10-27). */
  wishes?: { sentTo: number[]; received: number };
}) {
  if (!today.length) return null;
  const mine = today.some((b) => b.id === meId);
  const others = today.filter((b) => b.id !== meId);
  return (
    <div className="relative mb-6 overflow-hidden rounded-xl border border-orange-200 bg-gradient-to-r from-orange-50 via-amber-50 to-pink-50 p-4 sm:p-5">
      <Confetti />
      <div className="relative z-10 flex items-center gap-4 sm:pr-[25%]">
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
              {wishes.received > 0 && (
                <p className="mt-1 text-sm font-medium text-slate-800">
                  🎈 {wishes.received} {wishes.received === 1 ? "coworker has" : "coworkers have"} wished you a happy birthday.
                </p>
              )}
            </>
          ) : (
            <>
              <p className="text-lg font-bold text-brand">It&apos;s {list(others.map((b) => b.firstName))}&apos;s birthday today!</p>
              <p className="text-sm text-slate-700">Be sure to wish {others.length === 1 ? "them" : "them all"} a happy birthday.</p>
            </>
          )}
          {others.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {others.map((b) => (
                <WishBirthdayButton key={b.id} personId={b.id} firstName={b.firstName} wished={wishes.sentTo.includes(b.id)} />
              ))}
            </div>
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

/** "2026-10" moved by n months. */
export function addMonths(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Days in a month like "2026-10". */
export const daysInMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/**
 * The Dashboard's birthdays panel (Jake, 2026-10-14): the month as a calendar
 * with each person's name on their birthday, today's lit up. Arrows step
 * through the months.
 */
export function BirthdayCalendar({ list, month, day, linkNames = true }: { list: Birthday[]; month: string; day: string; linkNames?: boolean }) {
  const first = `${month}-01`;
  const last = `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
  const cells: string[] = [];
  for (let d = weekStart(first); d <= last || cells.length % 7; d = addDays(d, 1)) cells.push(d);
  const title = new Date(`${first}T12:00:00`).toLocaleDateString(dateLocale(), { month: "long", year: "numeric" });
  const link = (m: string) => (m === day.slice(0, 7) ? "/#birthdays" : `/?bmonth=${m}#birthdays`);
  return (
    <div className="card max-w-2xl overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-1.5">
        <Link href={link(addMonths(month, -1))} className="btn-secondary btn-sm" aria-label="Previous month">
          ‹
        </Link>
        <p className="text-sm font-semibold">
          🎈 {title}
          <span className="ml-2 text-xs font-normal text-slate-500">
            {list.length} {list.length === 1 ? "birthday" : "birthdays"}
          </span>
        </p>
        <Link href={link(addMonths(month, 1))} className="btn-secondary btn-sm" aria-label="Next month">
          ›
        </Link>
      </div>
      <div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50 text-center text-[10px] font-semibold text-slate-500 uppercase">
        {weekdayHeaders().map((w) => (
          <div key={w} className="py-1">
            <span className="sm:hidden">{w[0]}</span>
            <span className="hidden sm:inline">{w}</span>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {cells.map((d, i) => {
          const inMonth = d.startsWith(month);
          const people = inMonth ? list.filter((b) => b.on === d) : [];
          const isToday = d === day;
          return (
            <div
              key={d}
              className={`relative min-h-11 min-w-0 border-slate-100 p-0.5 sm:min-h-14 sm:p-1 ${i % 7 ? "border-l" : ""} ${i >= 7 ? "border-t" : ""} ${
                !inMonth ? "bg-slate-50/60" : people.length ? "bg-orange-50/70" : ""
              }`}
            >
              <span
                className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] tabular-nums ${
                  isToday ? "bg-accent font-semibold text-white" : inMonth ? "text-slate-700" : "text-slate-500"
                }`}
              >
                {Number(d.slice(8))}
              </span>
              <ul className="mt-0.5 space-y-0.5">
                {people.map((b) => {
                  const name = (
                    <>
                      <span className="sm:hidden">{b.firstName}</span>
                      <span className="hidden sm:inline">
                        {b.firstName} {b.lastName}
                      </span>
                    </>
                  );
                  const chip = `block truncate rounded px-1 text-[10px] leading-4 font-medium sm:text-[11px] ${
                    isToday ? "bg-accent text-white" : "bg-orange-100 text-orange-900"
                  }`;
                  return (
                    <li key={b.id} className="min-w-0">
                      {/* Employees can't open staff profiles, so their names are plain. */}
                      {linkNames ? (
                        <Link href={`/staff/${b.id}`} title={b.name} className={`${chip} hover:underline`}>
                          {name}
                        </Link>
                      ) : (
                        <span title={b.name} className={chip}>
                          {name}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}
