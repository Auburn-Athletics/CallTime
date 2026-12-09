import "server-only";
import { and, count, eq, gte, isNotNull, isNull, or } from "drizzle-orm";
import { getDb } from "@/db";
import { inDepartment, peopleInDepartment } from "@/lib/department";
import { appSettings, events, people, positions, shiftDetailTemplates, shifts, showTypes } from "@/db/schema";
import { getBranding } from "@/lib/settings";
import { DEFAULT_NAV_COLOR } from "@/lib/colors";
import { systemStatus } from "@/lib/status";
import { isDemo } from "@/lib/demo-mode";
import { nowLocal } from "@/lib/time";

/**
 * Admin settings › Setup (Jake, 2026-11-01): the steps a new department goes through, each
 * checked against what's really saved, so a new customer can set CallTime up by following it.
 * `optional` steps don't count against "done".
 */
export type SetupStep = { id: string; title: string; detail: string; href: string; done: boolean; optional?: boolean; outside?: boolean };

export async function setupChecklist(): Promise<SetupStep[]> {
  const db = await getDb();
  const n = async (q: Promise<{ n: number }[]>) => (await q)[0]?.n ?? 0;
  const [branding, zone, typeCount, positionCount, unpriced, staffCount, gameCount, published, detailCount, status] = await Promise.all([
    getBranding(),
    db.select().from(appSettings).where(eq(appSettings.key, "timeZone")),
    n(
      db
        .select({ n: count() })
        .from(showTypes)
        .where(await inDepartment(showTypes.departmentId)),
    ),
    n(
      db
        .select({ n: count() })
        .from(positions)
        .where(await inDepartment(positions.departmentId)),
    ),
    n(
      db
        .select({ n: count() })
        .from(positions)
        .where(
          and(
            isNull(positions.hourlyRateCents),
            isNull(positions.vbRateCents),
            isNull(positions.linearRateCents),
            isNull(positions.footballRateCents),
            isNull(positions.wepAvRateCents),
            isNull(positions.tesRateCents),
            await inDepartment(positions.departmentId),
          ),
        ),
    ),
    n(
      db
        .select({ n: count() })
        .from(people)
        .where(and(isNull(people.removedAt), or(eq(people.role, "employee"), eq(people.role, "scheduler")), await peopleInDepartment(people.id))),
    ),
    n(
      db
        .select({ n: count() })
        .from(events)
        .where(await inDepartment(events.departmentId)),
    ),
    n(
      db
        .select({ n: count() })
        .from(shifts)
        .where(and(isNotNull(shifts.publishedAt), await inDepartment(shifts.departmentId))),
    ),
    n(db.select({ n: count() }).from(shiftDetailTemplates)),
    systemStatus(),
  ]);
  // Publish isn't done while upcoming shifts wait unpublished (Nov 27 list, Jake).
  const unpublished = await n(
    db
      .select({ n: count() })
      .from(shifts)
      .where(and(isNull(shifts.publishedAt), gte(shifts.startsAt, nowLocal()), await inDepartment(shifts.departmentId))),
  );
  return [
    {
      id: "name",
      title: "Name your department",
      detail: "Shown in the sidebar, on the sign-in page and on emails.",
      href: "/admin?section=customization#department-name",
      done: !!branding.departmentName,
    },
    {
      id: "look",
      title: "Add your colors or logo",
      detail: "So CallTime looks like your department.",
      href: "/admin?section=customization#header-color",
      done: !!branding.logoUrl || branding.navColor !== DEFAULT_NAV_COLOR,
      optional: true,
    },
    {
      id: "time",
      title: "Check your time zone",
      detail: "Schedules, the time clock and reminders all run on it.",
      href: "/admin?section=time",
      done: zone.length > 0,
    },
    {
      id: "show-types",
      title: "Add your show types",
      detail: "The kinds of events you staff, like Linear broadcast or Videoboard.",
      href: "/staff/show-types",
      done: typeCount > 0,
    },
    {
      id: "positions",
      title: "Add positions and their pay rates",
      detail: unpriced
        ? `${unpriced} ${unpriced === 1 ? "position has" : "positions have"} no pay rate yet.`
        : "Camera, Director, Replay and the rest.",
      href: "/staff/positions",
      done: positionCount > 0 && unpriced === 0,
    },
    {
      id: "staff",
      title: "Add your staff",
      detail: "Add them one at a time, import a spreadsheet, or share the join link.",
      href: "/staff",
      done: staffCount > 0,
    },
    {
      id: "game",
      title: "Add your first game",
      detail: "New Game on the Schedule tab, or Import Schedule.",
      href: "/schedule",
      done: gameCount > 0,
    },
    {
      id: "publish",
      title: "Build a crew and publish it",
      detail: unpublished
        ? `${unpublished} upcoming ${unpublished === 1 ? "shift isn't" : "shifts aren't"} published yet. Employees see shifts once they're published.`
        : "Employees see shifts, and get told about them, once they're published.",
      href: "/schedule",
      done: published > 0 && unpublished === 0,
    },
    {
      id: "details",
      title: "Set Shift Details",
      detail: "Where to start, passes and dress code for each show type.",
      href: "/admin?section=shift-details&group=templates",
      done: detailCount > 0,
      optional: true,
    },
    {
      id: "email",
      title: "Email is set up",
      detail: status.email ? "Sign-in codes and alerts can go out." : "Sign-in codes can't be emailed yet. This is set where CallTime is hosted.",
      href: "/status",
      done: status.email,
      outside: true,
    },
    {
      id: "timer",
      title: "Reminder timer is running",
      detail: status.reminders
        ? "Shift reminders, The Week Ahead, birthdays and alerts are going out."
        : `It ${status.lastRun ? `last ran ${status.lastRun.slice(0, 16)}` : "hasn't run yet"}, so reminders and scheduled emails aren't going out. It's set where CallTime is hosted (cron-job.org for Auburn).`,
      href: "/status",
      done: isDemo() || status.reminders,
      outside: true,
    },
  ];
}

/** "8 of 9 done", counting only required steps. */
export function setupProgress(steps: SetupStep[]) {
  const needed = steps.filter((s) => !s.optional);
  // all/allDone count every step listed, so the summary matches the list (Nov 27 list, Jake: "6 of 9" over 11 steps).
  return { done: needed.filter((s) => s.done).length, of: needed.length, all: steps.length, allDone: steps.filter((s) => s.done).length };
}
