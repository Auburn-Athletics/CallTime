import { beforeAll, describe, expect, it } from "vitest";
import { applySeasonTemplate, calendarToGrid, parseSeasonDay, parseStartTime, splitMatchup, type SeasonTemplate } from "@/lib/season-import";
import { planGames } from "@/lib/game-import";
import { form, seedDepartment, signInAs } from "./harness";

// Season Templates (Jake, 2026-11-20): "Work on season templates. Allows an entire season import."

const template: SeasonTemplate = {
  name: "Baseball Home",
  showTypeName: "Digital broadcast",
  showTypeName2: null,
  sport: "Baseball",
  gamePrefix: "",
  callBefore: 120,
  length: 210,
  venue: "Plainsman Park",
  outlet: "SEC Network+",
  homeOnly: true,
};

describe("reading a season file", () => {
  it("finds the opponent and whether it's away", () => {
    expect(splitMatchup("Florida")).toEqual({ opponent: "Florida", away: null });
    expect(splitMatchup("vs. Florida")).toEqual({ opponent: "Florida", away: false });
    expect(splitMatchup("at Georgia")).toEqual({ opponent: "Georgia", away: true });
    expect(splitMatchup("@ Georgia")).toEqual({ opponent: "Georgia", away: true });
    expect(splitMatchup("Auburn Baseball vs Florida W, 5-3")).toEqual({ opponent: "Florida", away: false });
    expect(splitMatchup("Auburn Tigers at Florida State")).toEqual({ opponent: "Florida State", away: true });
  });

  it("reads athletics-site dates and times", () => {
    expect(parseSeasonDay("Sat, Feb 13", "2026-11-20")).toBe("2027-02-13");
    expect(parseSeasonDay("Oct. 17 (Sat)", "2026-11-20")).toBe("2026-10-17");
    expect(parseSeasonDay("Sep 1", "2026-11-20")).toBe("2027-09-01");
    expect(parseSeasonDay("Dec 5", "2026-11-20")).toBe("2026-12-05");
    expect(parseSeasonDay("Saturday, February 13, 2027", "2026-11-20")).toBe("2027-02-13");
    expect(parseSeasonDay("2/13/2027", "2026-11-20")).toBe("2027-02-13");
    expect(parseStartTime("6:30 PM CT")).toBe("18:30");
    expect(parseStartTime("7 p.m. ET")).toBe("18:00");
    expect(parseStartTime("TBA")).toBe("tba");
    expect(parseStartTime("noonish")).toBeNull();
  });

  it("fills in the rest from the template and leaves out away games and TBA times", () => {
    const grid = [
      ["Date", "Opponent", "Time", "Home/Away", "TV"],
      ["2/13/2027", "Florida", "6:00 PM", "Home", "ESPN2"],
      ["2/14/2027", "vs. Florida", "12:30 AM", "", ""],
      ["2/20/2027", "at Georgia", "2:00 PM", "", ""],
      ["2/21/2027", "Georgia", "TBA", "Home", ""],
      ["", "", "", "", ""],
      ["someday", "Tech", "6 PM", "", ""],
    ];
    const out = applySeasonTemplate(grid, template, "2026-11-20");
    if ("error" in out) throw new Error(out.error);
    expect(out.skipped.map((s) => s.line)).toEqual([4]);
    expect(out.problems.map((p) => [p.line, p.message])).toEqual([
      [5, "The start time is TBA. Import the file again once it's set."],
      [7, 'Couldn\'t read the date "someday". Use a date like 10/17/2026.'],
    ]);
    const plan = planGames(out.grid, [{ id: 1, name: "Digital broadcast" }]);
    if ("error" in plan) throw new Error(plan.error);
    expect(plan.problems).toEqual([]);
    expect(
      plan.games.map((g) => ({ line: g.line, title: g.title, call: g.callTime, on: g.startsAt, end: g.endsAt, venue: g.venue, tv: g.outlet })),
    ).toEqual([
      {
        line: 2,
        title: "Baseball vs. Florida",
        call: "2027-02-13 16:00:00",
        on: "2027-02-13 18:00:00",
        end: "2027-02-13 21:30:00",
        venue: "Plainsman Park",
        tv: "ESPN2",
      },
      // A 12:30 AM start calls the crew the night before.
      {
        line: 3,
        title: "Baseball vs. Florida",
        call: "2027-02-13 22:30:00",
        on: "2027-02-14 00:30:00",
        end: "2027-02-14 04:00:00",
        venue: "Plainsman Park",
        tv: "SEC Network+",
      },
    ]);
    expect(plan.games.every((g) => g.sport === "Baseball")).toBe(true);
  });

  it("keeps away games when the template says so, named with at", () => {
    const out = applySeasonTemplate(
      [
        ["Date", "Opponent", "Time"],
        ["2/20/2027", "at Georgia", "2:00 PM"],
      ],
      { ...template, homeOnly: false, gamePrefix: "Baseball vs." },
      "2026-11-20",
    );
    if ("error" in out) throw new Error(out.error);
    expect(out.grid[1][1]).toBe("Baseball at Georgia");
  });

  it("needs a date, opponent and time column", () => {
    expect(applySeasonTemplate([["Game", "When"]], template, "2026-11-20")).toEqual({
      error: "No header row found. The first row should name the columns, like Date, Opponent and Time.",
    });
    expect(applySeasonTemplate([["Date", "Opponent"]], template, "2026-11-20")).toEqual({
      error: "The file needs a Time column with each game's start time.",
    });
  });

  it("reads a sport's calendar file", () => {
    const ics = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "DTSTART:20270214T000000Z",
      "SUMMARY:Auburn Baseball vs Florida",
      "LOCATION:Auburn\\, Ala.",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "DTSTART;VALUE=DATE:20270220",
      "SUMMARY:Auburn Baseball at Georgia",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "STATUS:CANCELLED",
      "DTSTART:20270221T180000Z",
      "SUMMARY:Cancelled game",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    expect(calendarToGrid(ics, "America/Chicago")).toEqual([
      ["Date", "Opponent", "Time", "Venue", "Notes"],
      ["2027-02-13", "Auburn Baseball vs Florida", "18:00", "Auburn, Ala.", ""],
      ["2027-02-20", "Auburn Baseball at Georgia", "TBA", "", ""],
    ]);
  });
});

describe("season templates in the app", () => {
  let d: Awaited<ReturnType<typeof seedDepartment>>;
  beforeAll(async () => {
    d = await seedDepartment();
  });

  it("are saved by schedulers who add those games, and import a season", async () => {
    const { saveSeasonTemplate, deleteSeasonTemplate } = await import("@/app/actions");
    const { importGames } = await import("@/app/schedule/import/actions");
    const { listSeasonTemplates } = await import("@/lib/data");
    const { eq } = await import("drizzle-orm");
    await signInAs(d.admin.id);
    const fields = {
      name: "Baseball Home",
      showTypeId: d.show.id,
      sport: "Baseball",
      callBefore: 90,
      lengthHours: 3.5,
      venue: "Plainsman Park",
      homeOnly: "on",
    };
    expect(await saveSeasonTemplate(null, form({ ...fields, callBefore: 600 }))).toMatchObject({ error: expect.stringMatching(/Crew call/) });
    expect(await saveSeasonTemplate(null, form({ ...fields, showTypeId2: d.show.id }))).toMatchObject({ error: expect.stringMatching(/different/) });
    expect(await saveSeasonTemplate(null, form(fields))).toEqual({ ok: "Added Baseball Home." });
    expect(await saveSeasonTemplate(null, form({ ...fields, name: "baseball home" }))).toMatchObject({
      error: expect.stringMatching(/already a template/),
    });
    const [t] = await listSeasonTemplates();
    expect(t).toMatchObject({ name: "Baseball Home", callBefore: 90, length: 210, homeOnly: true, gamePrefix: "" });

    const csv = ["Date,Opponent,Time,Home/Away", "3/5/2027,Florida,6:00 PM,Home", "3/6/2027,at Georgia,2:00 PM,Away"].join("\n");
    const fd = (confirm: boolean, templateId: number | null = t.id, name = "season.csv", body = csv) => {
      const f = new FormData();
      f.set("file", new File([body], name, { type: "text/csv" }));
      if (templateId) f.set("templateId", String(templateId));
      if (confirm) f.set("confirm", "1");
      return f;
    };
    const check = await importGames(null, fd(false));
    expect(check).toMatchObject({ kind: "games", adding: 1, problems: [] });
    expect(check!.skipped.map((s) => s.line)).toEqual([3]);
    expect(await importGames(null, fd(true))).toMatchObject({ adding: 1, done: true });
    const [game] = await d.db.select().from(d.s.events).where(eq(d.s.events.title, "Baseball vs. Florida"));
    // The Call Time Rules (digital broadcast: 3 hours before) win over the template's 90 minutes (Jake, 2026-11-24).
    expect(game).toMatchObject({
      callTime: "2027-03-05 15:00:00",
      startsAt: "2027-03-05 18:00:00",
      endsAt: "2027-03-05 21:30:00",
      venue: "Plainsman Park",
    });
    expect((await d.db.select().from(d.s.shifts).where(eq(d.s.shifts.eventId, game.id))).length).toBeGreaterThan(0);
    // Importing the same season again adds nothing.
    expect(await importGames(null, fd(false))).toMatchObject({ adding: 0 });
    // A calendar file needs a template.
    expect(await importGames(null, fd(false, null, "season.ics", "BEGIN:VCALENDAR"))).toMatchObject({
      error: expect.stringMatching(/season template/),
    });

    // A scheduler who doesn't add Digital broadcast games can't change or delete it.
    const { eq: eq2 } = await import("drizzle-orm");
    await d.db.delete(d.s.schedulerShowTypes).where(eq2(d.s.schedulerShowTypes.personId, d.sched.id));
    await signInAs(d.sched.id);
    expect(await saveSeasonTemplate(null, form({ ...fields, id: t.id }))).toMatchObject({ error: expect.stringMatching(/don't add/) });
    await deleteSeasonTemplate(form({ id: t.id }));
    expect(await listSeasonTemplates()).toHaveLength(1);
    await signInAs(d.admin.id);
    await deleteSeasonTemplate(form({ id: t.id }));
    expect(await listSeasonTemplates()).toHaveLength(0);
  });
});
