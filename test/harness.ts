// Runs the app's server actions against an in-memory database: Next.js's
// cookies, redirects and cache are replaced with small stand-ins, and
// `signInAs` picks who the actions run as.
import { vi } from "vitest";

export const jar = new Map<string, string>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
  headers: async () => new Headers(),
}));

export class Redirected extends Error {
  constructor(public to: string) {
    super(`redirect ${to}`);
  }
}

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Redirected(to);
  },
  notFound: () => {
    throw new Error("not found");
  },
}));

vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

/** Runs an action that ends by redirecting, and returns where it went. */
export async function redirectOf(run: Promise<unknown>) {
  try {
    await run;
  } catch (error) {
    if (error instanceof Redirected) return error.to;
    throw error;
  }
  throw new Error("Expected a redirect");
}

export function form(fields: Record<string, string | number | (string | number)[]>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const x of Array.isArray(v) ? v : [v]) f.append(k, String(x));
  return f;
}

export async function signInAs(personId: number | null) {
  const { makeSessionToken, SESSION_COOKIE, SESSION_DAYS } = await import("@/lib/session-token");
  if (personId == null) return void jar.delete(SESSION_COOKIE);
  // The sign-in carries the person's current session version (src/lib/session-token.ts).
  const { getDb } = await import("@/db");
  const { people } = await import("@/db/schema");
  const { eq } = await import("drizzle-orm");
  const [p] = await (await getDb()).select({ version: people.sessionVersion }).from(people).where(eq(people.id, personId));
  jar.set(SESSION_COOKIE, makeSessionToken(personId, Date.now(), SESSION_DAYS, p?.version ?? 0));
}

/** A small department: one show type with Camera and Director, an administrator, a scheduler and three crew. */
export async function seedDepartment() {
  const { getDb } = await import("@/db");
  const s = await import("@/db/schema");
  const db = await getDb();
  const [show] = await db.insert(s.showTypes).values({ name: "Digital broadcast", color: "violet" }).returning();
  const [camera, director, office] = await db
    .insert(s.positions)
    .values([
      { name: "Camera", hourlyRateCents: 1250 },
      { name: "Director", hourlyRateCents: 1700 },
      { name: "Office Hours", hourlyRateCents: 1100, hourlyOnly: true },
    ])
    .returning();
  await db.insert(s.showTypePositions).values([
    { showTypeId: show.id, positionId: camera.id, count: 2 },
    { showTypeId: show.id, positionId: director.id, count: 1 },
  ]);
  const person = (firstName: string, role: "admin" | "scheduler" | "employee" = "employee") => ({
    firstName,
    lastName: "Tester",
    email: `${firstName.toLowerCase()}@example.edu`,
    type: "student" as const,
    role,
  });
  const [admin, sched, ann, ben, cal] = await db
    .insert(s.people)
    .values([person("Ada", "admin"), person("Sam", "scheduler"), person("Ann"), person("Ben"), person("Cal")])
    .returning();
  for (const p of [ann, ben, cal]) {
    await db.insert(s.personPositions).values({ personId: p.id, positionId: camera.id, hourlyRateCents: 1250 });
    await db.insert(s.personPositionShowTypes).values({ personId: p.id, positionId: camera.id, showTypeId: show.id });
  }
  await db.insert(s.personPositions).values({ personId: sched.id, positionId: office.id, hourlyRateCents: 1100 });
  return { db, s, show, camera, director, office, admin, sched, ann, ben, cal };
}

/** Every Admin settings action, from the files they're split across (src/app/admin/*actions.ts). */
export async function adminActions() {
  return { ...(await import("@/app/admin/actions")), ...(await import("@/app/admin/role-actions")), ...(await import("@/app/admin/branding-actions")) };
}
export type AdminActions = Awaited<ReturnType<typeof adminActions>>;
