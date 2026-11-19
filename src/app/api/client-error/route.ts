import { z } from "zod";
import { logError } from "@/lib/errors";
import { allowHit, clientIp } from "@/lib/rate-limit";
import { currentPerson } from "@/lib/session";

const input = z.object({
  message: z.string().max(2000),
  path: z.string().max(500).optional(),
  digest: z.string().max(100).optional(),
});

/**
 * Errors in people's browsers, sent by the error pages (2026-10-25) so they show under
 * Admin settings › Errors. Anyone can send one (the sign-in page can break too), so each
 * address may send at most 20 an hour, and at most 300 an hour come in altogether, so
 * nobody can bury the Errors page (security review, 2026-11-18).
 */
export async function POST(req: Request) {
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  if (!(await allowHit(`client-error:${await clientIp()}`, 20, 3600))) return new Response(null, { status: 429 });
  if (!(await allowHit("client-error:all", 300, 3600))) return new Response(null, { status: 429 });
  const { message, path, digest } = parsed.data;
  // An error with a code came from the server, which already saved it.
  if (digest) return new Response(null, { status: 204 });
  const person = await currentPerson().catch(() => null);
  await logError({ source: "browser", message, path: path?.replace(/\/my\/[0-9a-f]{32}/, "/my/…"), personId: person?.id ?? null });
  return new Response(null, { status: 204 });
}
