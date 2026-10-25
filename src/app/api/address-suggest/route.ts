import { allowHit } from "@/lib/rate-limit";
import { isAdmin, viewer } from "@/lib/permissions";
import { suggestAddresses } from "@/lib/geo";
import { autoClockOut, weatherPlace } from "@/lib/settings";

/**
 * Suggestions as an administrator types (?q=): addresses for Admin settings ›
 * Auto Clock-Out, or cities (?kind=city) for the weather's place.
 */
export async function GET(req: Request) {
  const me = await viewer();
  if (!isAdmin(me)) return Response.json([], { status: 403 });
  // The free address lookup asks for fair use: at most 60 lookups a minute per admin (2026-10-25).
  if (!(await allowHit(`address:${me!.id}`, 60, 60))) return Response.json([], { status: 429 });
  const params = new URL(req.url).searchParams;
  const q = params.get("q") ?? "";
  const cities = params.get("kind") === "city";
  // Matches near the places already added (or the department's weather spot) come first.
  const [{ places }, weather] = await Promise.all([autoClockOut(), weatherPlace()]);
  const near = cities ? weather : (places[0] ?? weather);
  return Response.json(await suggestAddresses(q.slice(0, 200), near, { cities }));
}
