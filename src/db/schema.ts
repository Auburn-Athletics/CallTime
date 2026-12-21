import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

// Times are stored as wall-clock local time (no time zone). The pilot runs in
// one department, so every event and shift is in that department's local time.
const localTime = (name: string) => timestamp(name, { mode: "string" });

// Employment type: full-time staff, TES (temporary employee), or student worker.
export const personType = pgEnum("person_type", ["full_time", "tes", "student", "psc"]);

const bytea = customType<{ data: Uint8Array }>({ dataType: () => "bytea" });
// What a signed-in person can do. Employee: own profile, schedule and
// availability. Scheduler: also schedules and approves clock-outs for the show
// types and positions in their scheduler scope. Administrator: everything.
export const personRole = pgEnum("person_role", ["employee", "scheduler", "admin"]);

// Employee types (Staff › Employee Types, Jake 2026-10-21): the department's own names, each working like one of
// the four built-in kinds (people.type), which still decides pay, hour limits and the student fields.
export const employeeTypes = pgTable("employee_types", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  worksLike: personType("works_like").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  // Its own rules (Jake, 2026-11-01); null or blank follows what it works like.
  paid: boolean("paid"),
  /** "" = same as works like, "none" = no limit, else hours a week. */
  hourLimit: text("hour_limit").notNull().default(""),
  /** "" = same as works like, "banner" or "employee". */
  kronosId: text("kronos_id").notNull().default(""),
});

// Roles the department adds (Admin settings › Scheduling › Roles, Jake 2026-10-21): a name, the built-in role it
// starts from (employee or scheduler), and the administrator jobs it may also do (src/lib/role-powers.ts).
export const customRoles = pgTable("custom_roles", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  base: personRole("base").notNull(),
  powers: text("powers")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
});

// Rate types (Payroll › Show Type Rates, Jake 2026-10-21). The five built-in keys are hourly (Digital), vb,
// linear, football and wepav; the department's own are "c1", "c2"… and keep their amounts in extra_rates.
// A null name keeps the built-in name.
export const rateTypes = pgTable("rate_types", {
  key: text("key").primaryKey(),
  name: text("name"),
  perHour: boolean("per_hour").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const shiftStatus = pgEnum("shift_status", ["open", "offered", "confirmed", "declined"]);

// How an event is produced, e.g. "Linear broadcast" or "Football videoboard".
// Departments (plan: /mnt/project-files/plans/departments-plan.md). Phase 1, 2026-11-01: the tables
// exist and every row is department 1; nothing reads them yet. Phase 2 makes every query use them.
export const departments = pgTable("departments", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
const departmentId = () =>
  integer("department_id")
    .notNull()
    .default(1)
    .references(() => departments.id);

// Each department manages its own list.
export const showTypes = pgTable(
  "show_types",
  {
    id: serial("id").primaryKey(),
    // Which department it belongs to (departments plan, phase 1, 2026-11-01); everything is department 1 for now.
    departmentId: departmentId(),
    // Unique within a department (two departments can both have a Camera Training).
    name: text("name").notNull(),
    color: text("color").notNull().default("slate"),
    sortOrder: integer("sort_order").notNull().default(0),
    // Its pay gets its own Units and Adjusted Unit columns in Payroll › Pay Period instead of
    // counting with the rest (Jake, 2026-10-19: Auburn's WEP-AV; Special events on the demo).
    ownUnits: boolean("own_units").notNull().default(false),
    // The rate type it pays (Payroll › Show Type Rates). Null picks one by its name (src/lib/pay.ts payBasis).
    rateKey: text("rate_key"),
    // A training (Jake, 2026-11-01: a checkbox, where it used to go by "train" in the name).
    isTraining: boolean("is_training").notNull().default(false),
  },
  (t) => [unique("show_types_department_name_unique").on(t.departmentId, t.name)],
);

export const people = pgTable(
  "people",
  {
    id: serial("id").primaryKey(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    name: text("name")
      .notNull()
      .generatedAlwaysAs(sql`first_name || ' ' || last_name`),
    email: text("email"), // preferred email
    phone: text("phone"),
    bannerId: text("banner_id"), // Auburn student ID
    employeeId: text("employee_id"),
    // Month and day only (security review, 2026-11-18): stored in the year 2000 (BIRTHDAY_YEAR, a leap
    // year so Feb 29 fits); the year is never asked for or shown.
    birthday: date("birthday", { mode: "string" }),
    // Coworkers see the birthday only when the person turns this on, on their own profile.
    showBirthday: boolean("show_birthday").notNull().default(false),
    // When they agreed to location checks for automatic clock-out (null: never asked or said no).
    locationConsentAt: localTime("location_consent_at"),
    // Tab tips put away (Got It or Hide All Tips), remembered for the person, not the device (Nov 27 list, Jake).
    tipsHiddenAt: localTime("tips_hidden_at"),
    // Accessibility Settings (Dec 7 list, Jake): Text Size, High Contrast, Dark Mode, Reduced Motion and timers, as JSON text (src/lib/accessibility.ts).
    a11yPrefs: text("a11y_prefs"),
    // How an administrator or scheduler finishes signing in (Jake, 2026-11-30): "email" (password, then an emailed
    // code), "app" (password, then the authenticator app) or "face_id" (Face ID only; the password alone is refused).
    signInMethod: text("sign_in_method").notNull().default("email"),
    // Students' expected graduation (stored as the first of that month).
    graduationDate: date("graduation_date", { mode: "string" }),
    // The day they signed up or were added; schedulers can correct it for people
    // who worked here before the app existed.
    joinedOn: date("joined_on", { mode: "string" }).notNull().defaultNow(),
    type: personType("type").notNull().default("full_time"),
    // Their employee type by the department's name for it; type above is what that works like.
    employeeTypeId: integer("employee_type_id").references(() => employeeTypes.id, { onDelete: "set null" }),
    active: boolean("active").notNull().default(true),
    // False for profiles new hires created themselves until a scheduler approves them.
    approved: boolean("approved").notNull().default(true),
    notes: text("notes"),
    role: personRole("role").notNull().default("employee"),
    // A role the department added; role above is the built-in one it starts from.
    customRoleId: integer("custom_role_id").references(() => customRoles.id, { onDelete: "set null" }),
    // Most hours they can be scheduled in a week (0–29), set on their profile.
    // Empty means the department default for their type (Admin settings).
    weeklyHourLimit: integer("weekly_hour_limit"),
    // PSC staff can have their own hourly rate (Jake, 2026-10-15), in cents. When set it's what they're paid on every shift.
    pscRateCents: integer("psc_rate_cents"),
    // "Delete permanently" (Jake, 2026-10-15: keep everyone in reports for the year-end analysis) only
    // takes them off the Staff lists; their shifts, clock-ins and time sheets stay.
    removedAt: localTime("removed_at"),
    // When they first reviewed their notification settings (asked right after their first sign-in).
    notificationsSetAt: localTime("notifications_set_at"),
    // Quiet Hours (Jake, 2026-11-17): no push from quietFrom to quietTo ("HH:MM", department time); null = off.
    quietFrom: text("quiet_from"),
    quietTo: text("quiet_to"),
    // Secret part of the person's "My schedule" link. Opening that link is how
    // the scheduler knows they have seen their shifts (until sign-in exists).
    scheduleToken: text("schedule_token")
      .notNull()
      .unique()
      .default(sql`replace(gen_random_uuid()::text, '-', '')`),
    // Security review (2026-11-18): links are looked up by this SHA-256 hash of the token and stop working a year
    // after scheduleTokenCreatedAt. A database trigger keeps both in step with the token, and gives a new token
    // when someone is turned off or removed (drizzle/0062). The plaintext token stays for building links in emails.
    scheduleTokenHash: text("schedule_token_hash").notNull().default(""),
    scheduleTokenCreatedAt: localTime("schedule_token_created_at")
      .notNull()
      .default(sql`localtimestamp`),
    // Synced calendar feed (Jake, 2026-11-20): its own private link, looked up by this SHA-256 hash; the token is
    // kept encrypted so Profile can show it again. Empty until first needed; cleared when turned off or removed (drizzle/0067).
    calendarToken: text("calendar_token"),
    calendarTokenHash: text("calendar_token_hash"),
    // Every sign-in carries this number; raising it signs them out everywhere (security review, 2026-11-18).
    // Disabling or deleting someone raises it too (the people_end_sessions trigger, migration 0061).
    sessionVersion: integer("session_version").notNull().default(0),
    // Their Microsoft account's object id ("oid"), stored the first time they sign in with Microsoft.
    microsoftOid: text("microsoft_oid").unique(),
  },
  // Sign-in looks people up by email, ignoring capitals; one email belongs to one person (deleted people aside).
  (t) => [
    index("people_email_lower").on(sql`lower(${t.email})`),
    uniqueIndex("people_email_unique")
      .on(sql`lower(${t.email})`)
      .where(sql`${t.email} IS NOT NULL AND ${t.removedAt} IS NULL`),
    uniqueIndex("people_schedule_token_hash").on(t.scheduleTokenHash),
    uniqueIndex("people_calendar_token_hash").on(t.calendarTokenHash),
  ],
);

export const personPhotos = pgTable("person_photos", {
  personId: integer("person_id")
    .primaryKey()
    .references(() => people.id, { onDelete: "cascade" }),
  contentType: text("content_type").notNull(),
  data: bytea("data").notNull(),
  updatedAt: timestamp("updated_at", { mode: "string" }).notNull().defaultNow(),
});

export const positions = pgTable(
  "positions",
  {
    id: serial("id").primaryKey(),
    // Which department it belongs to (departments plan, phase 1, 2026-11-01); everything is department 1 for now.
    departmentId: departmentId(),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    // The department's hourly pay for the position, in cents. A person approved
    // for the position gets this rate copied onto their own record.
    hourlyRateCents: integer("hourly_rate_cents"),
    // The department's hourly pay for videoboard show types, in cents.
    vbRateCents: integer("vb_rate_cents"),
    // The department's flat pay per game for the position, in cents: one for
    // linear show types and one for football (see src/lib/pay.ts).
    linearRateCents: integer("linear_rate_cents"),
    footballRateCents: integer("football_rate_cents"),
    // WEP-AV shows (Special events on the demo) pay their own rate per hour (Jake, 2026-10-19).
    wepAvRateCents: integer("wep_av_rate_cents"),
    // Positions like Office Hours and Training pay one hourly rate whatever the
    // show type: hourly_rate_cents for students and tes_rate_cents for TES.
    hourlyOnly: boolean("hourly_only").notNull().default(false),
    tesRateCents: integer("tes_rate_cents"),
    // Amounts for the department's own rate types, in cents, by rate type key.
    extraRates: jsonb("extra_rates").$type<Record<string, number>>(),
    // How many a show type starts with when this position is added to it (Jake, 2026-10-21); null = 1.
    defaultCount: integer("default_count"),
    // Only on some games, like Observe (Jake, 2026-11-01): new games start with it unchecked.
    someGames: boolean("some_games").notNull().default(false),
  },
  (t) => [unique("positions_department_name_unique").on(t.departmentId, t.name)],
);

// Which positions a person is qualified to work.
export const personPositions = pgTable(
  "person_positions",
  {
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    positionId: integer("position_id")
      .notNull()
      .references(() => positions.id, { onDelete: "cascade" }),
    // This person's digital and VB hourly, linear (per game) and football (per game) pay for the position, in cents.
    hourlyRateCents: integer("hourly_rate_cents"),
    vbRateCents: integer("vb_rate_cents"),
    linearRateCents: integer("linear_rate_cents"),
    footballRateCents: integer("football_rate_cents"),
    wepAvRateCents: integer("wep_av_rate_cents"),
    extraRates: jsonb("extra_rates").$type<Record<string, number>>(),
  },
  (t) => [primaryKey({ columns: [t.personId, t.positionId] })],
);

// Show levels: the show types a person is approved to work in each of their
// positions (Jake, 2026-10-13), e.g. Camera on every show type but Director
// only on digital broadcasts.
export const personPositionShowTypes = pgTable(
  "person_position_show_types",
  {
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    positionId: integer("position_id")
      .notNull()
      .references(() => positions.id, { onDelete: "cascade" }),
    showTypeId: integer("show_type_id")
      .notNull()
      .references(() => showTypes.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.personId, t.positionId, t.showTypeId] })],
);

// Before show levels: which show types a person was approved to work, for
// every position at once. No longer read; person_position_show_types replaced it.
export const personShowTypes = pgTable(
  "person_show_types",
  {
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    showTypeId: integer("show_type_id")
      .notNull()
      .references(() => showTypes.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.personId, t.showTypeId] })],
);

// Dates a person has said they cannot work.
// "cancelled": the employee took their own request back, pending or already approved (Dec 1 list, Jake).
export const leaveStatus = pgEnum("leave_status", ["pending", "approved", "denied", "cancelled"]);

// Time off a crew member asks for. Approving it marks each day unavailable.
export const leaveRequests = pgTable(
  "leave_requests",
  {
    id: serial("id").primaryKey(),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    startDay: date("start_day", { mode: "string" }).notNull(),
    endDay: date("end_day", { mode: "string" }).notNull(),
    notes: text("notes"),
    status: leaveStatus("status").notNull().default("pending"),
    createdAt: localTime("created_at").notNull(),
    decidedAt: localTime("decided_at"),
  },
  (t) => [index("leave_requests_person").on(t.personId)],
);

export const unavailability = pgTable(
  "unavailability",
  {
    id: serial("id").primaryKey(),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    reason: text("reason"),
    // Set when the day came from approved leave, so undoing the leave frees it.
    leaveRequestId: integer("leave_request_id").references(() => leaveRequests.id, { onDelete: "cascade" }),
  },
  (t) => [uniqueIndex("unavailability_person_day").on(t.personId, t.day), index("unavailability_day").on(t.day)],
);

// Times someone isn't available, from the Availability tab. One row can repeat
// on chosen weekdays (a class schedule) until an optional end date.
export const availabilitySlots = pgTable(
  "availability_slots",
  {
    id: serial("id").primaryKey(),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    startDay: date("start_day", { mode: "string" }).notNull(),
    // "HH:MM", 24-hour. Both empty means all day.
    startTime: text("start_time"),
    endTime: text("end_time"),
    // Weekdays it repeats on, 0 = Sunday, as "1,3,5". Empty means just startDay.
    repeatDays: text("repeat_days").notNull().default(""),
    untilDay: date("until_day", { mode: "string" }),
    notes: text("notes"),
    createdAt: localTime("created_at")
      .notNull()
      .default(sql`now()`),
    // Last edit, for the Late Availability report (empty when never edited).
    updatedAt: localTime("updated_at"),
  },
  (t) => [index("availability_slots_person").on(t.personId)],
);

// The positions a show type normally needs, with how many of each. Creating
// a game of that show type offers these positions.
export const showTypePositions = pgTable(
  "show_type_positions",
  {
    showTypeId: integer("show_type_id")
      .notNull()
      .references(() => showTypes.id, { onDelete: "cascade" }),
    positionId: integer("position_id")
      .notNull()
      .references(() => positions.id, { onDelete: "cascade" }),
    count: integer("count").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.showTypeId, t.positionId] })],
);

export const events = pgTable(
  "events",
  {
    id: serial("id").primaryKey(),
    // Which department it belongs to (departments plan, phase 1, 2026-11-01); everything is department 1 for now.
    departmentId: departmentId(),
    title: text("title").notNull(),
    showTypeId: integer("show_type_id").references(() => showTypes.id, { onDelete: "set null" }),
    sport: text("sport"),
    venue: text("venue"),
    outlet: text("outlet"), // network or stream, e.g. "SEC Network+"
    callTime: localTime("call_time").notNull(),
    startsAt: localTime("starts_at").notNull(),
    endsAt: localTime("ends_at").notNull(),
    notes: text("notes"),
    // A game with two crews (e.g. broadcast and videoboard) is one event per
    // show type, sharing groupId = the first event's id. Null for a single crew.
    groupId: integer("group_id").references((): AnyPgColumn => events.id, { onDelete: "set null" }),
    // Show Levels (Jake, 2026-11-26): the level a linear show was given, 1 to 5 (src/lib/show-levels.ts). Null for none.
    showLevel: smallint("show_level"),
    // Show Formats (Jake, 2026-11-26): the format a crew was made with, e.g. "PCR-C" (src/lib/show-formats.ts). Null for the usual crew.
    showFormat: varchar("show_format", { length: 30 }),
    // Add Game (Nov 27 list, Jake): the other team, and "home" or "away". Null when not a sports game.
    opponent: varchar("opponent", { length: 80 }),
    homeAway: varchar("home_away", { length: 4 }),
  },
  (t) => [index("events_call_time").on(t.callTime), index("events_group").on(t.groupId)],
);

// One position to fill on one event. Shift times default to the event's
// call time and end time; hours worked come from these.
export const shifts = pgTable(
  "shifts",
  {
    id: serial("id").primaryKey(),
    // Which department it belongs to (departments plan, phase 1, 2026-11-01); everything is department 1 for now.
    departmentId: departmentId(),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    positionId: integer("position_id")
      .notNull()
      .references(() => positions.id),
    personId: integer("person_id").references(() => people.id, { onDelete: "set null" }),
    status: shiftStatus("status").notNull().default("open"),
    startsAt: localTime("starts_at").notNull(),
    endsAt: localTime("ends_at").notNull(),
    // When the person on the shift first saw it; cleared when the person or the times change.
    seenAt: localTime("seen_at"),
    // Set when the scheduler publishes it. Crew only see published shifts;
    // changing the person or times puts the shift back to unpublished.
    publishedAt: localTime("published_at"),
    // An open shift: posted for qualified, available crew to pick up themselves
    // (stays true after someone picks it up).
    pickup: boolean("pickup").notNull().default(false),
    // Published at least once, so publishing it again tells the person it changed.
    everPublished: boolean("ever_published").notNull().default(false),
    // Released by the person on it: it stays theirs until someone qualified and
    // free picks it up. releasedAt is cleared on pickup; releasedById stays so
    // the game shows who it was picked up from.
    releasedById: integer("released_by_id").references(() => people.id, { onDelete: "set null" }),
    releasedAt: localTime("released_at"),
    releaseNote: text("release_note"),
    // The coworkers the person chose to send the release to; only they can pick
    // it up. Null for releases made before choosing existed (anyone eligible).
    releasedTo: integer("released_to").array(),
    // Attendance (Jake, 2026-11-13): "no_show" or "excused", marked by an administrator after the shift
    // started. Cleared when the shift goes to someone else (a trigger, migration 0057). Left out of pay.
    attendance: text("attendance").$type<"no_show" | "excused">(),
    attendanceNote: text("attendance_note"),
    attendanceAt: localTime("attendance_at"),
    attendanceById: integer("attendance_by_id").references((): AnyPgColumn => people.id, { onDelete: "set null" }),
    // Running Late (Jake, 2026-11-17): the person tapped Running Late on game day and said by how many minutes.
    // Cleared when the shift goes to someone else (the same trigger as attendance, migration 0060_nov17_features).
    runningLateMinutes: integer("running_late_minutes"),
    runningLateAt: localTime("running_late_at"),
  },
  (t) => [index("shifts_event").on(t.eventId), index("shifts_person_starts").on(t.personId, t.startsAt), index("shifts_starts").on(t.startsAt)],
);

// Every time someone releases a shift, with their reason and how it ended, for
// the Released Shifts report (Jake, 2026-10-15). `label` keeps the game,
// position and time readable after the shift or game is deleted.
export const shiftReleases = pgTable(
  "shift_releases",
  {
    id: serial("id").primaryKey(),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    shiftId: integer("shift_id").references(() => shifts.id, { onDelete: "set null" }),
    eventId: integer("event_id").references(() => events.id, { onDelete: "set null" }),
    label: text("label").notNull(),
    note: text("note"),
    releasedAt: localTime("released_at").notNull(),
    // Empty while it's still released; "picked_up" or "taken_back" once that happens.
    outcome: text("outcome"),
    pickedUpById: integer("picked_up_by_id").references(() => people.id, { onDelete: "set null" }),
    endedAt: localTime("ended_at"),
  },
  (t) => [index("shift_releases_person").on(t.personId), index("shift_releases_at").on(t.releasedAt)],
);

// An employee asking to work a released or open shift (Jake, 2026-10-15). It
// waits for an administrator to approve it from the dashboard's header buttons.
// Everything that happens to a shift, for Shift History on the crew picker (Jake, 2026-10-16).
// Written by a database trigger on shifts (drizzle/0034_shift_history.sql), so every change is
// caught wherever it comes from. Kept after a shift is deleted, so no foreign keys. `at` is
// department-local time; empty for what was already true when history began.
export const shiftHistory = pgTable(
  "shift_history",
  {
    id: serial("id").primaryKey(),
    shiftId: integer("shift_id").notNull(),
    eventId: integer("event_id").notNull(),
    positionId: integer("position_id").notNull(),
    // created, assigned, removed, times, posted_open, published, seen, released, taken_back, picked_up, deleted
    kind: text("kind").notNull(),
    personId: integer("person_id"),
    // picked_up: who it came from.
    otherPersonId: integer("other_person_id"),
    // created and times: "start|end"; released: the reason.
    detail: text("detail"),
    at: localTime("at"),
  },
  (t) => [index("shift_history_event").on(t.eventId, t.positionId)],
);

// Shift swaps (Jake, 2026-10-20): someone offers one of their shifts for a coworker's. The coworker
// accepts ("asked" → "accepted"), then an administrator approves ("approved") and the two trade.
// "declined" (by the coworker or an administrator) and "cancelled" (by the asker, or when a shift changes) end it.
export const swapStatus = pgEnum("swap_status", ["asked", "accepted", "approved", "declined", "cancelled"]);
export const shiftSwaps = pgTable(
  "shift_swaps",
  {
    id: serial("id").primaryKey(),
    requesterId: integer("requester_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    partnerId: integer("partner_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    // The asker's shift and the coworker's shift they'd trade it for.
    fromShiftId: integer("from_shift_id")
      .notNull()
      .references(() => shifts.id, { onDelete: "cascade" }),
    toShiftId: integer("to_shift_id")
      .notNull()
      .references(() => shifts.id, { onDelete: "cascade" }),
    note: text("note"),
    status: swapStatus("status").notNull().default("asked"),
    createdAt: localTime("created_at").notNull(),
    answeredAt: localTime("answered_at"),
    decidedAt: localTime("decided_at"),
  },
  (t) => [
    index("shift_swaps_status").on(t.status),
    // One open request per pair of shifts, even when the button is tapped twice (2026-10-25).
    uniqueIndex("shift_swaps_one_open")
      .on(t.fromShiftId, t.toShiftId)
      .where(sql`${t.status} in ('asked', 'accepted')`),
  ],
);

export const pickupRequests = pgTable(
  "pickup_requests",
  {
    id: serial("id").primaryKey(),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    positionId: integer("position_id")
      .notNull()
      .references(() => positions.id, { onDelete: "cascade" }),
    // The released shift asked for; empty for an open shift (any open spot for the position on that game).
    shiftId: integer("shift_id").references(() => shifts.id, { onDelete: "cascade" }),
    status: leaveStatus("status").notNull().default("pending"),
    createdAt: localTime("created_at").notNull(),
    decidedAt: localTime("decided_at"),
  },
  (t) => [
    index("pickup_requests_status").on(t.status),
    // One pending request per person and shift, even when the button is tapped twice (2026-10-25).
    uniqueIndex("pickup_requests_one_pending")
      .on(t.personId, t.eventId, t.positionId, sql`coalesce(${t.shiftId}, 0)`)
      .where(sql`${t.status} = 'pending'`),
  ],
);

// Clock-ins and clock-outs. A punch links to the shift it was for when there
// is one; clockOut stays empty while the person is on the clock.
export const timePunches = pgTable(
  "time_punches",
  {
    id: serial("id").primaryKey(),
    // Which department it belongs to (departments plan, phase 1, 2026-11-01); everything is department 1 for now.
    departmentId: departmentId(),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    shiftId: integer("shift_id").references(() => shifts.id, { onDelete: "set null" }),
    clockIn: localTime("clock_in").notNull(),
    clockOut: localTime("clock_out"),
    // Who recorded it: the crew member from their phone, or a scheduler by hand.
    source: text("source").notNull().default("self"),
    // What they worked, when a scheduler adds the time by hand (or from the shift).
    showTypeId: integer("show_type_id").references(() => showTypes.id, { onDelete: "set null" }),
    positionId: integer("position_id").references(() => positions.id, { onDelete: "set null" }),
    notes: text("notes"),
    // Set when an admin approves the finished time for payroll. Editing the
    // times clears it so the change gets approved again.
    approvedAt: localTime("approved_at"),
    // When the person was reminded they're still on the clock long after their shift (sent once).
    remindedAt: localTime("reminded_at"),
    // Breaks (Jake, 2026-10-15): seconds of finished breaks, and when the one going on now started.
    // Worked time is clock in to clock out minus breaks.
    breakSeconds: integer("break_seconds").notNull().default(0),
    breakStartedAt: localTime("break_started_at"),
    // Minutes east of UTC when a live clock-in or clock-out happened (security review, 2026-11-18; migration 0063), so
    // the repeated hour when clocks fall back is read right. Empty for times typed by hand: those read the first pass.
    clockInOffset: smallint("clock_in_offset"),
    clockOutOffset: smallint("clock_out_offset"),
  },
  (t) => [
    index("time_punches_person_clock_in").on(t.personId, t.clockIn),
    index("time_punches_clock_in").on(t.clockIn),
    index("time_punches_shift").on(t.shiftId),
    // One open clock-in per person, so a double tap can't put someone on the clock twice.
    uniqueIndex("time_punches_one_open")
      .on(t.personId)
      .where(sql`${t.clockOut} is null`),
  ],
);

// Messages to crew members, such as "your schedule was published". Shown on
// their My schedule page, and emailed when an email service is set up.
export const notifications = pgTable(
  "notifications",
  {
    id: serial("id").primaryKey(),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    message: text("message").notNull(),
    createdAt: localTime("created_at").notNull(),
    emailedAt: localTime("emailed_at"),
    // When they saw it on the Notifications page (Nov 27 list, Jake); null while unread.
    readAt: localTime("read_at"),
    // Where the notification's item is (Dec 1 list, Jake: notifications link to their item); null on older ones.
    path: text("path"),
  },
  (t) => [index("notifications_person_created").on(t.personId, t.createdAt)],
);

// Key documents admins share with the whole department (handbooks, call
// sheets, parking maps), shown on the dashboard.
export const documents = pgTable("documents", {
  id: serial("id").primaryKey(),
  // Which department it belongs to (departments plan, phase 1, 2026-11-01); everything is department 1 for now.
  departmentId: departmentId(),
  title: text("title").notNull(),
  fileName: text("file_name").notNull(),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  data: bytea("data").notNull(),
  uploadedAt: timestamp("uploaded_at", { mode: "string" }).notNull().defaultNow(),
});

export type ShowType = typeof showTypes.$inferSelect;
export type Person = typeof people.$inferSelect;
export type Position = typeof positions.$inferSelect;
export type Event = typeof events.$inferSelect;
export type Shift = typeof shifts.$inferSelect;
export type ShiftStatus = (typeof shiftStatus.enumValues)[number];
export type PersonType = (typeof personType.enumValues)[number];
// One-time sign-in codes sent by email. Only a hash of the code is stored.
export const loginCodes = pgTable(
  "login_codes",
  {
    id: serial("id").primaryKey(),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    expiresAt: localTime("expires_at").notNull(),
    attempts: integer("attempts").notNull().default(0),
    usedAt: localTime("used_at"),
    createdAt: localTime("created_at").notNull(),
    // Set for a code sent to confirm a new email from Profile; such a code never signs anyone in.
    newEmail: text("new_email"),
  },
  (t) => [index("login_codes_person").on(t.personId)],
);

export type AvailabilitySlot = typeof availabilitySlots.$inferSelect;

// The show types and positions a scheduler may schedule and approve clock-outs for.
export const schedulerShowTypes = pgTable(
  "scheduler_show_types",
  {
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    showTypeId: integer("show_type_id")
      .notNull()
      .references(() => showTypes.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.personId, t.showTypeId] })],
);

export const schedulerPositions = pgTable(
  "scheduler_positions",
  {
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    positionId: integer("position_id")
      .notNull()
      .references(() => positions.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.personId, t.positionId] })],
);

// Department-wide settings an administrator changes on Admin settings (e.g. "navColor").
export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export type Role = (typeof personRole.enumValues)[number];

// How each person wants to hear about things. Everything is on by default; a
// row here turns one alert off for one way of being notified.
export const notifyChannel = pgEnum("notify_channel", ["sms", "email", "push"]);
// released, pickup_asked, leave_asked, poll_results and cert_expiring_admin go to administrators only (Jake, 2026-10-21).
export const notifyEvent = pgEnum("notify_event", [
  "published",
  "changed",
  "pickup",
  "shift24h",
  "shift60m",
  "clockout",
  "released",
  "pickup_asked",
  "leave_asked",
  "poll_results",
  "cert_expiring",
  "cert_expiring_admin",
  "achievement",
  // Jake, 2026-10-27: a greeting on your birthday, and a coworker wishing you a happy one.
  "birthday",
  "birthday_wish",
  // Jake, 2026-11-13: a warning at 3 tardies in a semester, to the employee and to administrators.
  "tardy",
  "tardy_admin",
  // Jake, 2026-11-17: a crew member taps Running Late on game day; administrators hear about it.
  "running_late",
  // Jake, 2026-11-18: 3 days and 1 day before availability is due, to anyone who hasn't put it in.
  "availability_due",
]);

export const notificationOptOuts = pgTable(
  "notification_opt_outs",
  {
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    channel: notifyChannel("channel").notNull(),
    event: notifyEvent("event").notNull(),
  },
  (t) => [primaryKey({ columns: [t.personId, t.channel, t.event] })],
);

// Browsers and phones that accepted push notifications, one row per device.
export const pushSubscriptions = pgTable("push_subscriptions", {
  id: serial("id").primaryKey(),
  personId: integer("person_id")
    .notNull()
    .references(() => people.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: localTime("created_at").notNull(),
});

// Passwords (Jake, 2026-10-21): set right after the first emailed-code sign-in.
// Kept apart from people so a hash never rides along with a person's row.
export const passwords = pgTable("passwords", {
  personId: integer("person_id")
    .primaryKey()
    .references(() => people.id, { onDelete: "cascade" }),
  hash: text("hash").notNull(), // scrypt$<salt>$<key>, both base64url
  setAt: localTime("set_at").notNull(),
  // Wrong passwords in a row; at the limit, password sign-in waits until lockedUntil.
  failures: integer("failures").notNull().default(0),
  lockedUntil: localTime("locked_until"),
});

// Face ID / Touch ID / fingerprint sign-in (passkeys, Jake 2026-10-21), one row per device.
export const passkeys = pgTable("passkeys", {
  id: text("id").primaryKey(), // the credential ID, base64url
  personId: integer("person_id")
    .notNull()
    .references(() => people.id, { onDelete: "cascade" }),
  publicKey: text("public_key").notNull(), // base64url
  counter: integer("counter").notNull().default(0),
  transports: text("transports").array(),
  deviceName: text("device_name").notNull(),
  createdAt: localTime("created_at").notNull(),
  lastUsedAt: localTime("last_used_at"),
});

// 2-Step Sign-In with an authenticator app (Jake, 2026-11-20; src/lib/two-step.ts), one row per person.
// The secret is encrypted (src/lib/secret-box.ts); backup codes are kept only as hashes, each removed once used.
export const twoStep = pgTable("two_step", {
  personId: integer("person_id")
    .primaryKey()
    .references(() => people.id, { onDelete: "cascade" }),
  secret: text("secret").notNull(),
  // Null while it's being set up (the app's first code not yet typed); 2-step is on once it's set.
  confirmedAt: localTime("confirmed_at"),
  // The 30-second step of the last app code that worked, so a code can't be used twice.
  lastStep: integer("last_step").notNull().default(0),
  backupCodes: text("backup_codes")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  createdAt: localTime("created_at").notNull(),
});

// Face ID challenges (security review, 2026-11-18): each one works once, for a few minutes.
// The browser's cookie only names the row.
export const passkeyChallenges = pgTable(
  "passkey_challenges",
  {
    id: text("id").primaryKey(),
    challenge: text("challenge").notNull(),
    personId: integer("person_id").references(() => people.id, { onDelete: "cascade" }),
    expiresAt: localTime("expires_at").notNull(),
    usedAt: localTime("used_at"),
  },
  (t) => [index("passkey_challenges_expires").on(t.expiresAt)],
);

// Shift reminders already sent, so each goes out once.
export const shiftReminders = pgTable(
  "shift_reminders",
  {
    shiftId: integer("shift_id")
      .notNull()
      .references(() => shifts.id, { onDelete: "cascade" }),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    kind: notifyEvent("kind").notNull(),
    sentAt: localTime("sent_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.shiftId, t.personId, t.kind] })],
);

export type NotifyChannel = (typeof notifyChannel.enumValues)[number];
export type NotifyEvent = (typeof notifyEvent.enumValues)[number];

// Private staff notes (Jake, 2026-11-20): what schedulers and administrators write about someone on Staff › Employees
// and their profile. Employees never see them. They're kept in their own table, not on people, so they never travel
// with a person's row to a screen employees see; only src/lib/data/staff-notes.ts reads them, for schedulers and up.
export const staffNotes = pgTable(
  "staff_notes",
  {
    id: serial("id").primaryKey(),
    departmentId: departmentId(),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    // Who saved it last; kept as a name too so it still reads after they're deleted.
    updatedById: integer("updated_by_id").references(() => people.id, { onDelete: "set null" }),
    updatedByName: text("updated_by_name"),
    updatedAt: localTime("updated_at").notNull(),
  },
  (t) => [unique("staff_notes_department_person_unique").on(t.departmentId, t.personId)],
);

// Who changed what: crew changes, publishing, releases and pickups, time
// sheet edits and approvals, roles and accounts. Shown on Admin settings › Activity.
export const auditLog = pgTable(
  "audit_log",
  {
    id: serial("id").primaryKey(),
    // Which department it belongs to (departments plan, phase 1, 2026-11-01); everything is department 1 for now.
    departmentId: departmentId(),
    at: localTime("at").notNull(),
    // Who did it; kept as a name too so the entry still reads after they're deleted.
    actorId: integer("actor_id").references(() => people.id, { onDelete: "set null" }),
    actorName: text("actor_name"),
    // A short key such as "crew.saved" or "punch.approved", and a sentence for people.
    action: text("action").notNull(),
    summary: text("summary").notNull(),
    eventId: integer("event_id"),
    personId: integer("person_id"),
  },
  (t) => [index("audit_log_at").on(t.at), index("audit_log_event").on(t.eventId), index("audit_log_person").on(t.personId)],
);

// Dashboard polls (Jake, 2026-10-21): an administrator asks a question with answer choices,
// open between two times. Everyone votes once (and can change it while it's open); when it
// closes the results are emailed to the administrators, once.
export const polls = pgTable("polls", {
  id: serial("id").primaryKey(),
  // Which department it belongs to (departments plan, phase 1, 2026-11-01); everything is department 1 for now.
  departmentId: departmentId(),
  question: text("question").notNull(),
  // Hides who picked what from administrators: only the counts show.
  anonymous: boolean("anonymous").notNull().default(false),
  // Who it asks (Jake, 2026-10-21): null is every employee, otherwise the people qualified for these positions.
  positionIds: integer("position_ids").array(),
  opensAt: localTime("opens_at").notNull(),
  closesAt: localTime("closes_at").notNull(),
  createdById: integer("created_by_id").references(() => people.id, { onDelete: "set null" }),
  createdAt: localTime("created_at").notNull(),
  resultsSentAt: localTime("results_sent_at"),
});

export const pollChoices = pgTable("poll_choices", {
  id: serial("id").primaryKey(),
  pollId: integer("poll_id")
    .notNull()
    .references(() => polls.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const pollVotes = pgTable(
  "poll_votes",
  {
    pollId: integer("poll_id")
      .notNull()
      .references(() => polls.id, { onDelete: "cascade" }),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    choiceId: integer("choice_id")
      .notNull()
      .references(() => pollChoices.id, { onDelete: "cascade" }),
    votedAt: localTime("voted_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.pollId, t.personId] })],
);

// Certifications (Jake, 2026-10-21): licenses and trainings like an FAA drone license or
// rigging safety. A position can require some; people without a current one aren't
// offered that position, and they and the administrators are warned before one expires.
export const certifications = pgTable("certifications", {
  id: serial("id").primaryKey(),
  // Which department it belongs to (departments plan, phase 1, 2026-11-01); everything is department 1 for now.
  departmentId: departmentId(),
  name: text("name").notNull().unique(),
  // How long one lasts from the day it's earned; empty means it never expires.
  validMonths: integer("valid_months"),
  createdAt: localTime("created_at").notNull(),
});

// The certifications someone needs, current, to work a position.
export const positionCertifications = pgTable(
  "position_certifications",
  {
    positionId: integer("position_id")
      .notNull()
      .references(() => positions.id, { onDelete: "cascade" }),
    certificationId: integer("certification_id")
      .notNull()
      .references(() => certifications.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.positionId, t.certificationId] })],
);

// One person's certification: the latest one they've earned (a renewal replaces it).
export const personCertifications = pgTable(
  "person_certifications",
  {
    id: serial("id").primaryKey(),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    certificationId: integer("certification_id")
      .notNull()
      .references(() => certifications.id, { onDelete: "cascade" }),
    earnedOn: date("earned_on", { mode: "string" }),
    // The last day it's good for; empty means it doesn't expire.
    expiresOn: date("expires_on", { mode: "string" }),
    note: text("note"),
    // A photo or PDF of the card or certificate.
    proofName: text("proof_name"),
    proofType: text("proof_type"),
    proof: bytea("proof"),
    updatedAt: localTime("updated_at").notNull(),
    // When the "expires soon" and "expired" alerts went out; cleared when the dates change.
    warnedAt: localTime("warned_at"),
    expiredNoticeAt: localTime("expired_notice_at"),
  },
  (t) => [uniqueIndex("person_certifications_person_cert").on(t.personId, t.certificationId)],
);

// Leave Feedback and Request a Feature messages, kept for the Wednesday "What Changed This Week"
// email (Jake, 2026-10-21). They're still emailed when sent.
export const feedback = pgTable("feedback", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(), // "feedback" or "feature"
  name: text("name").notNull(),
  message: text("message").notNull(),
  personId: integer("person_id").references(() => people.id, { onDelete: "set null" }),
  sentAt: localTime("sent_at").notNull(),
});

// Errors from the server and from people's browsers (Admin settings › Errors, 2026-10-25), kept 30 days.
// "source" is "server" or "browser"; "digest" is the code shown on the error page.
export const errorLog = pgTable(
  "error_log",
  {
    id: serial("id").primaryKey(),
    at: localTime("at").notNull(),
    source: text("source").notNull(),
    path: text("path"),
    message: text("message").notNull(),
    digest: text("digest"),
    personId: integer("person_id").references(() => people.id, { onDelete: "set null" }),
  },
  (t) => [index("error_log_at").on(t.at)],
);

// Counters for rate limits (src/lib/rate-limit.ts), shared by every server copy.
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true, mode: "string" }).notNull(),
  hits: integer("hits").notNull(),
});

// Achievements (Jake, 2026-10-26): badges administrators make for their staff. "manual" ones are
// given by hand; the others unlock on their own (src/lib/achievements.ts) and can be given by hand too.
// birthday_wishes (Jake, 2026-10-27): wished this many coworkers a happy birthday.
export const achievementRule = ["manual", "shifts", "availability", "first_position", "birthday_wishes"] as const;
export type AchievementRule = (typeof achievementRule)[number];
export const achievements = pgTable("achievements", {
  id: serial("id").primaryKey(),
  // Which department it belongs to (departments plan, phase 1, 2026-11-01); everything is department 1 for now.
  departmentId: departmentId(),
  name: text("name").notNull(),
  description: text("description"),
  // An emoji shown as the badge.
  badge: text("badge").notNull().default("🏆"),
  rule: text("rule").$type<AchievementRule>().notNull().default("manual"),
  // shifts: how many; availability: months in a row.
  count: integer("count"),
  // shifts: "school_year" (Aug 1 – Jul 31), "calendar_year" or "all_time".
  period: text("period"),
  // shifts and first_position: only these show types (empty = any; Jake, 2026-10-26: several, so trainings and
  // Office Hours can be left out) and this position (null = any).
  showTypeIds: integer("show_type_ids").array().notNull().default([]),
  positionId: integer("position_id").references(() => positions.id, { onDelete: "set null" }),
  active: boolean("active").notNull().default(true),
  createdAt: localTime("created_at").notNull(),
});

export const personAchievements = pgTable(
  "person_achievements",
  {
    id: serial("id").primaryKey(),
    achievementId: integer("achievement_id")
      .notNull()
      .references(() => achievements.id, { onDelete: "cascade" }),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    // What it was earned for, so it's earned once each: the school year ("2026-27"), the position, or "" for once ever.
    ref: text("ref").notNull().default(""),
    detail: text("detail"),
    awardedAt: localTime("awarded_at").notNull(),
    // Null when it unlocked on its own.
    awardedById: integer("awarded_by_id").references(() => people.id, { onDelete: "set null" }),
    note: text("note"),
  },
  (t) => [uniqueIndex("person_achievements_once").on(t.achievementId, t.personId, t.ref), index("person_achievements_person").on(t.personId)],
);

// Wish Happy Birthday on the Dashboard's birthday banner (Jake, 2026-10-27): once per coworker per year.
export const birthdayWishes = pgTable(
  "birthday_wishes",
  {
    id: serial("id").primaryKey(),
    fromPersonId: integer("from_person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    toPersonId: integer("to_person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    year: integer("year").notNull(),
    wishedAt: localTime("wished_at").notNull(),
  },
  (t) => [uniqueIndex("birthday_wishes_once").on(t.fromPersonId, t.toPersonId, t.year), index("birthday_wishes_to").on(t.toPersonId, t.year)],
);

// Pay for This Game (Jake, 2026-10-29): a different rate for one position on one game (a holiday
// or school break bonus), in the game's own rate type. Full-time staff still aren't paid.
export const eventPayRates = pgTable(
  "event_pay_rates",
  {
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    positionId: integer("position_id")
      .notNull()
      .references(() => positions.id, { onDelete: "cascade" }),
    rateCents: integer("rate_cents").notNull(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.positionId] })],
);

// Sports on a show type (Jake, 2026-10-29): videoboard positions vary by sport, so New Game asks
// which sport and starts with that sport's positions.
export const showTypeSports = pgTable(
  "show_type_sports",
  {
    id: serial("id").primaryKey(),
    showTypeId: integer("show_type_id")
      .notNull()
      .references(() => showTypes.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
  },
  (t) => [uniqueIndex("show_type_sports_name").on(t.showTypeId, sql`lower(${t.name})`)],
);

export const showTypeSportPositions = pgTable(
  "show_type_sport_positions",
  {
    sportId: integer("sport_id")
      .notNull()
      .references(() => showTypeSports.id, { onDelete: "cascade" }),
    positionId: integer("position_id")
      .notNull()
      .references(() => positions.id, { onDelete: "cascade" }),
    count: integer("count").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.sportId, t.positionId] })],
);

// Shift Details (Jake, 2026-10-30): where to start, whether the event needs a pass, and the dress code,
// per show type. A row with a sport is for that sport's games and wins over the show type's own row.
export const shiftDetailTemplates = pgTable(
  "shift_detail_templates",
  {
    id: serial("id").primaryKey(),
    showTypeId: integer("show_type_id")
      .notNull()
      .references(() => showTypes.id, { onDelete: "cascade" }),
    /** Blank for every game of the show type. */
    sport: text("sport").notNull().default(""),
    startAt: text("start_at").notNull().default(""),
    /** "yes", "no", or blank when not set. */
    pass: text("pass").notNull().default(""),
    passNote: text("pass_note").notNull().default(""),
    dressCode: text("dress_code").notNull().default(""),
    updatedAt: timestamp("updated_at", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("shift_detail_templates_key").on(t.showTypeId, sql`lower(${t.sport})`)],
);

// Position Checklists (Jake, 2026-12-08): the checklist for a position, read from an uploaded PDF or Word file.
// `sections` is JSON text (see src/lib/checklist-types.ts). A1 has one for linear and one for digital shows.
export const positionChecklists = pgTable(
  "position_checklists",
  {
    id: serial("id").primaryKey(),
    departmentId: departmentId(),
    positionId: integer("position_id")
      .notNull()
      .references(() => positions.id, { onDelete: "cascade" }),
    /** "any", "linear" or "digital". */
    variant: text("variant").notNull().default("any"),
    title: text("title").notNull(),
    sourceName: text("source_name").notNull().default(""),
    sections: text("sections").notNull(),
    updatedAt: timestamp("updated_at", { mode: "string" }).notNull().defaultNow(),
    updatedById: integer("updated_by_id").references(() => people.id, { onDelete: "set null" }),
  },
  (t) => [uniqueIndex("position_checklists_key").on(t.positionId, t.variant)],
);

// What one person has ticked (or written in a Notes box) on one shift's checklist; private to them and gone 90 days after.
export const checklistProgress = pgTable(
  "checklist_progress",
  {
    id: serial("id").primaryKey(),
    shiftId: integer("shift_id")
      .notNull()
      .references(() => shifts.id, { onDelete: "cascade" }),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    itemKey: text("item_key").notNull(),
    /** Only for a Notes box. */
    note: text("note"),
    checkedAt: timestamp("checked_at", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [unique("checklist_progress_key").on(t.shiftId, t.personId, t.itemKey), index("checklist_progress_checked").on(t.checkedAt)],
);

// Production Books (Jake, 2026-12-09): what was read from a game's production book (.xlsx), one per game. `eventId` is the
// game's first crew (events.groupId, else its own id). `data` is JSON (see src/lib/production-book.ts); the file isn't kept.
export const productionBooks = pgTable(
  "production_books",
  {
    id: serial("id").primaryKey(),
    departmentId: departmentId(),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    awayTeam: text("away_team").notNull(),
    sport: text("sport").notNull().default(""),
    sourceName: text("source_name").notNull().default(""),
    data: text("data").notNull(),
    uploadedAt: timestamp("uploaded_at", { mode: "string" }).notNull().defaultNow(),
    uploadedById: integer("uploaded_by_id").references(() => people.id, { onDelete: "set null" }),
  },
  (t) => [uniqueIndex("production_books_event").on(t.eventId)],
);

// Season Templates (Jake, 2026-11-20): what every game of a season has in common, so a season imports from a
// file of dates, opponents and start times (or the sport's .ics calendar). Times are minutes.
export const seasonTemplates = pgTable(
  "season_templates",
  {
    id: serial("id").primaryKey(),
    showTypeId: integer("show_type_id")
      .notNull()
      .references(() => showTypes.id, { onDelete: "cascade" }),
    /** A second crew on every game, like New Game's second show type. */
    showTypeId2: integer("show_type_id2").references(() => showTypes.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    sport: text("sport").notNull().default(""),
    /** Put before the opponent to name each game, e.g. "Baseball vs." gives "Baseball vs. Florida". */
    gamePrefix: text("game_prefix").notNull().default(""),
    /** Crew call, in minutes before the start. */
    callBefore: integer("call_before").notNull().default(120),
    /** Minutes from the start to the end. */
    length: integer("length").notNull().default(180),
    venue: text("venue").notNull().default(""),
    outlet: text("outlet").notNull().default(""),
    /** Leave away and neutral-site games out of the import. */
    homeOnly: boolean("home_only").notNull().default(true),
    updatedAt: timestamp("updated_at", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [index("season_templates_show_type").on(t.showTypeId)],
);

// Shift Details for one game (Jake, 2026-11-01): anything filled in wins over the show type's templates.
export const eventShiftDetails = pgTable("event_shift_details", {
  eventId: integer("event_id")
    .primaryKey()
    .references(() => events.id, { onDelete: "cascade" }),
  startAt: text("start_at").notNull().default(""),
  pass: text("pass").notNull().default(""),
  passNote: text("pass_note").notNull().default(""),
  dressCode: text("dress_code").notNull().default(""),
});

// Who belongs to which department, with their role there (departments plan, phase 1, 2026-11-01).
// Filled from people.role for department 1; people.role still decides everything until phase 2,
// which refreshes this table from it before switching over.
export const departmentMembers = pgTable(
  "department_members",
  {
    departmentId: integer("department_id")
      .notNull()
      .references(() => departments.id, { onDelete: "cascade" }),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    role: personRole("role").notNull().default("employee"),
    customRoleId: integer("custom_role_id").references(() => customRoles.id, { onDelete: "set null" }),
  },
  (t) => [primaryKey({ columns: [t.departmentId, t.personId] })],
);

// Work History (Jake, 2026-11-23): shifts people worked before CallTime, imported from Humanity's export by an
// administrator, so each person's history is complete. Kept apart from `shifts` on purpose: these never reach
// the Schedule, Payroll, Kronos, Time Clock, tardies or notifications. They count toward Hours worked, Shifts
// worked and Achievements, and show on the person's profile. Names are kept as text because Humanity's
// positions don't always match CallTime's; the ids are filled in when they do.
export const workHistory = pgTable(
  "work_history",
  {
    id: serial("id").primaryKey(),
    departmentId: departmentId(),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    /** Null when the file only had the day and hours. */
    startsAt: localTime("starts_at"),
    endsAt: localTime("ends_at"),
    minutes: integer("minutes").notNull(),
    positionName: text("position_name").notNull().default(""),
    positionId: integer("position_id").references(() => positions.id, { onDelete: "set null" }),
    showTypeName: text("show_type_name").notNull().default(""),
    showTypeId: integer("show_type_id").references(() => showTypes.id, { onDelete: "set null" }),
    title: text("title").notNull().default(""),
    location: text("location").notNull().default(""),
    notes: text("notes").notNull().default(""),
    source: text("source").notNull().default("Humanity"),
    /** One import, so it can be undone as a whole. */
    batch: text("batch").notNull(),
    /** Day, start and position, so the same shift isn't imported twice. */
    dedupeKey: text("dedupe_key").notNull(),
    importedAt: localTime("imported_at").notNull(),
    importedById: integer("imported_by_id").references(() => people.id, { onDelete: "set null" }),
  },
  (t) => [
    unique("work_history_person_shift").on(t.departmentId, t.personId, t.dedupeKey),
    index("work_history_person_day").on(t.personId, t.day),
    index("work_history_batch").on(t.batch),
  ],
);

/**
 * Ready to Publish (Nov 30 list, Jake): a scheduler asks an administrator to publish a stretch of schedule they
 * can't publish themselves (games). Open until `doneAt` is set.
 */
export const publishRequests = pgTable(
  "publish_requests",
  {
    id: serial("id").primaryKey(),
    departmentId: departmentId(),
    requesterId: integer("requester_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    fromDay: varchar("from_day", { length: 10 }).notNull(),
    toDay: varchar("to_day", { length: 10 }).notNull(),
    note: text("note"),
    createdAt: localTime("created_at").notNull(),
    doneAt: localTime("done_at"),
  },
  (t) => [index("publish_requests_open").on(t.departmentId, t.doneAt)],
);

/**
 * Delete Schedule's Undo (Dec 1 list, Jake): a copy of what a delete removed (the games and their shifts, pay rates and
 * shift details, or the shifts' people), kept so the delete can be taken back. Used once, and only for a day.
 */
export const deletedSchedules = pgTable(
  "deleted_schedules",
  {
    id: serial("id").primaryKey(),
    departmentId: departmentId(),
    createdAt: localTime("created_at").notNull(),
    /** "games" (the games were deleted) or "crew" (only the people came off). */
    what: varchar("what", { length: 10 }).notNull(),
    payload: jsonb("payload").notNull().$type<DeletedSchedulePayload>(),
    restoredAt: localTime("restored_at"),
  },
  (t) => [index("deleted_schedules_open").on(t.departmentId, t.restoredAt)],
);
export type DeletedSchedulePayload = {
  events: (typeof events.$inferSelect)[];
  shifts: (typeof shifts.$inferSelect)[];
  payRates: (typeof eventPayRates.$inferSelect)[];
  details: (typeof eventShiftDetails.$inferSelect)[];
};

// Forgot to Clock Out (walkthrough build, 2026-12-21): an employee asks for the clock-out time they forgot, and an
// administrator approves (it sets the punch's clock-out) or declines. One open request per clock-in.
export const timeCorrections = pgTable(
  "time_corrections",
  {
    id: serial("id").primaryKey(),
    departmentId: departmentId(),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    punchId: integer("punch_id").references(() => timePunches.id, { onDelete: "cascade" }),
    /** The clock-out they say it should be, local time. */
    clockOutAt: localTime("clock_out_at").notNull(),
    note: text("note"),
    /** "open", "approved" or "declined". */
    status: text("status").notNull().default("open"),
    createdAt: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
    decidedById: integer("decided_by_id").references(() => people.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { mode: "string" }),
  },
  (t) => [
    index("time_corrections_status").on(t.status, t.createdAt),
    uniqueIndex("time_corrections_one_open")
      .on(t.punchId)
      .where(sql`${t.status} = 'open'`),
  ],
);

// Saved Crews (walkthrough build, 2026-12-21): who works which position for a sport, kept to put on any later game.
export const savedCrews = pgTable("saved_crews", {
  id: serial("id").primaryKey(),
  departmentId: departmentId(),
  name: text("name").notNull(),
  sport: text("sport").notNull().default(""),
  showTypeId: integer("show_type_id").references(() => showTypes.id, { onDelete: "set null" }),
  createdById: integer("created_by_id").references(() => people.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
});

export const savedCrewSlots = pgTable(
  "saved_crew_slots",
  {
    id: serial("id").primaryKey(),
    crewId: integer("crew_id")
      .notNull()
      .references(() => savedCrews.id, { onDelete: "cascade" }),
    positionId: integer("position_id")
      .notNull()
      .references(() => positions.id, { onDelete: "cascade" }),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
  },
  (t) => [uniqueIndex("saved_crew_slots_unique").on(t.crewId, t.positionId, t.personId)],
);
