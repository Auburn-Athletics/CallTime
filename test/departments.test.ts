import { describe, expect, it } from "vitest";
import { getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import * as schema from "@/db/schema";
import { seedDepartment } from "./harness";

// Departments plan, phase 1 (2026-11-01): every table must say which kind it is, so a table
// added later can't slip past the department wall in phase 2. Add new tables to one list.

/** Rows that belong to one department: they carry department_id. */
const DEPARTMENT = [
  "show_types",
  "positions",
  "events",
  "shifts",
  "time_punches",
  "documents",
  "polls",
  "audit_log",
  "certifications",
  "achievements",
  "staff_notes",
  "work_history",
  "publish_requests",
  "deleted_schedules",
  "position_checklists",
  "production_books",
  "time_corrections",
  "saved_crews",
];

/** Rows that belong to a department through the row they hang off (a show type, position, event, shift or poll). */
const THROUGH_PARENT = [
  "show_type_positions",
  "person_positions",
  "person_position_show_types",
  "person_show_types",
  "scheduler_show_types",
  "scheduler_positions",
  "shift_releases",
  "shift_history",
  "shift_swaps",
  "pickup_requests",
  "shift_reminders",
  "poll_choices",
  "poll_votes",
  "position_certifications",
  "person_achievements",
  "event_pay_rates",
  "event_shift_details",
  "show_type_sports",
  "show_type_sport_positions",
  "shift_detail_templates",
  "season_templates",
  "checklist_progress",
  "saved_crew_slots",
];

/** The person's own, or the whole school's (one site per school). */
const SCHOOL = [
  "departments",
  "department_members",
  "people",
  "person_photos",
  "passwords",
  "passkeys",
  "passkey_challenges",
  "two_step",
  "login_codes",
  "push_subscriptions",
  "notification_opt_outs",
  "notifications",
  "unavailability",
  "availability_slots",
  "leave_requests",
  "person_certifications",
  "birthday_wishes",
  "employee_types",
  "rate_types",
  "custom_roles",
  "app_settings",
  "feedback",
  "rate_limits",
  "error_log",
];

const tables = (Object.values(schema) as unknown[]).filter((t): t is PgTable => is(t, PgTable));

describe("departments, phase 1", () => {
  it("every table is listed as department, through its parent, or school-wide", () => {
    const names = tables.map((t) => getTableName(t)).sort();
    const listed = [...DEPARTMENT, ...THROUGH_PARENT, ...SCHOOL];
    expect(names.filter((n) => !listed.includes(n))).toEqual([]);
    expect(listed.filter((n) => !names.includes(n))).toEqual([]);
    expect(new Set(listed).size).toBe(listed.length);
  });

  it("department tables carry department_id, and the others don't", () => {
    for (const t of tables) {
      const has = Object.values(t).some((c) => (c as { name?: string })?.name === "department_id");
      expect([getTableName(t), has]).toEqual([getTableName(t), DEPARTMENT.includes(getTableName(t)) || getTableName(t) === "department_members"]);
    }
  });

  it("everything starts in department 1, and names only need to be unique within a department", async () => {
    const d = await seedDepartment();
    const [one] = await d.db.select().from(d.s.departments);
    expect(one.id).toBe(1);
    expect(d.show.departmentId).toBe(1);
    const [two] = await d.db.insert(d.s.departments).values({ name: "Athletics Events" }).returning();
    const [copy] = await d.db.insert(d.s.positions).values({ name: "Camera", departmentId: two.id }).returning();
    expect(copy.departmentId).toBe(two.id);
    await expect(d.db.insert(d.s.positions).values({ name: "Camera" })).rejects.toThrow();
  });
});
