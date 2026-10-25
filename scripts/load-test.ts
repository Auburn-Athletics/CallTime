// Many people using CallTime at once (Jake, 2026-10-25): signs in as the people in the database and
// has them all open their pages at the same moment, round after round, then prints how long pages took
// and any errors. Run it against a copy of the app (your computer or the demo site), not the live one:
//
//   DATABASE_URL=… SESSION_SECRET=… npx tsx scripts/load-test.ts http://localhost:3000 [users=100] [rounds=5]
//
// DATABASE_URL and SESSION_SECRET must be the ones that copy of the app uses.
import { getDb } from "../src/db";
import { people } from "../src/db/schema";
import { and, eq } from "drizzle-orm";
import { makeSessionToken, SESSION_COOKIE } from "../src/lib/session-token";

const PAGES: Record<string, string[]> = {
  admin: ["/", "/schedule", "/time-clock", "/staff", "/payroll"],
  scheduler: ["/", "/schedule", "/availability"],
  employee: ["/", "/schedule", "/leave"],
};

async function main() {
  const [base, usersArg, roundsArg] = process.argv.slice(2);
  if (!base) throw new Error("Give the app's address, e.g. http://localhost:3000");
  if (/crewscheduler-one\.vercel\.app/.test(base) && process.env.LOAD_TEST_LIVE !== "1")
    throw new Error("That's the live site. Test a copy instead (or set LOAD_TEST_LIVE=1 if you really mean it).");
  const users = Number(usersArg) || 100;
  const rounds = Number(roundsArg) || 5;
  const db = await getDb();
  const staff = await db
    .select({ id: people.id, role: people.role, token: people.scheduleToken })
    .from(people)
    .where(and(eq(people.active, true), eq(people.approved, true)));
  if (!staff.length) throw new Error("No active people in that database.");

  // Each simulated user is one of the staff (several users can share one person), with their pages.
  const visitors = Array.from({ length: users }, (_, i) => {
    const p = staff[i % staff.length];
    const pages = [...(PAGES[p.role] ?? PAGES.employee), "/api/call-sheet", ...(p.token ? [`/my/${p.token}`] : [])];
    return { cookie: `${SESSION_COOKIE}=${makeSessionToken(p.id)}`, pages };
  });

  const times: Record<string, number[]> = {};
  const errors: Record<string, number> = {};
  const started = Date.now();
  for (let round = 1; round <= rounds; round++) {
    await Promise.all(
      visitors.map(async (v, i) => {
        const page = v.pages[(i + round) % v.pages.length];
        const key = page.startsWith("/my/") ? "/my/…" : page;
        const t = Date.now();
        try {
          const res = await fetch(new URL(page, base), { headers: { cookie: v.cookie }, redirect: "manual", signal: AbortSignal.timeout(60_000) });
          await res.arrayBuffer();
          if (res.status >= 400) errors[`${key} ${res.status}`] = (errors[`${key} ${res.status}`] ?? 0) + 1;
        } catch (e) {
          const why = e instanceof Error ? e.name : "error";
          errors[`${key} ${why}`] = (errors[`${key} ${why}`] ?? 0) + 1;
        }
        (times[key] ??= []).push(Date.now() - t);
      }),
    );
    console.log(`Round ${round} of ${rounds} done`);
  }

  const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor((xs.length * p) / 100))];
  console.log(`\n${users} people at once, ${rounds} rounds, ${((Date.now() - started) / 1000).toFixed(1)} s in all\n`);
  console.log("Page".padEnd(18), "Loads".padStart(6), "Typical".padStart(9), "Slowest 5%".padStart(11), "Slowest".padStart(9));
  for (const [page, xs] of Object.entries(times).sort())
    console.log(page.padEnd(18), String(xs.length).padStart(6), `${pct(xs, 50)} ms`.padStart(9), `${pct(xs, 95)} ms`.padStart(11), `${Math.max(...xs)} ms`.padStart(9));
  const failed = Object.entries(errors);
  console.log(failed.length ? `\nErrors:\n${failed.map(([k, n]) => `  ${k}: ${n}`).join("\n")}` : "\nNo errors.");
  process.exit(failed.length ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
