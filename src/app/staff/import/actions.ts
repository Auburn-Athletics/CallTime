"use server";

import { currentDepartmentId, inDepartment, tagTransaction } from "@/lib/department";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { people, personPositions, personPositionShowTypes, positions, showTypes, staffNotes, type PersonType } from "@/db/schema";
import { audit } from "@/lib/audit";
import { startingHourly } from "@/lib/pay";
import { requireRole } from "@/lib/permissions";
import { employeeTypeFor, employeeTypeList, typeLabel } from "@/lib/employee-types";
import { listCell, MAX_IMPORT_BYTES, nameKey, parseDay, parseGraduation, parseType, readStaffFile, splitName } from "@/lib/staff-import";
import { nowLocal, today } from "@/lib/time";
import { birthdayOf, birthdayWithoutYear } from "@/lib/people";
import { MAX_STAFF_NOTE } from "@/lib/data/staff-notes";

export type ImportNote = { line: number; name: string; message: string };
export type ImportResult = {
  error?: string;
  /** Set when the import ran; otherwise this is the check before it. */
  done?: boolean;
  file?: string;
  adding: number;
  updating: number;
  problems: ImportNote[];
  warnings: ImportNote[];
  sample: { line: number; name: string; email: string; type: string; action: "Add" | "Update" | "Add for approval" }[];
  /** New people coming in waiting for approval (no positions or expected graduation yet). */
  pending?: number;
} | null;

const MAX_BYTES = MAX_IMPORT_BYTES; // 2 MB (security review, 2026-11-18)
const MAX_ROWS = 2000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Person = {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  type?: PersonType;
  employeeTypeId?: number;
  bannerId?: string | null;
  birthday?: string | null;
  graduationDate?: string | null;
  joinedOn?: string;
  approved?: boolean;
};

/**
 * Staff › Import: reads a CSV or Excel staff list. Without "confirm" it only
 * checks the file and says what would happen; with it, it adds the new people
 * and fills in the columns given for people already here (matched by email).
 * Rows with problems are skipped either way.
 */
export async function importStaff(prev: ImportResult, form: FormData): Promise<ImportResult> {
  // Anything unexpected comes back as a message in the pop-up instead of an error page.
  try {
    return await checkOrImport(prev, form);
  } catch (e) {
    console.error("Staff import failed", e);
    const why = e instanceof Error ? e.message : String(e);
    return {
      adding: 0,
      updating: 0,
      problems: [],
      warnings: [],
      sample: [],
      error: `Something went wrong reading that file (${why}). Send it to Claude to look at.`,
    };
  }
}

async function checkOrImport(_prev: ImportResult, form: FormData): Promise<ImportResult> {
  await requireRole("admin");
  const empty = { adding: 0, updating: 0, problems: [], warnings: [], sample: [] };
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return { ...empty, error: "Choose a .xlsx or .csv file." };
  if (file.size > MAX_BYTES) return { ...empty, error: "That file is over 2 MB. Split it into smaller files." };
  const read = await readStaffFile(file);
  if ("error" in read) return { ...empty, error: read.error };
  if (!read.rows.length) return { ...empty, error: "The file has a header row but no people under it." };
  if (read.rows.length > MAX_ROWS) return { ...empty, error: `That's ${read.rows.length} rows. Import up to ${MAX_ROWS} at a time.` };
  const hasName = read.columns.includes("name") || (read.columns.includes("firstName") && read.columns.includes("lastName"));
  if (!hasName || !read.columns.includes("email"))
    return { ...empty, error: "The file needs First name, Last name and Email columns (or one Name column with Email)." };

  const db = await getDb();
  const [existing, allPositions, allShowTypes, approvals] = await Promise.all([
    db.select({ id: people.id, email: people.email, type: people.type, graduationDate: people.graduationDate }).from(people),
    db
      .select()
      .from(positions)
      .where(await inDepartment(positions.departmentId)),
    db
      .select()
      .from(showTypes)
      .where(await inDepartment(showTypes.departmentId)),
    db.select({ personId: personPositions.personId }).from(personPositions),
  ]);
  const hasPosition = new Set(approvals.map((a) => a.personId));
  const byEmail = new Map(existing.filter((p) => p.email).map((p) => [p.email!.toLowerCase(), p]));
  const positionByName = new Map(allPositions.map((p) => [nameKey(p.name), p]));
  const showTypeByName = new Map(allShowTypes.map((t) => [nameKey(t.name), t]));

  const problems: ImportNote[] = [];
  const warnings: ImportNote[] = [];
  const seen = new Set<string>();
  // note: the Notes column, saved as their private staff notes; a blank cell leaves notes already here alone.
  const plan: { line: number; person: Person; existingId?: number; positionIds: number[]; showTypeIds: number[]; note?: string }[] = [];

  for (const { line, cells } of read.rows) {
    const split = typeof cells.name === "string" ? splitName(cells.name) : { firstName: "", lastName: "" };
    const firstName = String(cells.firstName ?? split.firstName).trim();
    const lastName = String(cells.lastName ?? split.lastName).trim();
    const label = `${firstName} ${lastName}`.trim() || `Row ${line}`;
    const fail = (message: string) => problems.push({ line, name: label, message });
    const warn = (message: string) => warnings.push({ line, name: label, message });

    const email = String(cells.email ?? "")
      .trim()
      .toLowerCase();
    if (!firstName || !lastName) {
      fail("Needs a first and last name.");
      continue;
    }
    if (!EMAIL.test(email)) {
      fail(email ? `"${email}" isn't an email address.` : "Needs an email (they sign in with it).");
      continue;
    }
    if (seen.has(email)) {
      fail(`${email} is listed twice in the file.`);
      continue;
    }
    seen.add(email);
    const match = byEmail.get(email);

    // The department's own employee type names come first (Staff › Employee Types), then the usual spellings.
    const flat = (v: unknown) =>
      String(v ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
    const named = cells.type != null && cells.type !== "" ? employeeTypeList().find((t) => t.id > 0 && flat(t.name) === flat(cells.type)) : undefined;
    const type = named ? named.worksLike : parseType(cells.type);
    const typeNames = employeeTypeList()
      .map((t) => t.name)
      .join(", ");
    if (type === null) {
      fail(`Status "${cells.type}" should be one of your employee types: ${typeNames}.`);
      continue;
    }
    if (!type && !match) {
      fail(`Needs a Status: ${typeNames}.`);
      continue;
    }
    const kind = type ?? match!.type;

    const bannerRaw = cells.bannerId == null ? undefined : String(cells.bannerId).replace(/\D/g, "");
    if (bannerRaw !== undefined && bannerRaw.length !== 9) {
      fail(`Banner ID "${cells.bannerId}" should be 9 digits.`);
      continue;
    }
    // Month and day only: "5/17", or a full date whose year is dropped (security review, 2026-11-18).
    const monthDay = typeof cells.birthday === "string" ? cells.birthday.trim().match(/^(\d{1,2})[/.-](\d{1,2})$/) : null;
    const birthDate = monthDay ? birthdayOf(monthDay[1], monthDay[2]) : parseDay(cells.birthday);
    const birthday = birthDate ? birthdayWithoutYear(birthDate) : birthDate;
    if (birthday === null) {
      fail(`Couldn't read the birthday "${String(cells.birthday)}". Use a month and day like 5/17.`);
      continue;
    }
    const joinedOn = parseDay(cells.joinedOn);
    if (joinedOn === null) {
      fail(`Couldn't read the join date "${String(cells.joinedOn)}". Use a date like 8/15/2024.`);
      continue;
    }
    const graduation = kind === "student" ? parseGraduation(cells.graduation) : undefined;
    if (graduation === null) warn(`Couldn't read the expected graduation "${String(cells.graduation)}", so it was left blank.`);

    const person: Person = { firstName, lastName, email };
    if (cells.phone != null) person.phone = String(cells.phone);
    if (type) {
      person.type = type;
      const picked = named ?? employeeTypeFor(type);
      if (picked && picked.id > 0) person.employeeTypeId = picked.id;
    }
    // Banner IDs are kept for students and full-time staff; graduation only for students.
    if (bannerRaw !== undefined) {
      if (kind === "tes") warn("TES staff don't have a Banner ID here, so it was left off.");
      else person.bannerId = bannerRaw;
    }
    if (birthday) person.birthday = birthday;
    if (joinedOn) person.joinedOn = joinedOn;
    if (graduation) person.graduationDate = `${graduation}-01`;
    if (kind !== "student" && type && match) person.graduationDate = null;
    if (kind === "tes" && type && match) person.bannerId = null;
    const note = typeof cells.notes === "string" ? cells.notes.trim().slice(0, MAX_STAFF_NOTE) : undefined;

    // Students need an expected graduation and everyone needs a position (Jake, 2026-10-13). New people
    // missing either come in waiting for approval, to finish on their profile and approve.
    const needs: string[] = [];
    if (kind === "student" && !graduation && (!match || (type === "student" && match.type !== "student") || !match.graduationDate))
      needs.push("an expected graduation");
    // Optional details they don't have yet, mentioned so they can be added on the profile.
    const later = match ? [] : ([kind === "student" && !bannerRaw && "a Banner ID"].filter(Boolean) as string[]);

    const pick = <T extends { id: number }>(names: string[], lookup: Map<string, T>, what: string) =>
      names.flatMap((n) => {
        const found = lookup.get(nameKey(n));
        if (!found) warn(`There's no ${what} called "${n}", so it was skipped.`);
        return found ? [found.id] : [];
      });
    const positionIds = pick(listCell(cells.positions), positionByName, "position");
    if (!positionIds.length && !(match && hasPosition.has(match.id))) needs.unshift("positions");
    const pending = !match && needs.length > 0;
    const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
    if (pending) warn(`Waiting for approval: add ${list(needs)} on their profile${later.length ? ` (and ${list(later)})` : ""}, then approve.`);
    else if (needs.length || later.length) warn(`Still needs ${list([...needs, ...later])}. Add it on their profile.`);
    if (pending) person.approved = false;
    plan.push({
      line,
      person,
      existingId: match?.id,
      positionIds,
      showTypeIds: pick(listCell(cells.showTypes), showTypeByName, "show type"),
      note,
    });
  }

  const summary = {
    file: file.name,
    adding: plan.filter((p) => !p.existingId).length,
    updating: plan.filter((p) => p.existingId).length,
    problems,
    // Notes only for rows that will be imported.
    warnings: warnings.filter((w) => !problems.some((p) => p.line === w.line)),
    sample: plan.slice(0, 200).map((p) => ({
      line: p.line,
      name: `${p.person.firstName} ${p.person.lastName}`,
      email: p.person.email,
      type: p.person.type ? typeLabel(p.person.type, p.person.employeeTypeId) : "No change",
      action: p.existingId ? ("Update" as const) : p.person.approved === false ? ("Add for approval" as const) : ("Add" as const),
    })),
    pending: plan.filter((p) => p.person.approved === false).length,
  };
  if (form.get("confirm") !== "1" || !plan.length) return summary;

  const day = today();
  // The whole file goes in together: if one row fails, nothing is half imported.
  const departmentId = await currentDepartmentId();
  const me = await requireRole("admin");
  await db.transaction(async (tx) => {
    await tagTransaction(tx, departmentId); // new people join the department doing the import
    for (const p of plan) {
      let personId = p.existingId;
      if (personId) {
        await tx.update(people).set(p.person).where(eq(people.id, personId));
      } else {
        const [row] = await tx
          .insert(people)
          .values({ ...p.person, type: p.person.type!, joinedOn: p.person.joinedOn ?? day })
          .returning({ id: people.id });
        personId = row.id;
      }
      if (p.note) {
        const by = { updatedById: me.id, updatedByName: `${me.firstName} ${me.lastName}`, updatedAt: nowLocal() };
        await tx
          .insert(staffNotes)
          .values({ departmentId: departmentId ?? 1, personId, body: p.note, ...by })
          .onConflictDoUpdate({ target: [staffNotes.departmentId, staffNotes.personId], set: { body: p.note, ...by } });
      }
      // Positions and show types in the file are added to what they already have.
      if (p.positionIds.length) {
        const kind = p.person.type ?? existing.find((e) => e.id === personId)?.type;
        await tx
          .insert(personPositions)
          .values(
            p.positionIds.map((positionId) => {
              const r = allPositions.find((x) => x.id === positionId)!;
              return r.hourlyOnly
                ? { personId: personId!, positionId, hourlyRateCents: startingHourly(r, kind) }
                : {
                    personId: personId!,
                    positionId,
                    hourlyRateCents: r.hourlyRateCents,
                    vbRateCents: r.vbRateCents,
                    linearRateCents: r.linearRateCents,
                    footballRateCents: r.footballRateCents,
                    wepAvRateCents: r.wepAvRateCents,
                    extraRates: r.extraRates,
                  };
            }),
          )
          .onConflictDoNothing();
      }
      // Show levels: each position in the file on each show type in the file.
      if (p.showTypeIds.length && p.positionIds.length)
        await tx
          .insert(personPositionShowTypes)
          .values(p.positionIds.flatMap((positionId) => p.showTypeIds.map((showTypeId) => ({ personId: personId!, positionId, showTypeId }))))
          .onConflictDoNothing();
    }
  });
  await audit(
    "staff.imported",
    `Imported ${file.name}: added ${summary.adding}, updated ${summary.updating}${summary.pending ? `, ${summary.pending} waiting for approval` : ""}.`,
  );
  revalidatePath("/", "layout");
  return { ...summary, done: true };
}
