import { isAdmin, viewer } from "@/lib/permissions";
import { suggestAddresses } from "@/lib/geo";
import { autoClockOut, weatherPlace } from "@/lib/settings";

/**
 * Suggestions as an administrator types (?q=): addresses for Admin settings ›
 * Auto Clock-Out, or cities (?kind=city) for the weather's place.
 */
export async function GET(req: Request) {
  if (!isAdmin(await viewer())) return Response.json([], { status: 403 });
  const params = new URL(req.url).searchParams;
  const q = params.get("q") ?? "";
  const cities = params.get("kind") === "city";
  // Matches near the places already added (or the department's weather spot) come first.
  const [{ places }, weather] = await Promise.all([autoClockOut(), weatherPlace()]);
  const near = cities ? weather : (places[0] ?? weather);
  return Response.json(await suggestAddresses(q.slice(0, 200), near, { cities }));
}
