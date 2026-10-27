import "server-only";
import { sql } from "drizzle-orm";
import { headers } from "next/headers";
import { getDb } from "@/db";

/**
 * Rate limits (Jake, 2026-10-25): at most `limit` hits per `key` in a window of `seconds`.
 * The counts live in the database (rate_limits), because Vercel runs several server copies
 * and restarts them often, so a count kept in memory would start over. Counting is one
 * statement, so hits sent all at once still stop at the limit. If the database can't be
 * reached the hit is allowed: a limit must never lock people out of the app.
 */
export async function allowHit(key: string, limit: number, seconds: number): Promise<boolean> {
  try {
    const db = await getDb();
    const result = (await db.execute(sql`
      insert into rate_limits (key, window_start, hits) values (${key}, now(), 1)
      on conflict (key) do update set
        hits = case when rate_limits.window_start < now() - make_interval(secs => ${seconds}) then 1 else rate_limits.hits + 1 end,
        window_start = case when rate_limits.window_start < now() - make_interval(secs => ${seconds}) then now() else rate_limits.window_start end
      returning hits`)) as unknown as { rows: { hits: number }[] };
    // Now and then, old counters are cleared out.
    if (Math.random() < 0.02) await db.execute(sql`delete from rate_limits where window_start < now() - interval '2 days'`);
    return Number(result.rows[0]?.hits ?? 0) <= limit;
  } catch (error) {
    console.error("Rate limit check failed:", error);
    return true;
  }
}

/** The address a request came from (Vercel puts it first in x-forwarded-for). */
export async function clientIp(): Promise<string> {
  try {
    const h = await headers();
    return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  } catch {
    return "unknown";
  }
}

/** allowHit for the address the request came from. With no address known (tests, local runs) it's allowed. */
export async function allowFromAddress(scope: string, limit: number, seconds: number): Promise<boolean> {
  const ip = await clientIp();
  return ip === "unknown" || allowHit(`${scope}:${ip}`, limit, seconds);
}
