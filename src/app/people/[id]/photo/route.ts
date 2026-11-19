import { cookies } from "next/headers";
import { getPhoto, personByScheduleToken } from "@/lib/data";
import { LINK_COOKIE } from "@/lib/session-token";
import { sessionPerson } from "@/lib/session";

/**
 * Staff photos are for staff (2026-10-22): someone signed in, or a crew member's My schedule link.
 * The sign-in has to be a current one (not signed out everywhere, not disabled), and the link's
 * person still on staff (security review, 2026-11-18).
 */
async function allowed() {
  if (await sessionPerson()) return true;
  const link = (await cookies()).get(LINK_COOKIE)?.value;
  const person = link ? await personByScheduleToken(link) : null;
  return !!person?.active && !person.removedAt;
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await allowed())) return new Response("Sign in first.", { status: 401 });
  const { id } = await params;
  const photo = await getPhoto(Number(id));
  if (!photo) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(photo.data), {
    headers: {
      "Content-Type": photo.contentType,
      // Links carry ?v=<updated time>, so a new photo gets a new URL.
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
