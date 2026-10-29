import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { it, vi } from "vitest";
import { seedDepartment } from "./harness";

// Not committed: runs Matchup Preview against saved copies of the real feeds in /var/tmp/espn.
const DIR = "/var/tmp/espn";
const key = (u: string) => createHash("sha1").update(u).digest("hex");
it("live", async () => {
  await seedDepartment();
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const u = String(input);
    const f = `${DIR}/${key(u)}.json`;
    if (existsSync(f)) return new Response(readFileSync(f), { status: 200 });
    appendFileSync(`${DIR}/missing.txt`, u + "\n");
    return new Response("", { status: 404 });
  });
  const { loadMatchup } = await import("@/lib/matchup");
  const r = await loadMatchup({ title: process.env.T!, sport: process.env.S!, showTypeName: null, startsAt: `${process.env.D} 18:00:00` });
  console.log("RESULT", JSON.stringify(r, null, 1));
}, 60_000);
