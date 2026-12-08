import { and, eq } from "drizzle-orm";
import JSZip from "jszip";
import { PDFDocument, StandardFonts, degrees } from "pdf-lib";
import { beforeAll, describe, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";
import { fixText, structure, type Line } from "@/lib/checklist-parse";
import { guessPosition, guessVariant } from "@/lib/checklist-match";
import { checkableItems, itemKey, noteKey } from "@/lib/checklist-types";

// Position Checklists (Jake, 2026-12-08): reading uploaded files, matching them to positions, and ticking items on a shift.

const line = (text: string, y: number, extra: Partial<Line> = {}): Line => ({ text, x: 99, y, size: 12, marker: true, markerX: 81, ...extra });

describe("reading a checklist", () => {
  it("puts right the letters some PDFs get wrong", () => {
    expect(fixText("Rou4ng and Mul4views, ME S4ll Stores")).toBe("Routing and Multiviews, ME Still Stores");
    expect(fixText("ANributes, BoOom Line, aNer game, E%ects")).toBe("Attributes, Bottom Line, after game, Effects");
    expect(fixText("ﬁnal ﬀ")).toBe("final ff");
  });

  it("makes sections, nested lines, wrapped lines and notes boxes", () => {
    const out = structure(
      [
        line("Producer Checklist", 700, { marker: false, x: 63, size: 16 }),
        line("Pre-Game:", 660, { marker: false, x: 72 }),
        line("Print formats for the control room", 640),
        line("Check in with the following people:", 623),
        line("A1 (music cues)", 606, { markerX: 117, x: 135 }),
        line("Director", 589, { markerX: 117, x: 135 }),
        line("Fax headset in control room and with", 572),
        line("announcer boxes.", 555, { marker: false }),
        line("Postgame", 520, { marker: false, x: 72 }),
        line("Lead the debrief", 500),
        line("POSTGAME NOTES:", 470, { marker: false, x: 72 }),
        line("________________", 450, { marker: false, x: 72 }),
      ],
      "file",
    );
    expect(out.title).toBe("Producer Checklist");
    expect(out.sections.map((s) => s.heading)).toEqual(["Pre-Game", "Postgame", "POSTGAME NOTES"]);
    const pre = out.sections[0].items;
    expect(pre.map((i) => [i.text, i.level])).toEqual([
      ["Print formats for the control room", 0],
      ["Check in with the following people:", 0],
      ["A1 (music cues)", 1],
      ["Director", 1],
      ["Fax headset in control room and with announcer boxes.", 0],
    ]);
    expect(out.sections[2].notes).toBe(true);
  });

  it("keeps timing as a hint and leaves out the lines to fill in by hand", () => {
    const out = structure(
      [
        line("A1 GAMEDAY CHECKLIST", 700, { marker: false, x: 170, size: 15 }),
        line("PREGAME:", 660, { marker: false, x: 72, size: 15 }),
        line("Task", 640, { marker: false, x: 77 }),
        line("Cue Cart Confirmed In QLab", 615, { marker: false, x: 77, hint: "4:30 until air" }),
        line("Reviewed Paperwork,", 590, { marker: false, x: 77, hint: "1:30 until air" }),
        line("Asked Necessary Questions", 576, { marker: false, x: 77 }),
        line("On a scale of 1-10, how did it go? ________", 540, { marker: false, x: 72 }),
      ],
      "x",
    );
    expect(out.sections[0].items.map((i) => [i.text, i.hint])).toEqual([
      ["Cue Cart Confirmed In QLab", "4:30 until air"],
      ["Reviewed Paperwork, Asked Necessary Questions", "1:30 until air"],
    ]);
    expect(out.warnings.join(" ")).toMatch(/Left out lines to fill in by hand/);
  });

  it("warns about words that still look wrong, and about a file with nothing to tick", () => {
    expect(structure([line("Checklist", 700, { marker: false }), line("Turn on the ShuQer", 680)], "x").warnings.join(" ")).toMatch(/ShuQer/);
    expect(structure([line("Just a title", 700, { marker: false })], "x").warnings.join(" ")).toMatch(/No lines to tick/);
  });

  it("reads a PDF, ignoring the diagonal watermark spelled one letter at a time", async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const page = pdf.addPage([612, 792]);
    page.drawText("Camera Checklist", { x: 200, y: 740, size: 16, font });
    const rows = ["Camera built?", "Balanced", "Audio levels good"];
    rows.forEach((t, n) => {
      page.drawText("-", { x: 80, y: 700 - n * 18, size: 12, font });
      page.drawText(t, { x: 99, y: 700 - n * 18, size: 12, font });
    });
    // The watermark: one letter per row, in a column between the bullets and the words.
    "https://x".split("").forEach((c, n) => page.drawText(c, { x: 87, y: 691 - n * 17, size: 12, font, rotate: degrees(0) }));
    const { readChecklistFile } = await import("@/lib/checklist-read");
    const r = await readChecklistFile("Camera Checklist.pdf", new Uint8Array(await pdf.save()));
    expect(r.error).toBeUndefined();
    expect(r.parsed!.title).toBe("Camera Checklist");
    expect(r.parsed!.sections.flatMap((s) => s.items.map((i) => i.text))).toEqual(rows);
  });

  it("reads a Word document: headings, listed lines and nesting", async () => {
    const p = (text: string, extra = "") => `<w:p><w:pPr>${extra}</w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;
    const num = (level: number) => `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="1"/></w:numPr>`;
    const xml = `<?xml version="1.0"?><w:document xmlns:w="x"><w:body>${[
      p("Replay Checklist", '<w:pStyle w:val="Title"/>'),
      p("Pre-Game:"),
      p("Join the session", num(0)),
      p("Route sources", num(0)),
      p("Check multiviewers &amp; angles", num(1)),
      p("Postgame:"),
      p("Export the melt", num(0)),
    ].join("")}</w:body></w:document>`;
    const zip = new JSZip();
    zip.file("word/document.xml", xml);
    const { readChecklistFile } = await import("@/lib/checklist-read");
    const r = await readChecklistFile("Replay.docx", await zip.generateAsync({ type: "uint8array" }));
    expect(r.error).toBeUndefined();
    expect(r.parsed!.title).toBe("Replay Checklist");
    expect(r.parsed!.sections.map((s) => [s.heading, s.items.map((i) => [i.text, i.level])])).toEqual([
      [
        "Pre-Game",
        [
          ["Join the session", 0],
          ["Route sources", 0],
          ["Check multiviewers & angles", 1],
        ],
      ],
      ["Postgame", [["Export the melt", 0]]],
    ]);
  });

  it("refuses files that aren't a PDF or Word document", async () => {
    const { readChecklistFile } = await import("@/lib/checklist-read");
    expect((await readChecklistFile("notes.txt", new Uint8Array([1, 2, 3]))).error).toMatch(/PDF or a Word/);
    expect((await readChecklistFile("fake.pdf", new Uint8Array([1, 2, 3, 4, 5]))).error).toMatch(/PDF or a Word/);
  });
});

describe("matching a file to a position", () => {
  const positions = [
    { id: 1, name: "Director" },
    { id: 2, name: "Assistant Director" },
    { id: 3, name: "Audio (A1)" },
    { id: 4, name: "Replay" },
    { id: 5, name: "Camera" },
  ];
  it("prefers the longest name and knows the nicknames", () => {
    expect(guessPosition("AD Checklist.pdf", "Assistant Director (AD) Checklist", positions)).toBe(2);
    expect(guessPosition("Director Pregame Checklist.pdf", "Director Checklist", positions)).toBe(1);
    expect(guessPosition("A1 GAMEDAY CHECKLIST LINEAR.pdf", "A1 GAMEDAY CHECKLIST (LINEAR)", positions)).toBe(3);
    expect(guessPosition("Replay Operator Checklist.pdf", "REPLAY OPERATOR", positions)).toBe(4);
    expect(guessPosition("Shading.pdf", "Shading – V1", positions)).toBeNull();
  });
  it("takes linear or digital from the file name only", () => {
    expect(guessVariant("A1 GAMEDAY CHECKLIST LINEAR.pdf")).toBe("linear");
    expect(guessVariant("A1 GAMEDAY CHECKLIST DIGITAL.pdf")).toBe("digital");
    expect(guessVariant("A2 GAMEDAY CHECKLIST.pdf")).toBe("any");
  });
});

describe("item keys", () => {
  it("stay the same for the same line and differ across sections", () => {
    expect(itemKey("Pregame", "Put Mac To Sleep")).toBe(itemKey("PREGAME", "put  mac to sleep"));
    expect(itemKey("Pregame", "Save")).not.toBe(itemKey("Postgame", "Save"));
    const sections = [
      {
        heading: "A",
        items: [
          { text: "One", level: 0, check: true },
          { text: "Info", level: 0, check: false },
        ],
      },
    ];
    expect(checkableItems(sections)).toHaveLength(1);
  });
});

describe("ticking a checklist on a shift", () => {
  let d: Awaited<ReturnType<typeof seedDepartment>>;
  let actions: typeof import("@/app/actions");
  let tick: typeof import("@/app/actions/checklists");
  let admin: typeof import("@/app/admin/checklist-actions");
  let lib: typeof import("@/lib/checklists");
  let time: typeof import("@/lib/time");
  let features: typeof import("@/lib/features");
  const sections = [
    {
      heading: "Pregame",
      items: [
        { text: "Camera built?", level: 0, check: true },
        { text: "Balanced", level: 1, check: true },
      ],
    },
    { heading: "Postgame notes", notes: true, items: [] },
  ];
  const cameraKey = itemKey("Pregame", "Camera built?");

  beforeAll(async () => {
    d = await seedDepartment();
    actions = await import("@/app/actions");
    tick = await import("@/app/actions/checklists");
    admin = await import("@/app/admin/checklist-actions");
    lib = await import("@/lib/checklists");
    time = await import("@/lib/time");
    features = await import("@/lib/features");
  });

  async function publishedShift(title: string, offset: number, personId: number, positionId = d.camera.id) {
    await signInAs(d.admin.id);
    const day = time.addDays(time.today(), offset);
    const to = await redirectOf(
      actions.createEvent(
        form({ title, showTypeId: d.show.id, day, start: "17:00", end: "20:00", [`pos-${positionId}`]: "on", [`count-${positionId}`]: 1 }),
      ),
    );
    const id = Number(to.split("/").pop()!.split("?")[0]);
    await actions.saveCrew(null, form({ eventId: id, positionId, personIds: [personId], intent: "publish", notify: "off" }));
    const [shift] = await d.db
      .select()
      .from(d.s.shifts)
      .where(and(eq(d.s.shifts.eventId, id), eq(d.s.shifts.personId, personId)));
    return shift;
  }

  it("is off until an administrator turns it on", async () => {
    expect(features.features().checklists).toBe(false);
    const shift = await publishedShift("Off Game", 40, d.ann.id);
    await signInAs(d.ann.id);
    expect(await tick.tickChecklistItem(shift.id, cameraKey, true)).toMatchObject({ ok: false, error: expect.stringMatching(/turned off/) });
    expect((await lib.checklistsForShifts([{ id: shift.id, positionId: d.camera.id }], d.ann.id)).size).toBe(0);
  });

  it("lets only the person on the shift tick, and only items on the checklist", async () => {
    features.setFeatures({ ...features.features(), checklists: true });
    await signInAs(d.admin.id);
    expect(
      await admin.saveChecklists([{ fileName: "Camera.pdf", title: "Camera Checklist", positionId: d.camera.id, variant: "any", sections }]),
    ).toMatchObject({ ok: expect.any(String) });
    const shift = await publishedShift("Camera Game", 41, d.ann.id);
    await signInAs(d.ann.id);
    expect(await tick.tickChecklistItem(shift.id, cameraKey, true)).toEqual({ ok: true });
    expect(await tick.tickChecklistItem(shift.id, "not-on-the-list", true)).toMatchObject({ ok: false });
    const seen = await lib.checklistsForShifts([{ id: shift.id, positionId: d.camera.id, showTypeName: "Digital broadcast" }], d.ann.id);
    expect(seen.get(shift.id)).toMatchObject({ title: "Camera Checklist", checked: [cameraKey] });
    // Someone else on the same position can't tick Ann's shift, or see her ticks.
    await signInAs(d.ben.id);
    expect(await tick.tickChecklistItem(shift.id, cameraKey, false)).toMatchObject({ ok: false, error: expect.stringMatching(/isn't one of your/) });
    expect((await lib.checklistsForShifts([{ id: shift.id, positionId: d.camera.id }], d.ben.id)).get(shift.id)?.checked).toEqual([]);
    await signInAs(d.ann.id);
    expect(await tick.tickChecklistItem(shift.id, cameraKey, false)).toEqual({ ok: true });
    expect((await lib.checklistsForShifts([{ id: shift.id, positionId: d.camera.id }], d.ann.id)).get(shift.id)?.checked).toEqual([]);
  });

  it("starts clean on the next game, and keeps notes private to the shift", async () => {
    const first = await publishedShift("Game One", 42, d.ann.id);
    const second = await publishedShift("Game Two", 43, d.ann.id);
    await signInAs(d.ann.id);
    await tick.tickChecklistItem(first.id, cameraKey, true);
    expect(await tick.saveChecklistNote(first.id, noteKey("Postgame notes"), "Battery was low")).toEqual({ ok: true });
    expect(await tick.saveChecklistNote(first.id, "bad-key", "x")).toMatchObject({ ok: false });
    const got = await lib.checklistsForShifts(
      [
        { id: first.id, positionId: d.camera.id },
        { id: second.id, positionId: d.camera.id },
      ],
      d.ann.id,
    );
    expect(got.get(first.id)).toMatchObject({ checked: [cameraKey], notes: { [noteKey("Postgame notes")]: "Battery was low" } });
    expect(got.get(second.id)).toMatchObject({ checked: [], notes: {} });
    expect(await tick.saveChecklistNote(first.id, noteKey("Postgame notes"), "  ")).toEqual({ ok: true });
  });

  it("uses the linear sheet for linear shows and the one for any show type otherwise", async () => {
    const stored = (variant: "any" | "linear" | "digital", title: string) => ({
      id: 1,
      positionId: 9,
      variant,
      title,
      sourceName: "",
      sections: [],
      updatedAt: "",
    });
    const all = [stored("any", "Any"), stored("linear", "Linear")];
    expect(lib.checklistFor(all, { positionId: 9, showTypeName: "Linear broadcast" })?.title).toBe("Linear");
    expect(lib.checklistFor(all, { positionId: 9, showTypeName: "Digital broadcast" })?.title).toBe("Any");
    expect(lib.checklistFor(all, { positionId: 8, showTypeName: "Linear broadcast" })).toBeNull();
  });

  it("deletes ticks 90 days after they were made", async () => {
    const shift = await publishedShift("Old Game", 44, d.cal.id);
    await d.db.insert(d.s.checklistProgress).values([
      { shiftId: shift.id, personId: d.cal.id, itemKey: "old", checkedAt: "2020-01-01 00:00:00" },
      { shiftId: shift.id, personId: d.cal.id, itemKey: "new" },
    ]);
    expect(await lib.purgeOldChecklistProgress()).toBe(1);
    const left = await d.db.select().from(d.s.checklistProgress).where(eq(d.s.checklistProgress.shiftId, shift.id));
    expect(left.map((r) => r.itemKey)).toEqual(["new"]);
  });

  it("only administrators upload, and a second upload for the same position replaces the first", async () => {
    await signInAs(d.ann.id);
    await expect(admin.saveChecklists([{ fileName: "x.pdf", title: "X", positionId: d.camera.id, variant: "any", sections }])).rejects.toThrow();
    await signInAs(d.admin.id);
    await admin.saveChecklists([{ fileName: "New.pdf", title: "Camera v2", positionId: d.camera.id, variant: "any", sections }]);
    const rows = await d.db.select().from(d.s.positionChecklists).where(eq(d.s.positionChecklists.positionId, d.camera.id));
    expect(rows.map((r) => r.title)).toEqual(["Camera v2"]);
    expect(
      await admin.saveChecklists([
        { fileName: "a", title: "A", positionId: d.camera.id, variant: "any", sections },
        { fileName: "b", title: "B", positionId: d.camera.id, variant: "any", sections },
      ]),
    ).toMatchObject({
      error: expect.stringMatching(/same position/),
    });
  });
});
