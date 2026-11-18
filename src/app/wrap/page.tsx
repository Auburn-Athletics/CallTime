import { redirect } from "next/navigation";
import { WrapStory, type WrapCard } from "@/components/wrap-story";
import { currentPerson } from "@/lib/session";
import { getBranding } from "@/lib/settings";
import { semesterWrap, wrapTerm } from "@/lib/semester-wrap";
import { termOf } from "@/lib/tardies";
import { formatShortDay, nowLocal, today } from "@/lib/time";

export const metadata = { title: "Semester Wrap" };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Semester Wrap (Jake, 2026-11-17): the signed-in person's semester as full-screen cards they can tap through and
 * save as pictures to share. ?term=YYYY-MM-DD picks the semester that day is in; otherwise the one ending or just ended.
 */
export default async function WrapPage({ searchParams }: { searchParams: Promise<{ term?: string }> }) {
  const me = await currentPerson();
  if (!me) redirect("/sign-in?next=/wrap");
  const { term: pick } = await searchParams;
  const day = today();
  const term = pick && /^\d{4}-\d{2}-\d{2}$/.test(pick) ? termOf(pick) : (wrapTerm(day) ?? termOf(day));
  const [wrap, branding] = await Promise.all([semesterWrap(me.id, term, nowLocal()), getBranding()]);
  const department = branding.departmentName ?? "CallTime";

  const cards: WrapCard[] = [
    { kicker: `${term.label} Wrap`, big: me.firstName, line: wrap.games ? `Here's your semester with ${department}.` : `No games worked this semester yet.` },
  ];
  if (wrap.games) {
    cards.push({ kicker: "You worked", big: String(wrap.games), unit: wrap.games === 1 ? "game" : "games", line: `${plural(wrap.shifts, "shift")} · ${wrap.hours} hours` });
    if (wrap.topSport)
      cards.push({
        kicker: "Your sport",
        big: wrap.topSport.label,
        line: `${plural(wrap.topSport.count, "game")}${wrap.sports > 1 ? `, out of ${plural(wrap.sports, "sport")} you worked` : ""}`,
      });
    if (wrap.topPosition) cards.push({ kicker: "Your position", big: wrap.topPosition.name, line: `${plural(wrap.topPosition.count, "shift")} on it` });
    if (wrap.crewmate) cards.push({ kicker: "Your crewmate", big: wrap.crewmate.name, line: `${plural(wrap.crewmate.games, "game")} side by side` });
    if (wrap.longestDay && wrap.longestDay.hours >= 4)
      cards.push({ kicker: "Your longest day", big: `${wrap.longestDay.hours} hrs`, line: formatShortDay(`${wrap.longestDay.day} 00:00:00`) });
    if (wrap.achievements.length)
      cards.push({ kicker: "You unlocked", big: String(wrap.achievements.length), unit: wrap.achievements.length === 1 ? "badge" : "badges", line: wrap.achievements.slice(0, 4).join(" · ") });
    cards.push({
      kicker: "That's a wrap",
      big: `${wrap.hours} hrs`,
      line: `${plural(wrap.games, "game")} with ${department}. Thanks for a great ${term.label.split(" ")[0].toLowerCase()}.`,
    });
  }
  return <WrapStory cards={cards} name={`${me.firstName} ${me.lastName}`} department={department} term={term.label} />;
}
