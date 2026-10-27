import { cookies } from "next/headers";
import { getPhoto, personByScheduleToken } from "@/lib/data";
import { LINK_COOKIE, readSessionToken, SESSION_COOKIE } from "@/lib/session-token";

/** Staff photos are for staff (2026-10-22): someone signed in, or a crew member's My schedule link. */
async function allowed() {
  const jar = await cookies();
  if (readSessionToken(jar.get(SESSION_COOKIE)?.value)) return true;
  const link = jar.get(LINK_COOKIE)?.value;
  const person = link ? await personByScheduleToken(link) : null;
  return !!person?.active;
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
