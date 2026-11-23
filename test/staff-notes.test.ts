import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { form, seedDepartment, signInAs } from "./harness";

// Private staff notes (Jake, 2026-11-20): Staff › Employees has a Notes box with a Save button next to each person.
// Only schedulers and administrators can read or save them; employees never get them, whatever asks.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let notes: typeof import("@/lib/data/staff-notes");
let permissions: typeof import("@/lib/permissions");

const save = (personId: number, body: string) => actions.saveStaffNote(null, form({ personId, body }));
const notesSeenBy = async (personId: number) => {
  await signInAs(personId);
  return notes.staffNotesFor(await permissions.viewer(), [d.ann.id, d.ben.id]);
};
const auditOf = async () => (await d.db.select().from(d.s.auditLog).where(eq(d.s.auditLog.action, "person.notes"))).map((a) => a.summary);

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  notes = await import("@/lib/data/staff-notes");
  permissions = await import("@/lib/permissions");
});

describe("private staff notes", () => {
  it("a scheduler saves a note, and schedulers and administrators see it", async () => {
    await signInAs(d.sched.id);
    expect(await save(d.ann.id, "  Great on camera 2.\r\nWants more director shifts.  ")).toEqual({
      ok: "Saved",
      body: "Great on camera 2.\nWants more director shifts.",
    });
    expect((await notesSeenBy(d.sched.id)).get(d.ann.id)).toMatchObject({
      body: "Great on camera 2.\nWants more director shifts.",
      updatedByName: "Sam Tester",
    });
    expect((await notesSeenBy(d.admin.id)).get(d.ann.id)?.body).toBe("Great on camera 2.\nWants more director shifts.");
    expect((await notesSeenBy(d.admin.id)).has(d.ben.id)).toBe(false);
  });

  it("employees can't read them, even their own, and can't save one", async () => {
    expect((await notesSeenBy(d.ann.id)).size).toBe(0);
    expect((await notesSeenBy(d.ben.id)).size).toBe(0);
    expect(await notes.staffNotesFor(null, [d.ann.id])).toEqual(new Map());
    await signInAs(d.ben.id);
    await expect(save(d.ann.id, "hi")).rejects.toThrow(/permission/);
    await signInAs(null);
    await expect(save(d.ann.id, "hi")).rejects.toThrow(/permission/);
    expect((await notesSeenBy(d.admin.id)).get(d.ann.id)?.body).toBe("Great on camera 2.\nWants more director shifts.");
  });

  it("saving again replaces the note; an empty box deletes it", async () => {
    await signInAs(d.admin.id);
    await save(d.ann.id, "Moved to Director.");
    expect((await notesSeenBy(d.sched.id)).get(d.ann.id)).toMatchObject({ body: "Moved to Director.", updatedByName: "Ada Tester" });
    expect(await d.db.select().from(d.s.staffNotes).where(eq(d.s.staffNotes.personId, d.ann.id))).toHaveLength(1);
    await signInAs(d.admin.id);
    expect(await save(d.ann.id, "   ")).toEqual({ ok: "Saved", body: "" });
    expect((await notesSeenBy(d.sched.id)).has(d.ann.id)).toBe(false);
  });

  it("the activity log says who changed notes, never what they say", async () => {
    const log = await auditOf();
    expect(log).toEqual(["Updated Ann Tester's staff notes.", "Updated Ann Tester's staff notes.", "Cleared Ann Tester's staff notes."]);
  });

  it("turns away a note that's too long", async () => {
    await signInAs(d.sched.id);
    expect((await save(d.ben.id, "x".repeat(notes.MAX_STAFF_NOTE + 1))).error).toMatch(/up to 2,000 characters/);
    expect((await notesSeenBy(d.sched.id)).has(d.ben.id)).toBe(false);
  });

  it("deleting a person erases their notes", async () => {
    const [cy] = await d.db
      .insert(d.s.people)
      .values({ firstName: "Cy", lastName: "Tester", email: "cy@example.edu", type: "student", active: false })
      .returning();
    await signInAs(d.sched.id);
    await save(cy.id, "Leaving in May.");
    await signInAs(d.admin.id);
    await actions.deletePerson(form({ id: cy.id })).catch(() => {});
    expect(await d.db.select().from(d.s.staffNotes).where(eq(d.s.staffNotes.personId, cy.id))).toEqual([]);
    await signInAs(d.sched.id);
    expect((await save(cy.id, "again")).error).toMatch(/isn't on Staff/);
  });
});
