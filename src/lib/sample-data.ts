// A sample department with made-up people, games and shifts: positions, show
// types with their positions, a roster, three weeks of games and two of past
// work. Used by `npm run seed` and by the demo site (src/lib/demo.ts), so it
// names no real school (Jake, 2026-10-15).
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import {
  employeeTypes,
  rateTypes,
  documents,
  events,
  people,
  personPositions,
  personShowTypes,
  positions,
  shifts,
  showTypePositions,
  showTypeSportPositions,
  showTypeSports,
  showTypes,
  shiftDetailTemplates,
  timePunches,
  leaveRequests,
  availabilitySlots,
  unavailability,
  schedulerShowTypes,
  schedulerPositions,
  pickupRequests,
  shiftReleases,
  shiftSwaps,
  polls,
  pollChoices,
  pollVotes,
  certifications,
  achievements,
  personAchievements,
  positionCertifications,
  personCertifications,
} from "@/db/schema";
import { addDays, formatDay, formatTime, nowLocal, today } from "@/lib/time";
import { DEFAULT_PERIOD_START, periodBefore, periodStartFor } from "@/lib/pay-period";
import { expiresFrom } from "@/lib/cert-rules";

/** "HH:MM" moved by a few minutes, within the day. */
const addMinutes = (hm: string, m: number) => {
  const t = Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5)) + m;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};

const POSITIONS = ["Producer", "Director", "Technical Director", "Audio (A1)", "Replay", "Graphics", "Camera", "Utility", "Student Leadership Team"];

const SHOW_TYPES: [string, string][] = [
  ["Linear broadcast", "blue"],
  ["Digital broadcast", "violet"],
  ["Football videoboard", "orange"],
  ["Videoboard", "emerald"],
  ["Special events", "rose"],
];

// Positions each show type normally needs.
// Sample hourly pay in cents. Utility is left without a rate on purpose.
const RATES: Record<string, number> = {
  Producer: 1800,
  Director: 1700,
  "Technical Director": 1600,
  "Audio (A1)": 1500,
  Replay: 1400,
  Graphics: 1300,
  Camera: 1250,
};

const SHOW_TYPE_POSITIONS: Record<string, Record<string, number>> = {
  "Linear broadcast": {
    Producer: 1,
    Director: 1,
    "Technical Director": 1,
    "Audio (A1)": 1,
    Replay: 2,
    Graphics: 1,
    Camera: 6,
    Utility: 2,
  },
  "Digital broadcast": { Producer: 1, Director: 1, "Technical Director": 1, "Audio (A1)": 1, Graphics: 1, Camera: 3 },
  "Football videoboard": { Director: 1, "Technical Director": 1, Replay: 2, Graphics: 1, Camera: 4, Utility: 1 },
  Videoboard: { Director: 1, "Technical Director": 1, Replay: 1, Graphics: 1, Camera: 2 },
  "Special events": { Director: 1, "Audio (A1)": 1, Camera: 2, Utility: 1 },
};

const ROSTER: { name: string; type: "full_time" | "tes" | "student"; positions: string[] }[] = [
  { name: "Alex Rivera", type: "full_time", positions: ["Producer", "Director"] },
  { name: "Jordan Lee", type: "full_time", positions: ["Director", "Technical Director"] },
  { name: "Sam Patel", type: "full_time", positions: ["Technical Director", "Replay"] },
  { name: "Casey Brooks", type: "tes", positions: ["Audio (A1)"] },
  { name: "Morgan Hayes", type: "tes", positions: ["Audio (A1)", "Utility"] },
  { name: "Taylor Nguyen", type: "student", positions: ["Graphics", "Replay"] },
  { name: "Riley Carter", type: "student", positions: ["Camera", "Utility"] },
  { name: "Drew Martin", type: "student", positions: ["Camera", "Replay"] },
  { name: "Avery Johnson", type: "student", positions: ["Camera", "Graphics"] },
  { name: "Quinn Walker", type: "student", positions: ["Camera", "Utility", "Graphics"] },
  { name: "Jamie Scott", type: "tes", positions: ["Camera", "Replay"] },
  { name: "Parker Hill", type: "student", positions: ["Camera", "Graphics"] },
  { name: "Reese Adams", type: "student", positions: ["Utility", "Camera", "Graphics", "Replay"] },
  { name: "Cameron Price", type: "tes", positions: ["Producer", "Graphics"] },
];

/** Fills an empty database with the sample department. Returns how many people and games it added. */
export async function seedSampleDepartment(db: Db) {
  // The built-in employee types and rate types (Jake, 2026-10-21), as a new department starts with.
  await db
    .insert(employeeTypes)
    .values([
      { name: "Student", worksLike: "student", sortOrder: 0 },
      { name: "TES", worksLike: "tes", sortOrder: 1 },
      { name: "PSC", worksLike: "psc", sortOrder: 2 },
      { name: "Full-time", worksLike: "full_time", sortOrder: 3 },
    ])
    // A freshly migrated database already has these (migration 0042), so `npm run seed` skips them (2026-11-13).
    .onConflictDoNothing();
  await db
    .insert(rateTypes)
    .values([
      { key: "hourly", perHour: true, sortOrder: 0 },
      { key: "vb", perHour: true, sortOrder: 1 },
      { key: "linear", perHour: false, sortOrder: 2 },
      { key: "football", perHour: false, sortOrder: 3 },
      { key: "wepav", perHour: true, sortOrder: 4 },
    ])
    .onConflictDoNothing();
  const posRows = await db
    .insert(positions)
    .values(
      POSITIONS.map((name, i) => ({
        name,
        sortOrder: i,
        defaultCount: /utility/i.test(name) ? 4 : /camera/i.test(name) ? 5 : 1,
        hourlyRateCents: RATES[name] ?? null,
        vbRateCents: RATES[name] ? RATES[name] - 100 : null,
        linearRateCents: RATES[name] ? RATES[name] * 5 : null,
        footballRateCents: RATES[name] ? RATES[name] * 6 : null,
        wepAvRateCents: RATES[name] ? RATES[name] + 200 : null,
        // Like Office Hours: one hourly rate, students only (Jake, 2026-10-29).
        ...(name === "Student Leadership Team" ? { hourlyOnly: true, hourlyRateCents: 900 } : {}),
      })),
    )
    .returning();
  const pos = Object.fromEntries(posRows.map((p) => [p.name, p.id]));

  const showRows = await db
    .insert(showTypes)
    // Special events stands in for Auburn's WEP-AV: its own units in Pay Period (Jake, 2026-10-19).
    .values(SHOW_TYPES.map(([name, color], i) => ({ name, color, sortOrder: i, ownUnits: name === "Special events" })))
    .returning();
  const show = Object.fromEntries(showRows.map((s) => [s.name, s.id]));

  await db
    .insert(showTypePositions)
    .values(
      Object.entries(SHOW_TYPE_POSITIONS).flatMap(([showName, counts]) =>
        Object.entries(counts).map(([p, count]) => ({ showTypeId: show[showName], positionId: pos[p], count })),
      ),
    );

  // Videoboard crews by sport (Jake, 2026-10-29): New Game asks which sport.
  const sportRows = await db
    .insert(showTypeSports)
    .values([
      { showTypeId: show["Videoboard"], name: "Baseball" },
      { showTypeId: show["Videoboard"], name: "Volleyball" },
    ])
    .returning();
  const SPORT_POSITIONS: Record<string, Record<string, number>> = {
    Baseball: { Director: 1, Replay: 2, Graphics: 1, Camera: 3 },
    Volleyball: { Director: 1, Replay: 1, Graphics: 1, Camera: 2 },
  };
  await db
    .insert(showTypeSportPositions)
    .values(sportRows.flatMap((sp) => Object.entries(SPORT_POSITIONS[sp.name]).map(([p, count]) => ({ sportId: sp.id, positionId: pos[p], count }))));

  // Shift Details (Jake, 2026-10-30): where to start, pass and dress code, per show type and sport.
  await db.insert(shiftDetailTemplates).values([
    {
      showTypeId: show["Linear broadcast"],
      startAt: "Production truck in Lot B. Check in with the producer at the truck door.",
      pass: "yes",
      passNote: "Pick up your credential at the media gate on the north side.",
      dressCode: "Navy department polo, khakis, closed-toe shoes.",
    },
    {
      showTypeId: show["Digital broadcast"],
      startAt: "Control room, second floor of the athletics building.",
      pass: "no",
      dressCode: "Department polo or quarter-zip, no shorts.",
    },
    {
      showTypeId: show["Videoboard"],
      startAt: "Videoboard control room.",
      pass: "yes",
      passNote: "Your season pass gets you in.",
      dressCode: "Black department polo.",
    },
    { showTypeId: show["Videoboard"], sport: "Baseball", startAt: "Press box, third floor at the ballpark. Use the stairs behind home plate." },
    { showTypeId: show["Videoboard"], sport: "Volleyball", startAt: "Arena control room, behind section 104.", pass: "no" },
  ]);

  const start = today();
  const personRows = await db
    .insert(people)
    .values(
      ROSTER.map((r, i) => ({
        firstName: r.name.split(" ")[0],
        lastName: r.name.split(" ").slice(1).join(" "),
        type: r.type,
        bannerId: r.type !== "tes" ? `9040${String(10000 + i).padStart(5, "0")}` : null,
        graduationDate: r.type === "student" ? `${2027 + (i % 3)}-${i % 2 ? "05" : "12"}-01` : null,
        // Staggered start dates, a few months to several years back.
        joinedOn: i % 4 === 1 ? `${2022 - (i % 3)}-${addDays(start, i % 6).slice(5)}` : addDays(start, -(60 + i * 97)),
        phone: `(555) 555-01${String(10 + i)}`,
        email: `${r.name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.edu`,
        // A few birthdays land in the coming week so the dashboard has some to show.
        // Month and day only, in the year 2000 (src/lib/people.ts BIRTHDAY_YEAR); most show them to coworkers.
        birthday: i % 5 === 0 ? `2000-${addDays(start, i % 7).slice(5)}` : `2000-0${(i % 9) + 1}-1${i % 9}`,
        showBirthday: i % 4 !== 3,
      })),
    )
    .returning();
  // Full-time staff are approved for everything; students and TES for a subset.
  await db
    .insert(personShowTypes)
    .values(
      ROSTER.flatMap((r, i) =>
        showRows
          .filter((t, j) => r.type === "full_time" || (r.type === "student" ? j !== 0 : j % 2 === i % 2))
          .map((t) => ({ personId: personRows[i].id, showTypeId: t.id })),
      ),
    );
  await db.insert(personPositions).values(
    ROSTER.flatMap((r, i) =>
      r.positions.map((p) => ({
        personId: personRows[i].id,
        positionId: pos[p],
        hourlyRateCents: RATES[p] ?? null,
        vbRateCents: RATES[p] ? RATES[p] - 100 : null,
        linearRateCents: RATES[p] ? RATES[p] * 5 : null,
        footballRateCents: RATES[p] ? RATES[p] * 6 : null,
        wepAvRateCents: RATES[p] ? RATES[p] + 200 : null,
      })),
    ),
  );
  // Show levels: each of their positions on each show type they're approved for.
  await db.execute(
    sql`INSERT INTO person_position_show_types (person_id, position_id, show_type_id)
        SELECT pp.person_id, pp.position_id, pst.show_type_id FROM person_positions pp JOIN person_show_types pst ON pst.person_id = pp.person_id`,
  );

  // Roles: Alex runs the department; Jordan schedules digital broadcasts and every Camera spot.
  await db.update(people).set({ role: "admin" }).where(eq(people.id, personRows[0].id));
  await db.update(people).set({ role: "scheduler" }).where(eq(people.id, personRows[1].id));
  await db.insert(schedulerShowTypes).values({ personId: personRows[1].id, showTypeId: show["Digital broadcast"] });
  await db.insert(schedulerPositions).values({ personId: personRows[1].id, positionId: pos["Camera"] });

  // Three weeks of events starting today.
  const plan: { day: number; show: string; title: string; sport: string; outlet: string; venue: string; call: string; start: string; end: string }[] =
    [
      // A game today, so the dashboard's Who's Working Today and Game Day Weather have something to show.
      {
        day: 0,
        show: "Videoboard",
        title: "Women's Volleyball vs. Northport",
        sport: "Volleyball",
        outlet: "Videoboard",
        venue: "University Arena",
        call: "16:30",
        start: "18:00",
        end: "20:30",
      },
      {
        day: 1,
        show: "Digital broadcast",
        title: "Volleyball vs. Lakeview",
        sport: "Volleyball",
        outlet: "Conference Network+",
        venue: "University Arena",
        call: "16:00",
        start: "18:00",
        end: "20:30",
      },
      {
        day: 3,
        show: "Digital broadcast",
        title: "Soccer vs. Coastal State",
        sport: "Soccer",
        outlet: "Conference Network+",
        venue: "University Soccer Complex",
        call: "16:30",
        start: "18:00",
        end: "20:00",
      },
      {
        day: 5,
        show: "Linear broadcast",
        title: "Football vs. Riverside",
        sport: "Football",
        outlet: "Conference Network",
        venue: "Memorial Stadium",
        call: "08:00",
        start: "11:45",
        end: "15:30",
      },
      {
        day: 5,
        show: "Football videoboard",
        title: "Football vs. Riverside (videoboard)",
        sport: "Football",
        outlet: "Videoboard",
        venue: "Memorial Stadium",
        call: "07:30",
        start: "11:45",
        end: "15:30",
      },
      {
        day: 8,
        show: "Special events",
        title: "Hall of Fame banquet",
        sport: "",
        outlet: "In-house",
        venue: "University Arena club level",
        call: "16:00",
        start: "18:30",
        end: "21:00",
      },
      {
        day: 9,
        show: "Videoboard",
        title: "Men's Basketball exhibition",
        sport: "Basketball",
        outlet: "Videoboard",
        venue: "University Arena",
        call: "16:00",
        start: "19:00",
        end: "21:30",
      },
      {
        day: 12,
        show: "Football videoboard",
        title: "Football vs. Mountain Tech",
        sport: "Football",
        outlet: "Videoboard",
        venue: "Memorial Stadium",
        call: "10:00",
        start: "14:30",
        end: "18:30",
      },
      {
        day: 16,
        show: "Linear broadcast",
        title: "Women's Basketball vs. Bay City",
        sport: "Basketball",
        outlet: "Conference Network",
        venue: "University Arena",
        call: "15:00",
        start: "18:00",
        end: "20:30",
      },
    ];

  const usedByDay: Record<string, Set<number>> = {};
  for (const p of plan) {
    const day = addDays(start, p.day);
    const [event] = await db
      .insert(events)
      .values({
        title: p.title,
        showTypeId: show[p.show],
        sport: p.sport || null,
        outlet: p.outlet,
        venue: p.venue,
        callTime: `${day} ${p.call}:00`,
        startsAt: `${day} ${p.start}:00`,
        endsAt: `${day} ${p.end}:00`,
      })
      .returning();
    const counts = SHOW_TYPE_POSITIONS[p.show];
    // Nobody works two events on the same day in the sample data.
    const used = (usedByDay[day] ??= new Set<number>());
    for (const [position, count] of Object.entries(counts)) {
      for (let i = 0; i < count; i++) {
        // Fill the first events mostly, leave later ones more open.
        const qualified = ROSTER.map((r, idx) => ({ r, idx })).filter(({ r, idx }) => r.positions.includes(position) && !used.has(idx));
        const pick = p.day < 10 && qualified.length ? qualified[0] : null;
        if (pick) used.add(pick.idx);
        await db.insert(shifts).values({
          eventId: event.id,
          positionId: pos[position],
          personId: pick ? personRows[pick.idx].id : null,
          status: pick ? "confirmed" : "open",
          startsAt: event.callTime,
          endsAt: event.endsAt,
          // Most crew have already opened their schedule link; a few have not.
          seenAt: pick && p.day <= 5 && (pick.idx + p.day) % 3 !== 0 ? nowLocal() : null,
          // This week's schedule is published; later weeks are still drafts.
          publishedAt: p.day <= 5 ? nowLocal() : null,
        });
      }
    }
  }

  await db.insert(unavailability).values([
    { personId: personRows[7].id, day: addDays(start, 9), reason: "Exam" },
    { personId: personRows[3].id, day: addDays(start, 12), reason: "Booked elsewhere" },
  ]);

  // A student's class schedule (Mon/Wed/Fri mornings) and a one-off appointment.
  await db.insert(availabilitySlots).values([
    {
      personId: personRows[8].id,
      startDay: start,
      startTime: "09:00",
      endTime: "11:50",
      repeatDays: "1,3,5",
      untilDay: addDays(start, 60),
      notes: "Classes",
      createdAt: nowLocal(),
    },
    {
      personId: personRows[8].id,
      startDay: addDays(start, 2),
      startTime: "14:00",
      endTime: "15:30",
      repeatDays: "",
      untilDay: null,
      notes: "Dentist",
      createdAt: nowLocal(),
    },
  ]);

  // Past confirmed work so Reports has something to show.
  for (let w = 1; w <= 2; w++) {
    const day = addDays(start, -7 * w + 1);
    const [event] = await db
      .insert(events)
      .values({
        title: w === 1 ? "Volleyball vs. Pine Valley" : "Football vs. Lake State",
        showTypeId: show["Digital broadcast"],
        sport: w === 1 ? "Volleyball" : "Football",
        outlet: "Conference Network+",
        venue: w === 1 ? "University Arena" : "Memorial Stadium",
        callTime: `${day} 15:00:00`,
        startsAt: `${day} 18:00:00`,
        endsAt: `${day} 21:00:00`,
      })
      .returning();
    const crew: [string, number][] = [
      ["Director", 1],
      ["Technical Director", 2],
      ["Audio (A1)", 3],
      ["Graphics", 5],
      ["Camera", 6],
      ["Camera", 7],
      ["Camera", 8],
    ];
    const past = await db
      .insert(shifts)
      .values(
        crew.map(([position, idx]) => ({
          eventId: event.id,
          positionId: pos[position],
          personId: personRows[idx].id,
          status: "confirmed" as const,
          startsAt: event.callTime,
          endsAt: event.endsAt,
          publishedAt: event.callTime,
          seenAt: event.callTime,
        })),
      )
      .returning();
    // Their clock-ins: most a few minutes early, one late.
    await db.insert(timePunches).values(
      past.map((s, i) => ({
        personId: s.personId!,
        shiftId: s.id,
        clockIn: `${day} ${i === 2 ? "15:12:00" : `14:5${i}:00`}`,
        clockOut: `${day} 21:0${i}:00`,
        // Two weeks ago is approved for payroll; last week is waiting.
        approvedAt: w === 2 ? `${addDays(day, 1)} 09:00:00` : null,
      })),
    );
  }

  // A linear broadcast, a football videoboard game and a special event in the last finished pay period, the one
  // Payroll › Pay Period opens on, so its Linear and Football (flat per game) and Special events units columns have
  // something to show (Jake, 2026-10-16 and 10-19).
  const lastPeriod = periodBefore(periodStartFor(start, DEFAULT_PERIOD_START), DEFAULT_PERIOD_START);
  const flatGames: {
    show: string;
    title: string;
    sport: string;
    venue: string;
    offset: number;
    call: string;
    air: string;
    end: string;
    crew: [string, number][];
  }[] = [
    {
      show: "Linear broadcast",
      title: "Basketball vs. Coastal State",
      sport: "Basketball",
      venue: "University Arena",
      offset: 3,
      call: "16:00",
      air: "19:00",
      end: "21:30",
      crew: [
        ["Producer", 13],
        ["Director", 0],
        ["Technical Director", 1],
        ["Audio (A1)", 3],
        ["Replay", 7],
        ["Replay", 10],
        ["Graphics", 5],
        ["Camera", 6],
        ["Camera", 8],
        ["Camera", 9],
        ["Camera", 11],
        ["Camera", 12],
      ],
    },
    {
      show: "Football videoboard",
      title: "Football vs. Northport (videoboard)",
      sport: "Football",
      venue: "Memorial Stadium",
      offset: 11,
      call: "16:00",
      air: "18:30",
      end: "22:00",
      crew: [
        ["Director", 1],
        ["Technical Director", 2],
        ["Replay", 7],
        ["Replay", 5],
        ["Graphics", 8],
        ["Camera", 6],
        ["Camera", 9],
        ["Camera", 11],
        ["Camera", 10],
      ],
    },
    // Special events stands in for Auburn's WEP-AV, which has its own units columns (Jake, 2026-10-19).
    {
      show: "Special events",
      title: "Spring Commencement",
      sport: "",
      venue: "University Arena",
      offset: 6,
      call: "07:30",
      air: "10:00",
      end: "13:15",
      crew: [
        ["Director", 0],
        ["Audio (A1)", 3],
        ["Camera", 6],
        ["Camera", 12],
        ["Graphics", 4],
      ],
    },
    // More special events so the Special events Unit and Adjusted Unit columns fill out for a demo (Jake, 2026-10-19).
    {
      show: "Special events",
      title: "Fall Convocation",
      sport: "",
      venue: "University Arena",
      offset: 1,
      call: "08:00",
      air: "10:00",
      end: "12:10",
      crew: [
        ["Producer", 13],
        ["Audio (A1)", 4],
        ["Camera", 7],
        ["Camera", 9],
        ["Camera", 11],
        ["Graphics", 5],
      ],
    },
    {
      show: "Special events",
      title: "Alumni Awards Gala",
      sport: "",
      venue: "Student Center Ballroom",
      offset: 4,
      call: "17:30",
      air: "19:00",
      end: "22:20",
      crew: [
        ["Audio (A1)", 3],
        ["Replay", 7],
        ["Camera", 6],
        ["Camera", 8],
        ["Camera", 10],
        ["Graphics", 12],
      ],
    },
    {
      show: "Special events",
      title: "Career Fair Livestream",
      sport: "",
      venue: "Student Center Ballroom",
      offset: 8,
      call: "09:30",
      air: "11:00",
      end: "15:45",
      crew: [
        ["Audio (A1)", 4],
        ["Camera", 9],
        ["Camera", 12],
        ["Graphics", 5],
      ],
    },
    {
      show: "Special events",
      title: "Holiday Concert",
      sport: "",
      venue: "Performing Arts Center",
      offset: 12,
      call: "16:30",
      air: "18:00",
      end: "20:50",
      crew: [
        ["Producer", 13],
        ["Audio (A1)", 3],
        ["Replay", 10],
        ["Camera", 6],
        ["Camera", 7],
        ["Camera", 11],
        ["Graphics", 8],
      ],
    },
  ];
  for (const g of flatGames) {
    const day = addDays(lastPeriod, g.offset);
    const [event] = await db
      .insert(events)
      .values({
        title: g.title,
        showTypeId: show[g.show],
        sport: g.sport || null,
        outlet: g.show === "Linear broadcast" ? "Conference Network" : null,
        venue: g.venue,
        callTime: `${day} ${g.call}:00`,
        startsAt: `${day} ${g.air}:00`,
        endsAt: `${day} ${g.end}:00`,
      })
      .returning();
    const worked = await db
      .insert(shifts)
      .values(
        g.crew.map(([position, idx]) => ({
          eventId: event.id,
          positionId: pos[position],
          personId: personRows[idx].id,
          status: "confirmed" as const,
          startsAt: event.callTime,
          endsAt: event.endsAt,
          publishedAt: event.callTime,
          seenAt: event.callTime,
        })),
      )
      .returning();
    await db.insert(timePunches).values(
      worked.map((s, i) => ({
        personId: s.personId!,
        shiftId: s.id,
        clockIn: `${day} ${addMinutes(g.call, -5 + (i % 4))}:00`,
        clockOut: `${day} ${addMinutes(g.end, i % 6)}:00`,
        approvedAt: `${addDays(day, 1)} 09:00:00`,
      })),
    );
  }

  // Someone on the clock right now for office hours, with no shift.
  const now = nowLocal();
  const earlier = new Date(`${now.replace(" ", "T")}Z`);
  earlier.setUTCMinutes(earlier.getUTCMinutes() - 75);
  await db.insert(timePunches).values({ personId: personRows[0].id, clockIn: earlier.toISOString().slice(0, 19).replace("T", " "), source: "self" });

  // Leave: one request waiting for approval, one approved (its days unavailable).
  await db.insert(leaveRequests).values({
    personId: personRows[4].id,
    startDay: addDays(start, 18),
    endDay: addDays(start, 20),
    notes: "Family wedding",
    createdAt: nowLocal(),
  });
  const [approvedLeave] = await db
    .insert(leaveRequests)
    .values({
      personId: personRows[5].id,
      startDay: addDays(start, 10),
      endDay: addDays(start, 11),
      notes: "Conference trip",
      status: "approved",
      createdAt: nowLocal(),
      decidedAt: nowLocal(),
    })
    .returning();
  await db
    .insert(unavailability)
    .values(
      [10, 11].map((n) => ({
        personId: personRows[5].id,
        day: addDays(start, n),
        reason: "Leave: Conference trip",
        leaveRequestId: approvedLeave.id,
      })),
    )
    .onConflictDoNothing();

  // One new hire who signed up and is waiting for approval.
  await db.insert(people).values({
    firstName: "Logan",
    lastName: "Reed",
    email: "logan.reed@example.edu",
    type: "student",
    bannerId: "904099999",
    graduationDate: "2029-05-01",
    birthday: "2000-04-18",
    approved: false,
  });

  const handbook = new TextEncoder().encode("Crew handbook\n\nArrive at crew call. Check in with the director.\n");
  await db.insert(documents).values({
    title: "Crew handbook (sample)",
    fileName: "crew-handbook.txt",
    contentType: "text/plain",
    size: handbook.length,
    data: handbook,
    uploadedAt: nowLocal(),
  });

  // A released shift a coworker asked to pick up, and an open shift someone asked for, so the
  // dashboard's Shift releases and Open shift requests buttons have something to show.
  const at = nowLocal();
  const line = (title: string, position: string, s: { startsAt: string; endsAt: string }) =>
    `${title}, ${position}, ${formatDay(s.startsAt)} ${formatTime(s.startsAt)} – ${formatTime(s.endsAt)}`;
  const [volleyball] = await db.select().from(events).where(eq(events.title, "Volleyball vs. Lakeview"));
  const [soccer] = await db.select().from(events).where(eq(events.title, "Soccer vs. Coastal State"));
  const [drew, quinn, parker, reese, riley] = [personRows[7], personRows[9], personRows[11], personRows[12], personRows[6]];
  const [released] = await db
    .select()
    .from(shifts)
    .where(and(eq(shifts.eventId, volleyball.id), eq(shifts.personId, drew.id)));
  const note = "Group project presentation that night";
  await db.update(shifts).set({ releasedById: drew.id, releasedAt: at, releaseNote: note }).where(eq(shifts.id, released.id));
  await db.insert(shiftReleases).values({
    personId: drew.id,
    shiftId: released.id,
    eventId: volleyball.id,
    label: line(volleyball.title, "Camera", released),
    note,
    releasedAt: at,
  });
  await db
    .insert(pickupRequests)
    .values({ personId: parker.id, eventId: volleyball.id, positionId: pos["Camera"], shiftId: released.id, createdAt: at });
  await db.insert(shifts).values({
    eventId: soccer.id,
    positionId: pos["Camera"],
    status: "open",
    startsAt: soccer.callTime,
    endsAt: soccer.endsAt,
    publishedAt: at,
    everPublished: true,
    pickup: true,
  });
  await db.insert(pickupRequests).values({ personId: quinn.id, eventId: soccer.id, positionId: pos["Camera"], createdAt: at });
  // A shift swap Parker asked Taylor (the demo Employee) for: Parker takes Taylor's Volleyball graphics and
  // Taylor takes Parker's Soccer graphics. Taylor accepts it on the dashboard, then an administrator approves.
  const taylor = personRows[5];
  const graphics = (eventId: number) => and(eq(shifts.eventId, eventId), eq(shifts.positionId, pos["Graphics"]));
  const [soccerGraphics] = await db.update(shifts).set({ personId: parker.id }).where(graphics(soccer.id)).returning();
  const [volleyballGraphics] = await db
    .select()
    .from(shifts)
    .where(and(graphics(volleyball.id), eq(shifts.personId, taylor.id)));
  if (soccerGraphics && volleyballGraphics) {
    await db.insert(shiftSwaps).values({
      requesterId: parker.id,
      partnerId: taylor.id,
      fromShiftId: soccerGraphics.id,
      toShiftId: volleyballGraphics.id,
      note: "I have a midterm review session that night",
      createdAt: at,
    });
  }
  // Dashboard polls: one open for Taylor to vote in, and one an administrator already got the results of.
  const poll = async (question: string, labels: string[], opensAt: string, closesAt: string, votes: [number, number][]) => {
    const [row] = await db
      .insert(polls)
      .values({ question, opensAt, closesAt, createdById: personRows[0].id, createdAt: opensAt, resultsSentAt: closesAt < at ? closesAt : null })
      .returning();
    const choices = await db
      .insert(pollChoices)
      .values(labels.map((label, i) => ({ pollId: row.id, label, sortOrder: i })))
      .returning();
    if (votes.length)
      await db
        .insert(pollVotes)
        .values(
          votes.map(([person, choice]) => ({ pollId: row.id, personId: personRows[person].id, choiceId: choices[choice].id, votedAt: opensAt })),
        );
  };
  await poll(
    "Which night works best for the spring crew meeting?",
    ["Monday", "Tuesday", "Wednesday", "Thursday"],
    `${addDays(start, -1)} 09:00:00`,
    `${addDays(start, 3)} 17:00:00`,
    [
      [1, 1],
      [2, 1],
      [3, 2],
      [4, 0],
      [6, 1],
      [7, 3],
    ],
  );
  await poll(
    "Pizza or wings at the season wrap party?",
    ["Pizza", "Wings", "Both"],
    `${addDays(start, -10)} 09:00:00`,
    `${addDays(start, -5)} 17:00:00`,
    [
      [1, 0],
      [2, 2],
      [3, 2],
      [5, 1],
      [6, 2],
    ],
  );
  // Earlier releases for the Released Shifts report: one picked up, one taken back.
  const lastWeek = addDays(start, -6);
  await db.insert(shiftReleases).values([
    {
      personId: riley.id,
      label: `Volleyball vs. Pine Valley, Camera, ${formatDay(`${lastWeek} 15:00:00`)} 3p – 9p`,
      note: "Family visiting from out of town",
      releasedAt: `${addDays(start, -9)} 19:40:00`,
      outcome: "picked_up",
      pickedUpById: reese.id,
      endedAt: `${addDays(start, -8)} 10:15:00`,
    },
    {
      personId: drew.id,
      label: `Football vs. Lake State, Camera, ${formatDay(`${addDays(start, -13)} 15:00:00`)} 3p – 9p`,
      note: "Might have a lab make-up",
      releasedAt: `${addDays(start, -16)} 12:05:00`,
      outcome: "taken_back",
      endedAt: `${addDays(start, -15)} 08:30:00`,
    },
  ]);

  // Certifications (Jake, 2026-10-21): Utility needs Rigging & Fall Protection. Quinn's runs out
  // soon and Reese's just expired, so Staff › Certifications and Check Schedule have something to show.
  const certRows = await db
    .insert(certifications)
    .values([
      { name: "Rigging & Fall Protection", validMonths: 12, createdAt: nowLocal() },
      { name: "CPR / First Aid", validMonths: 24, createdAt: nowLocal() },
      { name: "Drone Pilot (FAA Part 107)", validMonths: 24, createdAt: nowLocal() },
    ])
    .returning();
  const cert = Object.fromEntries(certRows.map((c) => [c.name, c]));
  await db.insert(positionCertifications).values({ positionId: pos["Utility"], certificationId: cert["Rigging & Fall Protection"].id });
  const who = (name: string) => personRows[ROSTER.findIndex((r) => r.name === name)].id;
  const held: [string, string, string][] = [
    ["Riley Carter", "Rigging & Fall Protection", addDays(start, -90)],
    ["Morgan Hayes", "Rigging & Fall Protection", addDays(start, -200)],
    ["Quinn Walker", "Rigging & Fall Protection", addDays(start, -353)],
    ["Reese Adams", "Rigging & Fall Protection", addDays(start, -370)],
    ["Alex Rivera", "CPR / First Aid", addDays(start, -400)],
    ["Casey Brooks", "CPR / First Aid", addDays(start, -120)],
    ["Taylor Nguyen", "Drone Pilot (FAA Part 107)", addDays(start, -150)],
  ];
  await db.insert(personCertifications).values(
    held.map(([name, certName, earnedOn]) => ({
      personId: who(name),
      certificationId: cert[certName].id,
      earnedOn,
      expiresOn: expiresFrom(earnedOn, cert[certName].validMonths!),
      note: certName === "Drone Pilot (FAA Part 107)" ? "Certificate #4410982" : null,
      updatedAt: nowLocal(),
    })),
  );

  // Achievements (Jake, 2026-10-26): Jake's three examples turned on, plus one given by hand. The automatic
  // ones unlock at the first check (opening Staff › Achievements runs it).
  const achRows = await db
    .insert(achievements)
    .values([
      {
        name: "Season Regular",
        description: "Worked 5 shifts this school year.",
        badge: "🎬",
        rule: "shifts",
        count: 5,
        period: "school_year",
        createdAt: nowLocal(),
      },
      {
        name: "Always On Time",
        description: "Turned in availability on time 2 months in a row.",
        badge: "📅",
        rule: "availability",
        count: 2,
        createdAt: nowLocal(),
      },
      {
        name: "New Seat",
        description: "Worked a first linear shift at a new position.",
        badge: "🎧",
        rule: "first_position",
        showTypeIds: [show["Linear broadcast"]],
        createdAt: nowLocal(),
      },
      { name: "Team Player", description: "Went above and beyond for the crew.", badge: "⭐", rule: "manual", createdAt: nowLocal() },
      {
        name: "Birthday Buddy",
        description: "Wished 5 coworkers a happy birthday.",
        badge: "🎂",
        rule: "birthday_wishes",
        count: 5,
        createdAt: nowLocal(),
      },
      {
        name: "Party Starter",
        description: "Wished 10 coworkers a happy birthday.",
        badge: "🎈",
        rule: "birthday_wishes",
        count: 10,
        createdAt: nowLocal(),
      },
      {
        name: "Birthday Champion",
        description: "Wished 20 coworkers a happy birthday.",
        badge: "🥳",
        rule: "birthday_wishes",
        count: 20,
        createdAt: nowLocal(),
      },
    ])
    .returning();
  await db.insert(personAchievements).values({
    achievementId: achRows.find((a) => a.name === "Team Player")!.id,
    personId: who("Taylor Nguyen"),
    ref: "by-hand",
    awardedAt: `${addDays(start, -3)} 10:00:00`,
    awardedById: personRows[0].id,
    note: "Thanks for covering three games in one weekend.",
  });

  await db.execute(
    sql`update people set employee_type_id = et.id from employee_types et where et.works_like = people.type and people.employee_type_id is null`,
  );

  return { people: personRows.length, events: plan.length + 2 };
}
