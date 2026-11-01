import "server-only";
import { and, asc, eq, gte, isNull, lt, lte, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { inDepartment } from "@/lib/department";
import { certifications, people, personCertifications, personPositions, positionCertifications, positions } from "@/db/schema";
import { certDate, certStatus, warnDays, type CertStatus } from "@/lib/cert-rules";
import { notify, notifyAdmins } from "@/lib/notify";
import { addDays, nowLocal } from "@/lib/time";

/**
 * Certifications (Jake, 2026-10-21): licenses and trainings that expire, like an FAA
 * drone license. Administrators set which positions need which (Staff › Certifications);
 * people without a current one aren't offered those positions (worksAt), and they and the
 * administrators are warned warnDays() days before one expires and again when it does.
 */

const long = certDate;

/** Every certification, the positions that require it, and how many people have it. */
export async function listCertifications() {
  const db = await getDb();
  const [certs, required, held] = await Promise.all([
    db
      .select()
      .from(certifications)
      .where(await inDepartment(certifications.departmentId))
      .orderBy(sql`lower(${certifications.name})`),
    db.select().from(positionCertifications),
    db.select({ certificationId: personCertifications.certificationId }).from(personCertifications),
  ]);
  return certs.map((c) => ({
    ...c,
    positionIds: required.filter((r) => r.certificationId === c.id).map((r) => r.positionId),
    holders: held.filter((h) => h.certificationId === c.id).length,
  }));
}
export type CertificationRow = Awaited<ReturnType<typeof listCertifications>>[number];

/** One person's certifications (without the proof file itself), by name. */
export async function certsOfPerson(personId: number) {
  const db = await getDb();
  return db
    .select({
      id: personCertifications.id,
      certificationId: personCertifications.certificationId,
      name: certifications.name,
      validMonths: certifications.validMonths,
      earnedOn: personCertifications.earnedOn,
      expiresOn: personCertifications.expiresOn,
      note: personCertifications.note,
      proofName: personCertifications.proofName,
    })
    .from(personCertifications)
    .innerJoin(certifications, eq(certifications.id, personCertifications.certificationId))
    .where(eq(personCertifications.personId, personId))
    .orderBy(sql`lower(${certifications.name})`);
}
export type PersonCertRow = Awaited<ReturnType<typeof certsOfPerson>>[number];

/** The certifications this person's positions require that they don't have at all. */
export async function missingCertsOf(personId: number) {
  const db = await getDb();
  const rows = await db
    .selectDistinct({ id: certifications.id, name: certifications.name, position: positions.name })
    .from(personPositions)
    .innerJoin(positionCertifications, eq(positionCertifications.positionId, personPositions.positionId))
    .innerJoin(certifications, eq(certifications.id, positionCertifications.certificationId))
    .innerJoin(positions, eq(positions.id, personPositions.positionId))
    .leftJoin(
      personCertifications,
      and(eq(personCertifications.personId, personPositions.personId), eq(personCertifications.certificationId, certifications.id)),
    )
    .where(and(eq(personPositions.personId, personId), isNull(personCertifications.id)))
    .orderBy(asc(certifications.name), asc(positions.name));
  const byCert = new Map<number, { id: number; name: string; positions: string[] }>();
  for (const r of rows) byCert.set(r.id, { id: r.id, name: r.name, positions: [...(byCert.get(r.id)?.positions ?? []), r.position] });
  return [...byCert.values()];
}

export type TrackerRow = {
  personId: number;
  personName: string;
  certificationId: number;
  certName: string;
  expiresOn: string | null;
  status: CertStatus;
  /** Their positions that need it. */
  positions: string[];
};

/**
 * Staff › Certifications: who needs attention on `day`. Certifications that have expired or
 * expire within `withinDays`, and people approved for a position that needs one they don't have.
 */
export async function certTracker(day: string, withinDays = 60): Promise<TrackerRow[]> {
  const db = await getDb();
  const active = and(eq(people.active, true), eq(people.approved, true), isNull(people.removedAt));
  const [held, needs] = await Promise.all([
    db
      .select({
        personId: people.id,
        personName: people.name,
        certificationId: certifications.id,
        certName: certifications.name,
        expiresOn: personCertifications.expiresOn,
      })
      .from(personCertifications)
      .innerJoin(people, eq(people.id, personCertifications.personId))
      .innerJoin(certifications, eq(certifications.id, personCertifications.certificationId))
      .where(and(active, lte(personCertifications.expiresOn, addDays(day, withinDays)), await inDepartment(certifications.departmentId))),
    db
      .select({
        personId: people.id,
        personName: people.name,
        certificationId: certifications.id,
        certName: certifications.name,
        position: positions.name,
      })
      .from(personPositions)
      .innerJoin(people, eq(people.id, personPositions.personId))
      .innerJoin(positions, eq(positions.id, personPositions.positionId))
      .innerJoin(positionCertifications, eq(positionCertifications.positionId, personPositions.positionId))
      .innerJoin(certifications, eq(certifications.id, positionCertifications.certificationId))
      .where(and(active, await inDepartment(certifications.departmentId))),
  ]);
  const key = (r: { personId: number; certificationId: number }) => `${r.personId}:${r.certificationId}`;
  const positionsFor = new Map<string, string[]>();
  for (const n of needs) positionsFor.set(key(n), [...(positionsFor.get(key(n)) ?? []), n.position]);
  const has = new Set(
    (
      await db.select({ personId: personCertifications.personId, certificationId: personCertifications.certificationId }).from(personCertifications)
    ).map(key),
  );
  const rows: TrackerRow[] = held.map((h) => ({ ...h, status: certStatus(h.expiresOn, day), positions: positionsFor.get(key(h)) ?? [] }));
  const seen = new Set<string>();
  for (const n of needs) {
    if (has.has(key(n)) || seen.has(key(n))) continue;
    seen.add(key(n));
    rows.push({ ...n, expiresOn: null, status: "missing", positions: positionsFor.get(key(n)) ?? [] });
  }
  const order: Record<CertStatus, number> = { expired: 0, missing: 1, soon: 2, current: 3 };
  return rows.sort(
    (a, b) => order[a.status] - order[b.status] || (a.expiresOn ?? "").localeCompare(b.expiresOn ?? "") || a.personName.localeCompare(b.personName),
  );
}

/**
 * The Week Ahead: certifications that expire in [from, to), and ones already expired that a
 * person's positions still need (they can't be scheduled in those positions until renewed).
 */
export async function certsNeedingRenewal(from: string, to: string) {
  const rows = await certTracker(from, Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) - 1));
  return rows.filter((r) => (r.status === "expired" && r.positions.length > 0) || (r.expiresOn != null && r.expiresOn >= from && r.expiresOn < to));
}

/** Hour of the day (department time) from which warnings go out, so nobody's emailed at midnight. */
const SEND_FROM_HOUR = 8;
/** Expired longer ago than this when first noticed (an old card typed in), no "expired" alert. */
const STALE_DAYS = 7;

/**
 * Warns people warnDays() days before a certification expires and again on the day after it does,
 * once each; administrators get one email listing them all. Runs with the reminders.
 */
export async function sendCertReminders(now = nowLocal()) {
  if (Number(now.slice(11, 13)) < SEND_FROM_HOUR) return 0;
  const day = now.slice(0, 10);
  const db = await getDb();
  const due = await db
    .select({
      id: personCertifications.id,
      personId: people.id,
      firstName: people.firstName,
      name: people.name,
      certName: certifications.name,
      expiresOn: personCertifications.expiresOn,
      warnedAt: personCertifications.warnedAt,
    })
    .from(personCertifications)
    .innerJoin(people, eq(people.id, personCertifications.personId))
    .innerJoin(certifications, eq(certifications.id, personCertifications.certificationId))
    .where(
      and(
        eq(people.active, true),
        eq(people.approved, true),
        isNull(people.removedAt),
        or(
          and(
            isNull(personCertifications.warnedAt),
            gte(personCertifications.expiresOn, day),
            lte(personCertifications.expiresOn, addDays(day, warnDays())),
          ),
          and(isNull(personCertifications.expiredNoticeAt), lt(personCertifications.expiresOn, day)),
        ),
      ),
    );
  const lines: { text: string; heading: string }[] = [];
  for (const c of due) {
    const expired = c.expiresOn! < day;
    // Claimed first, so two runs at once don't both send it.
    const [claimed] = await db
      .update(personCertifications)
      .set(expired ? { expiredNoticeAt: now, warnedAt: c.warnedAt ?? now } : { warnedAt: now })
      .where(and(eq(personCertifications.id, c.id), expired ? isNull(personCertifications.expiredNoticeAt) : isNull(personCertifications.warnedAt)))
      .returning({ id: personCertifications.id });
    if (!claimed || (expired && c.expiresOn! < addDays(day, -STALE_DAYS))) continue;
    const when = expired ? `expired on ${long(c.expiresOn!)}` : `expires on ${long(c.expiresOn!)}`;
    await notify(c.personId, "cert_expiring", {
      subject: `Your ${c.certName} ${expired ? "has expired" : "expires soon"}`,
      text: `Your ${c.certName} ${when}. ${expired ? "Until it's renewed you won't be scheduled in positions that need it." : "Renew it so you can keep working the positions that need it."} Send the new one to an administrator when you have it.`,
      path: "/profile#certifications",
    });
    lines.push({ text: `${c.name}: ${c.certName} ${when}`, heading: `${c.name}'s ${c.certName} ${expired ? "has expired" : "expires soon"}` });
  }
  if (lines.length)
    await notifyAdmins("cert_expiring_admin", {
      subject: lines.length === 1 ? lines[0].heading : `${lines.length} certifications need renewing`,
      text: lines.map((l) => l.text).join("\n"),
      path: "/staff/certifications",
    });
  return lines.length;
}
