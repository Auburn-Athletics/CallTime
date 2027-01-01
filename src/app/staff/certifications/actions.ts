"use server";

import { and, eq, ne, sql } from "drizzle-orm";
import { departmentForNew, requireHere, requirePeopleHere } from "@/lib/department";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { certifications, people, personCertifications, positionCertifications } from "@/db/schema";
import { audit } from "@/lib/audit";
import { expiresFrom, lastsLabel, VALID_MONTHS } from "@/lib/cert-rules";
import { isUniqueViolation } from "@/lib/db-errors";
import { requireRole } from "@/lib/permissions";
import { nowLocal } from "@/lib/time";
import { looksLikeItsType } from "@/lib/uploads";

type Result = { error?: string; ok?: string };

const id = z.coerce.number().int().positive();
const day = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .or(z.literal(""))
  .catch("")
  .transform((v) => v || null);

/** Proof files: a photo or PDF of the card, up to this size. */
const MAX_PROOF_BYTES = 5 * 1024 * 1024;
const PROOF_TYPES = /^(image\/(jpeg|png|heic|heif|webp|gif)|application\/pdf)$/;

const refresh = () => revalidatePath("/", "layout");

/** Staff › Certifications: adds a certification, or changes one (its name, how long it lasts, the positions that need it). */
export async function saveCertification(_prev: Result | null, form: FormData): Promise<Result> {
  await requireRole("admin");
  const certId = id.safeParse(form.get("id")).data;
  await requireHere(certifications, certId);
  const name = String(form.get("name") ?? "").trim();
  if (!name) return { error: "Give the certification a name." };
  if (name.length > 80) return { error: "Keep the name under 80 characters." };
  const months = z.coerce
    .number()
    .int()
    .catch(0)
    .parse(form.get("validMonths") || 0);
  const validMonths = VALID_MONTHS.includes(months) ? months : null;
  const positionIds = [
    ...new Set(
      form
        .getAll("positionIds")
        .map((v) => id.safeParse(v).data)
        .filter((v): v is number => !!v),
    ),
  ];
  const db = await getDb();
  const [taken] = await db
    .select({ id: certifications.id })
    .from(certifications)
    .where(and(sql`lower(${certifications.name}) = ${name.toLowerCase()}`, certId ? ne(certifications.id, certId) : undefined));
  if (taken) return { error: `There's already a certification called ${name}.` };
  const departmentId = await departmentForNew();
  try {
    await db.transaction(async (tx) => {
      let saved = certId;
      if (saved) await tx.update(certifications).set({ name, validMonths }).where(eq(certifications.id, saved));
      else
        [{ id: saved }] = await tx
          .insert(certifications)
          .values({ name, validMonths, createdAt: nowLocal(), departmentId })
          .returning({ id: certifications.id });
      await tx.delete(positionCertifications).where(eq(positionCertifications.certificationId, saved!));
      if (positionIds.length)
        await tx.insert(positionCertifications).values(positionIds.map((positionId) => ({ positionId, certificationId: saved! })));
    });
  } catch (e) {
    if (isUniqueViolation(e)) return { error: `There's already a certification called ${name}.` };
    throw e;
  }
  await audit(
    certId ? "certification.changed" : "certification.added",
    `${certId ? "Changed" : "Added"} the certification ${name} (${lastsLabel(validMonths).toLowerCase()}, required for ${positionIds.length} ${positionIds.length === 1 ? "position" : "positions"}).`,
  );
  refresh();
  return { ok: certId ? "Saved." : `${name} added.` };
}

export async function deleteCertification(form: FormData) {
  await requireRole("admin");
  const certId = id.parse(form.get("id"));
  await requireHere(certifications, certId);
  const db = await getDb();
  const [gone] = await db.delete(certifications).where(eq(certifications.id, certId)).returning();
  if (gone) await audit("certification.deleted", `Deleted the certification ${gone.name} and everyone's records of it.`);
  refresh();
}

/**
 * Adds or renews someone's certification: when they earned it, when it expires (worked out
 * from how long it lasts when left blank), a note, and a photo or PDF of it. A renewal
 * replaces the old dates and turns the expiry warnings back on.
 */
export async function savePersonCert(_prev: Result | null, form: FormData): Promise<Result> {
  await requireRole("admin");
  const personId = id.parse(form.get("personId"));
  const certificationId = id.safeParse(form.get("certificationId")).data;
  if (!certificationId) return { error: "Pick the certification." };
  await requireHere(certifications, certificationId);
  await requirePeopleHere(personId);
  const db = await getDb();
  const [[cert], [person]] = await Promise.all([
    db.select().from(certifications).where(eq(certifications.id, certificationId)),
    db.select({ name: people.name }).from(people).where(eq(people.id, personId)),
  ]);
  if (!cert || !person) return { error: "That certification or person is gone. Refresh the page." };
  const earnedOn = day.parse(form.get("earnedOn"));
  let expiresOn = day.parse(form.get("expiresOn"));
  if (!expiresOn && earnedOn && cert.validMonths) expiresOn = expiresFrom(earnedOn, cert.validMonths);
  if (cert.validMonths && !expiresOn)
    return { error: `Enter when it was earned or when it expires. ${cert.name} lasts ${lastsLabel(cert.validMonths).toLowerCase()}.` };
  if (earnedOn && expiresOn && expiresOn < earnedOn) return { error: "The expiration date is before the date it was earned." };
  const note =
    String(form.get("note") ?? "")
      .trim()
      .slice(0, 300) || null;

  const file = form.get("proof");
  let proof: { proofName: string | null; proofType: string | null; proof: Uint8Array | null } | undefined;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_PROOF_BYTES) return { error: "The photo or PDF must be under 5 MB." };
    if (!PROOF_TYPES.test(file.type)) return { error: "Add a photo (JPEG, PNG, HEIC) or a PDF." };
    const bytes = new Uint8Array(await file.arrayBuffer());
    // Security review (2027-01-01): check the bytes match the claimed type, same as Shared Files
    // (src/lib/uploads.ts); this used to trust the browser's word for it alone.
    if (!looksLikeItsType(file.type, bytes)) return { error: "That doesn't look like a real JPEG, PNG, or PDF file. Save it again and upload that." };
    proof = { proofName: file.name.slice(0, 120), proofType: file.type, proof: bytes };
  } else if (form.get("removeProof") === "on") proof = { proofName: null, proofType: null, proof: null };

  const values = { earnedOn, expiresOn, note, updatedAt: nowLocal(), warnedAt: null, expiredNoticeAt: null, ...proof };
  const [existing] = await db
    .select({ id: personCertifications.id })
    .from(personCertifications)
    .where(and(eq(personCertifications.personId, personId), eq(personCertifications.certificationId, certificationId)));
  if (existing) await db.update(personCertifications).set(values).where(eq(personCertifications.id, existing.id));
  else await db.insert(personCertifications).values({ personId, certificationId, ...values });
  await audit(
    existing ? "certification.renewed" : "certification.recorded",
    `${existing ? "Updated" : "Added"} ${person.name}'s ${cert.name}${expiresOn ? `, good through ${expiresOn}` : ""}.`,
    { personId },
  );
  refresh();
  return { ok: existing ? `${cert.name} updated.` : `${cert.name} added.` };
}

export async function removePersonCert(form: FormData) {
  await requireRole("admin");
  const rowId = id.parse(form.get("id"));
  const db = await getDb();
  const [row] = await db
    .select({ certificationId: personCertifications.certificationId })
    .from(personCertifications)
    .where(eq(personCertifications.id, rowId));
  if (row) await requireHere(certifications, row.certificationId);
  const [gone] = await db.delete(personCertifications).where(eq(personCertifications.id, rowId)).returning({
    personId: personCertifications.personId,
    certificationId: personCertifications.certificationId,
  });
  if (gone) {
    const [[cert], [person]] = await Promise.all([
      db.select({ name: certifications.name }).from(certifications).where(eq(certifications.id, gone.certificationId)),
      db.select({ name: people.name }).from(people).where(eq(people.id, gone.personId)),
    ]);
    await audit("certification.removed", `Removed ${person?.name ?? "someone"}'s ${cert?.name ?? "certification"}.`, { personId: gone.personId });
  }
  refresh();
}
