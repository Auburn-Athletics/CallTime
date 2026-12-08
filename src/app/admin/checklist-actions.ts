"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { positionChecklists, positions } from "@/db/schema";
import { audit } from "@/lib/audit";
import { guessPosition, guessVariant } from "@/lib/checklist-match";
import { readChecklistFile } from "@/lib/checklist-read";
import type { ChecklistSection, ChecklistVariant } from "@/lib/checklist-types";
import { inDepartment, requireHere } from "@/lib/department";
import { requireRole } from "@/lib/permissions";

// Admin settings › Position Checklists (Jake, 2026-12-08): upload a PDF or Word file, check what was read, then approve it.

export type ChecklistPreview = {
  /** Where this one sits in the upload. */
  id: string;
  fileName: string;
  error?: string;
  title: string;
  sections: ChecklistSection[];
  warnings: string[];
  positionId: number | null;
  variant: ChecklistVariant;
};
export type PreviewResult = { error?: string; previews?: ChecklistPreview[] } | null;
export type SaveResult = { error?: string; ok?: string } | null;

const MAX_FILES = 24;

/** Reads the files; saves nothing. */
export async function previewChecklists(_prev: PreviewResult, form: FormData): Promise<PreviewResult> {
  await requireRole("admin");
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { error: "Choose at least one PDF or Word file." };
  if (files.length > MAX_FILES) return { error: `Upload up to ${MAX_FILES} files at a time.` };
  const db = await getDb();
  const list = await db
    .select({ id: positions.id, name: positions.name })
    .from(positions)
    .where(await inDepartment(positions.departmentId));
  const previews: ChecklistPreview[] = [];
  for (const [n, file] of files.entries()) {
    const read = await readChecklistFile(file.name, new Uint8Array(await file.arrayBuffer()));
    const title = read.parsed?.title ?? file.name;
    previews.push({
      id: `f${n}`,
      fileName: file.name,
      error: read.error,
      title,
      sections: read.parsed?.sections ?? [],
      warnings: read.parsed?.warnings ?? [],
      positionId: read.parsed ? guessPosition(file.name, title, list) : null,
      variant: guessVariant(file.name),
    });
  }
  return { previews };
}

const itemSchema = z.object({
  text: z.string().trim().min(1).max(600),
  hint: z.string().max(80).optional(),
  level: z.number().int().min(0).max(2),
  check: z.boolean(),
});
const sectionSchema = z.object({ heading: z.string().max(120), notes: z.boolean().optional(), items: z.array(itemSchema).max(200) });
const entrySchema = z.object({
  fileName: z.string().max(200),
  title: z.string().trim().min(1).max(160),
  positionId: z.number().int().positive(),
  variant: z.enum(["any", "linear", "digital"]),
  sections: z.array(sectionSchema).min(1).max(30),
});

/** Saves the approved checklists, replacing the one already there for the same position and show type. */
export async function saveChecklists(entries: unknown): Promise<SaveResult> {
  const me = await requireRole("admin");
  const parsed = z.array(entrySchema).min(1).max(MAX_FILES).safeParse(entries);
  if (!parsed.success) return { error: "Some of the checklists aren't complete. Pick a position for each one you approve." };
  const seen = new Set<string>();
  for (const e of parsed.data) {
    const key = `${e.positionId}:${e.variant}`;
    if (seen.has(key)) return { error: "Two of these files are for the same position and show type. Approve only one of them." };
    seen.add(key);
    await requireHere(positions, e.positionId);
  }
  const db = await getDb();
  const names = new Map(
    (
      await db
        .select({ id: positions.id, name: positions.name })
        .from(positions)
        .where(
          inArray(
            positions.id,
            parsed.data.map((e) => e.positionId),
          ),
        )
    ).map((p) => [p.id, p.name]),
  );
  for (const e of parsed.data) {
    const sections = JSON.stringify(e.sections);
    await db
      .insert(positionChecklists)
      .values({ positionId: e.positionId, variant: e.variant, title: e.title, sourceName: e.fileName, sections, updatedById: me.id })
      .onConflictDoUpdate({
        target: [positionChecklists.positionId, positionChecklists.variant],
        set: { title: e.title, sourceName: e.fileName, sections, updatedAt: new Date().toISOString(), updatedById: me.id },
      });
    await audit(
      "settings.checklist",
      `Uploaded the ${names.get(e.positionId) ?? "position"} checklist (${e.variant === "any" ? "all show types" : e.variant}).`,
    );
  }
  revalidatePath("/admin");
  revalidatePath("/", "layout");
  return { ok: `Saved ${parsed.data.length} checklist${parsed.data.length === 1 ? "" : "s"}.` };
}

export async function deleteChecklist(form: FormData) {
  await requireRole("admin");
  const id = Number(form.get("id"));
  if (!Number.isInteger(id)) return;
  const db = await getDb();
  const [gone] = await db
    .delete(positionChecklists)
    .where(and(eq(positionChecklists.id, id), await inDepartment(positionChecklists.departmentId)))
    .returning({ title: positionChecklists.title });
  if (gone) await audit("settings.checklist", `Removed the checklist “${gone.title}”.`);
  revalidatePath("/admin");
  revalidatePath("/", "layout");
}
