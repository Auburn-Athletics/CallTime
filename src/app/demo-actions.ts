"use server";

import { and, asc, eq, gt, isNotNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { people, shifts } from "@/db/schema";
import { ensureDemoData, isDemo, resetDemoNow } from "@/lib/demo";
import { requireRole } from "@/lib/permissions";
import { makeSessionToken, SESSION_COOKIE, SESSION_DAYS } from "@/lib/session-token";
import { nowLocal } from "@/lib/time";

export type DemoRole = "admin" | "scheduler" | "employee";

/**
 * The demo site's one-tap sign-in (Jake, 2026-10-15): signs in as the sample
 * administrator, scheduler, or a student with shifts coming up. Only works
 * with DEMO_MODE on.
 */
export async function demoSignIn(form: FormData) {
  if (!isDemo()) redirect("/sign-in");
  const role = String(form.get("role")) as DemoRole;
  if (!["admin", "scheduler", "employee"].includes(role)) redirect("/sign-in");
  await ensureDemoData();
  const db = await getDb();
  const active = and(eq(people.role, role), eq(people.active, true), eq(people.approved, true));
  // An employee with shifts coming up, so their dashboard and schedule have something on them.
  const [withShift] =
    role === "employee"
      ? await db
          .select({ id: people.id })
          .from(shifts)
          .innerJoin(people, eq(people.id, shifts.personId))
          .where(and(active, eq(people.type, "student"), isNotNull(shifts.publishedAt), gt(shifts.startsAt, nowLocal())))
          .orderBy(asc(shifts.startsAt), asc(people.id))
          .limit(1)
      : [];
  const [first] = withShift ? [withShift] : await db.select({ id: people.id }).from(people).where(active).orderBy(asc(people.id)).limit(1);
  if (!first) redirect("/sign-in");
  (await cookies()).set(SESSION_COOKIE, makeSessionToken(first.id), {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && !!process.env.APP_URL?.startsWith("https"),
    maxAge: SESSION_DAYS * 86_400,
  });
  redirect("/");
}

/** The demo banner's Start over: reloads the sample data now, for an administrator before a demo. */
export async function resetDemo() {
  if (!isDemo()) return;
  await requireRole("admin");
  await resetDemoNow();
  revalidatePath("/", "layout");
  redirect("/");
}
