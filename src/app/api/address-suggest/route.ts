import { isAdmin, viewer } from "@/lib/permissions";
import { suggestAddresses } from "@/lib/geo";
import { autoClockOut } from "@/lib/settings";

/** Address suggestions for Admin settings › Auto Clock-Out as an administrator types (?q=). */
export async function GET(req: Request) {
  if (!isAdmin(await viewer())) return Response.json([], { status: 403 });
  const q = new URL(req.url).searchParams.get("q") ?? "";
  // Matches near the places already added (or the department's weather spot) come first.
  const { places } = await autoClockOut();
  const lat = Number(process.env.WEATHER_LAT) || 32.6025;
  const lng = Number(process.env.WEATHER_LON) || -85.4898;
  return Response.json(await suggestAddresses(q.slice(0, 200), places[0] ?? { lat, lng }));
}
