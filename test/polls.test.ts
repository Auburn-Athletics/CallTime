import { beforeAll, describe, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// Dashboard polls and the administrator alerts for releases, pickups and leave (Jake, 2026-10-21).

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let polls: typeof import("@/app/poll-actions");
let lib: typeof import("@/lib/polls");
let time: typeof import("@/lib/time");

/** The in-app notifications someone has, newest first. */
async function alertsFor(personId: number) {
  const { desc, eq } = await import("drizzle-orm");
  return (await d.db.select().from(d.s.notifications).where(eq(d.s.notifications.personId, personId)).orderBy(desc(d.s.notifications.id))).map(
    (n) => n.message,
  );
}

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  polls = await import("@/app/poll-actions");
  lib = await import("@/lib/polls");
  time = await import("@/lib/time");
});

describe("polls", () => {
  it("lets everyone vote and change their vote, shows counts only to administrators, and sends the results once", async () => {
    const now = time.nowLocal();
    const closes = time.toInputValue(`${time.addDays(now.slice(0, 10), 2)} 17:00:00`);
    await signInAs(d.ann.id);
    await expect(
      polls.createPoll({
        question: "Crew meeting night?",
        choices: ["Mon", "Tue"],
        opensAt: time.toInputValue(now),
        closesAt: closes,
        anonymous: false,
      }),
    ).rejects.toThrow();
    expect(await lib.pollsFor(d.ann.id, "employee")).toEqual([]);

    await signInAs(d.admin.id);
    expect(
      (
        await polls.createPoll({
          question: "Crew meeting night?",
          choices: ["Mon", " ", "mon"],
          opensAt: time.toInputValue(now),
          closesAt: closes,
          anonymous: false,
        })
      ).error,
    ).toMatch(/different/);
    expect(
      (
        await polls.createPoll({
          question: "Crew meeting night?",
          choices: ["Mon", "Tue", ""],
          opensAt: time.toInputValue(now),
          closesAt: closes,
          anonymous: false,
        })
      ).ok,
    ).toBeTruthy();
    const [poll] = await lib.pollsFor(d.ann.id, "employee");
    expect(poll.choices.map((c) => c.label)).toEqual(["Mon", "Tue"]);
    const [mon, tue] = poll.choices;

    await signInAs(d.ann.id);
    expect((await polls.votePoll({ pollId: poll.id, choiceId: mon.id })).ok).toBeTruthy();
    expect((await polls.votePoll({ pollId: poll.id, choiceId: tue.id })).ok).toBeTruthy();
    await signInAs(d.ben.id);
    await polls.votePoll({ pollId: poll.id, choiceId: tue.id });
    // A My schedule link alone only views (2026-11-18); signed in, voting from that page works.
    await signInAs(null);
    expect((await polls.votePoll({ pollId: poll.id, choiceId: mon.id, token: d.cal.scheduleToken! })).error).toMatch(/Sign in/);
    await signInAs(d.cal.id);
    expect((await polls.votePoll({ pollId: poll.id, choiceId: mon.id, token: d.cal.scheduleToken! })).ok).toBeTruthy();

    const mine = (await lib.pollsFor(d.ann.id, "employee"))[0];
    expect(mine.myChoiceId).toBe(tue.id);
    expect(mine.totalVotes).toBe(0);
    expect(mine.choices.every((c) => c.votes === 0 && !c.voters.length)).toBe(true);
    const admin = (await lib.pollsFor(d.admin.id, "admin"))[0];
    expect(admin.totalVotes).toBe(3);
    expect(admin.choices.map((c) => [c.label, c.votes, c.voters])).toEqual([
      ["Mon", 1, ["Cal Tester"]],
      ["Tue", 2, ["Ann Tester", "Ben Tester"]],
    ]);

    // Nothing goes out while it's open, however many votes come in.
    expect(await lib.sendPollResults()).toBe(0);
    expect((await alertsFor(d.admin.id)).filter((m) => m.startsWith("Poll results"))).toEqual([]);

    await signInAs(d.admin.id);
    expect((await polls.closePollNow(poll.id)).ok).toBeTruthy();
    const [results] = (await alertsFor(d.admin.id)).filter((m) => m.startsWith("Poll results"));
    expect(results).toContain("3 people voted.");
    expect(results).toContain("Tue: 2 votes (67%) – Ann Tester, Ben Tester");
    expect(results).toContain("Didn't vote (2): Ada Tester, Sam Tester");
    // Sent once only, and no more votes.
    expect(await lib.sendPollResults()).toBe(0);
    expect((await polls.closePollNow(poll.id)).error).toBeTruthy();
    await signInAs(d.ann.id);
    expect((await polls.votePoll({ pollId: poll.id, choiceId: mon.id })).error).toMatch(/closed/);
    expect(await lib.pollsFor(d.ann.id, "employee")).toEqual([]);
    expect((await lib.pollsFor(d.admin.id, "admin"))[0].state).toBe("closed");
  });

  it("keeps names out of an anonymous poll's results", async () => {
    await signInAs(d.admin.id);
    const now = time.nowLocal();
    await polls.createPoll({
      question: "Rate the new headsets",
      choices: ["Good", "Bad"],
      opensAt: time.toInputValue(now),
      closesAt: time.toInputValue(`${time.addDays(now.slice(0, 10), 1)} 12:00:00`),
      anonymous: true,
    });
    const poll = (await lib.pollsFor(d.ann.id, "employee")).find((p) => p.question === "Rate the new headsets")!;
    await signInAs(d.ann.id);
    await polls.votePoll({ pollId: poll.id, choiceId: poll.choices[0].id });
    expect((await lib.pollsFor(d.admin.id, "admin")).find((p) => p.id === poll.id)!.choices[0]).toMatchObject({ votes: 1, voters: [] });
    const results = await lib.pollResultsText(poll.id);
    expect(results!.text).toContain("Good: 1 vote (100%)");
    expect(results!.text).not.toContain("Ann");
  });
});

describe("administrator alerts", () => {
  it("tells administrators about a leave request, a released shift and a pickup request", async () => {
    await signInAs(d.ann.id);
    expect(
      (await actions.requestLeave(null, form({ token: d.ann.scheduleToken!, startDay: "2026-12-01", endDay: "2026-12-02", notes: "Family trip" })))
        .ok,
    ).toBeTruthy();
    expect((await alertsFor(d.admin.id))[0]).toMatch(/^Ann Tester requested leave\n[^]*Family trip/);
    // Not the scheduler, and not the person asking.
    expect((await alertsFor(d.sched.id)).some((m) => m.includes("requested leave"))).toBe(false);

    await signInAs(d.admin.id);
    const day = time.addDays(time.today(), 9);
    const to = await redirectOf(
      actions.createEvent(
        form({
          title: "Alert Game",
          showTypeId: d.show.id,
          day,
          start: "17:00",
          end: "20:00",
          [`pos-${d.camera.id}`]: "on",
          [`count-${d.camera.id}`]: 1,
        }),
      ),
    );
    const eventId = Number(to.split("/").pop()!.split("?")[0]);
    await actions.saveCrew(null, form({ eventId, positionId: d.camera.id, personIds: [d.ann.id], intent: "publish" }));
    const { getEvent } = await import("@/lib/data");
    const shiftId = (await getEvent(eventId))!.shifts[0].id;

    await signInAs(d.ann.id);
    expect((await actions.releaseShift(null, form({ shiftId, note: "Midterm", sendTo: [d.ben.id] })))?.ok).toBeTruthy();
    expect((await alertsFor(d.admin.id))[0]).toMatch(/^Ann Tester released a shift/);

    await signInAs(d.ben.id);
    expect((await actions.pickUpShift(null, form({ released: "1", shiftId })))?.ok).toBeTruthy();
    expect((await alertsFor(d.admin.id))[0]).toMatch(/^Ben Tester asked to pick up/);
  });
});

describe("polls for positions", () => {
  it("lets a scheduler ask chosen positions, and only those people see and vote", async () => {
    const now = time.nowLocal();
    const closes = time.toInputValue(`${time.addDays(now.slice(0, 10), 2)} 17:00:00`);
    await signInAs(d.sched.id);
    const r = await polls.createPoll({
      question: "Which training night?",
      choices: ["Wed", "Thu"],
      opensAt: time.toInputValue(now),
      closesAt: closes,
      anonymous: false,
      positionIds: [d.office.id],
    });
    expect(r.ok).toBeTruthy();
    const mine = (await lib.pollsFor(d.sched.id, "scheduler")).find((p) => p.question === "Which training night?")!;
    expect(mine).toMatchObject({ manage: true, canVote: true, audience: expect.any(String) });

    // Ann works camera, not the office position: she never sees it and can't vote.
    await signInAs(d.ann.id);
    expect((await lib.pollsFor(d.ann.id, "employee")).some((p) => p.question === "Which training night?")).toBe(false);
    expect((await polls.votePoll({ pollId: mine.id, choiceId: mine.choices[0].id })).error).toBeTruthy();

    // The administrator runs it too; the scheduler can close it.
    expect((await lib.pollsFor(d.admin.id, "admin")).find((p) => p.id === mine.id)?.manage).toBe(true);
    await signInAs(d.sched.id);
    expect((await polls.votePoll({ pollId: mine.id, choiceId: mine.choices[1].id })).ok).toBeTruthy();
    expect((await polls.closePollNow(mine.id)).ok).toBeTruthy();
    expect((await lib.pollResultsText(mine.id))!.text).toMatch(/Thu: 1 vote/);
  });
});
