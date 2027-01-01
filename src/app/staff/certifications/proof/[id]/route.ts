import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { personCertifications } from "@/db/schema";
import { requirePeopleHere } from "@/lib/department";
import { atLeast, viewer } from "@/lib/permissions";

/**
 * A certification's photo or PDF, for schedulers, administrators and the person it belongs to, all in the
 * same department (security review, 2027-01-01: this route had no department check, so a scheduler or
 * administrator in one department could read anyone's proof file, a photo or PDF, by trying ids).
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await viewer();
  if (!me) return new Response("Sign in first.", { status: 401 });
  const { id } = await params;
  const db = await getDb();
  const [row] = await db
    .select({
      personId: personCertifications.personId,
      name: personCertifications.proofName,
      type: personCertifications.proofType,
      data: personCertifications.proof,
    })
    .from(personCertifications)
    .where(eq(personCertifications.id, Number(id) || 0));
  if (!row?.data || (row.personId !== me.id && !atLeast(me, "scheduler"))) return new Response("Not found", { status: 404 });
  try {
    await requirePeopleHere(row.personId);
  } catch {
    return new Response("Not found", { status: 404 });
  }
  return new Response(Buffer.from(row.data), {
    headers: {
      "Content-Type": row.type ?? "application/octet-stream",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(row.name ?? "certification")}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
