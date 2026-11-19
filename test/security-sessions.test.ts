import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { form, jar, redirectOf, seedDepartment, signInAs } from "./harness";

// Security review (2026-11-18): sessions, sign-in, email and headers.

let d: Awaited<ReturnType<typeof seedDepartment>>;
let actions: typeof import("@/app/actions");
let auth: typeof import("@/app/auth-actions");
let session: typeof import("@/lib/session");
let tokens: typeof import("@/lib/session-token");
let eq: typeof import("drizzle-orm").eq;

// The breach check (Have I Been Pwned) answers "not found" unless a test says otherwise.
let pwnedSuffix: string | null = null;
const pwnedFetch = async (url: string) => {
  if (String(url).startsWith("https://api.pwnedpasswords.com/range/"))
    return new Response(`${pwnedSuffix ?? "0000000000000000000000000000000000A"}:${pwnedSuffix ? 42 : 0}\n`, { status: 200 });
  throw new Error(`unexpected fetch ${url}`);
};
vi.stubGlobal("fetch", pwnedFetch);

beforeAll(async () => {
  d = await seedDepartment();
  actions = await import("@/app/actions");
  auth = await import("@/app/auth-actions");
  session = await import("@/lib/session");
  tokens = await import("@/lib/session-token");
  ({ eq } = await import("drizzle-orm"));
});

afterEach(() => {
  vi.unstubAllEnvs();
  delete process.env.SIGN_IN_TEST_CODES;
});

async function codeSignIn(email: string) {
  process.env.SIGN_IN_TEST_CODES = "1";
  await signInAs(null);
  const sent = await actions.requestSignInCode(null, form({ email }));
  const to = await redirectOf(actions.verifySignInCode(null, form({ email, code: sent!.testCode! })));
  delete process.env.SIGN_IN_TEST_CODES;
  return to;
}

const setActive = (id: number, active: boolean) => d.db.update(d.s.people).set({ active }).where(eq(d.s.people.id, id));
const roleOf = async (id: number) => (await d.db.select({ role: d.s.people.role }).from(d.s.people).where(eq(d.s.people.id, id)))[0].role;

describe("no automatic administrator", () => {
  it("signing in while there's no active administrator doesn't make anyone one", async () => {
    await setActive(d.admin.id, false);
    expect(await codeSignIn("cal@example.edu")).toMatch(/^\/set-password/);
    expect(await roleOf(d.cal.id)).toBe("employee");
    await setActive(d.admin.id, true);
  });

  it("ADMIN_EMAIL still makes the first administrator", async () => {
    await setActive(d.admin.id, false);
    vi.stubEnv("ADMIN_EMAIL", "boss@example.edu");
    await codeSignIn("boss@example.edu");
    const [boss] = await d.db.select().from(d.s.people).where(eq(d.s.people.email, "boss@example.edu"));
    expect(boss.role).toBe("admin");
    await d.db.update(d.s.people).set({ active: false }).where(eq(d.s.people.id, boss.id));
    await setActive(d.admin.id, true);
  });

  it("can't demote the last active administrator, even two at once", async () => {
    await signInAs(d.admin.id);
    const admin = await import("@/app/admin/actions");
    const r = await admin.savePermissions({}, form({ personId: d.admin.id, role: "employee", active: "on" }));
    expect(r?.error).toMatch(/at least one active administrator/);
    // A second administrator; each tries to demote the other at the same time.
    await d.db.update(d.s.people).set({ role: "admin" }).where(eq(d.s.people.id, d.ben.id));
    await Promise.all([
      admin.savePermissions({}, form({ personId: d.ben.id, role: "employee", active: "on" })),
      admin.savePermissions({}, form({ personId: d.admin.id, role: "employee", active: "on" })),
    ]);
    const admins = await d.db.select().from(d.s.people).where(eq(d.s.people.role, "admin"));
    expect(admins.filter((a) => a.active).length).toBeGreaterThanOrEqual(1);
    await d.db.update(d.s.people).set({ role: "admin" }).where(eq(d.s.people.id, d.admin.id));
    await d.db.update(d.s.people).set({ role: "employee" }).where(eq(d.s.people.id, d.ben.id));
  });
});

describe("ending sign-ins", () => {
  it("Sign Out Everywhere ends every sign-in, this one too", async () => {
    await signInAs(d.ann.id);
    const old = jar.get(tokens.SESSION_COOKIE)!;
    expect((await session.currentPerson())?.id).toBe(d.ann.id);
    expect(await redirectOf(actions.signOutEverywhere())).toBe("/sign-in");
    jar.set(tokens.SESSION_COOKIE, old);
    expect(await session.currentPerson()).toBeNull();
  });

  it("disabling someone ends their sign-ins for good, even once they're enabled again", async () => {
    await signInAs(d.ann.id);
    const old = jar.get(tokens.SESSION_COOKIE)!;
    await setActive(d.ann.id, false);
    await setActive(d.ann.id, true);
    jar.set(tokens.SESSION_COOKIE, old);
    expect(await session.currentPerson()).toBeNull();
  });

  it("a new password ends sign-ins elsewhere but keeps this device", async () => {
    await codeSignIn("ann@example.edu");
    const elsewhere = jar.get(tokens.SESSION_COOKIE)!;
    expect((await auth.setPassword(null, form({ password: "annLongPass2026", confirm: "annLongPass2026" }))).ok).toBeTruthy();
    expect((await session.currentPerson())?.id).toBe(d.ann.id);
    jar.set(tokens.SESSION_COOKIE, elsewhere);
    expect(await session.currentPerson()).toBeNull();
  });

  it("photos and shared files need a current sign-in", async () => {
    await signInAs(d.ann.id);
    const old = jar.get(tokens.SESSION_COOKIE)!;
    await d.db.update(d.s.people).set({ sessionVersion: 99 }).where(eq(d.s.people.id, d.ann.id));
    jar.set(tokens.SESSION_COOKIE, old);
    const photo = await import("@/app/people/[id]/photo/route");
    const files = await import("@/app/files/[id]/route");
    const params = Promise.resolve({ id: String(d.ann.id) });
    expect((await photo.GET(new Request("http://x"), { params })).status).toBe(401);
    expect((await files.GET(new Request("http://x"), { params })).status).toBe(401);
    await signInAs(d.ann.id);
    expect((await photo.GET(new Request("http://x"), { params })).status).toBe(404); // allowed; Ann has no photo
  });
});

describe("how long a sign-in lasts", () => {
  const day = 86_400_000;
  it("stops after 14 days unused, and using it keeps it going", () => {
    const now = Date.now();
    const t = tokens.makeSessionToken(5, now, 30);
    expect(tokens.readSessionToken(t, now + 13 * day)).toBe(5);
    expect(tokens.readSessionToken(t, now + 15 * day)).toBeNull();
    const s = tokens.readSession(t, now + 10 * day)!;
    expect(tokens.needsRefresh(s, now + 10 * day)).toBe(true);
    const refreshed = tokens.refreshSessionToken(s, now + 10 * day);
    expect(tokens.readSessionToken(refreshed, now + 20 * day)).toBe(5);
    expect(tokens.readSessionToken(refreshed, now + 31 * day)).toBeNull(); // still ends when it was going to
    expect(tokens.readSessionToken(`${t}x`, now)).toBeNull();
  });

  it("administrators and schedulers sign in again after 7 days", async () => {
    const now = Date.now();
    const s = tokens.readSession(tokens.makeSessionToken(5, now - 8 * day, 30), now - day)!;
    expect(session.sessionHolds(s, { sessionVersion: 0, role: "employee" }, now)).toBe(true);
    expect(session.sessionHolds(s, { sessionVersion: 0, role: "admin" }, now)).toBe(false);
    expect(session.sessionHolds(s, { sessionVersion: 0, role: "scheduler" }, now)).toBe(false);
    expect(session.sessionHolds(s, { sessionVersion: 1, role: "employee" }, now)).toBe(false);
    const { sessionDaysFor } = await import("@/lib/auth");
    expect(sessionDaysFor("admin")).toBeLessThanOrEqual(7);
    expect(sessionDaysFor("scheduler")).toBeLessThanOrEqual(7);
    expect(sessionDaysFor("employee")).toBe(30);
  });
});

describe("one email, one person", () => {
  it("the database refuses a second person with the same email", async () => {
    await expect(d.db.insert(d.s.people).values({ firstName: "Dup", lastName: "Ann", email: "ANN@example.edu" })).rejects.toThrow();
  });

  it("an administrator can't give someone an email another person uses", async () => {
    await signInAs(d.admin.id);
    const to = await redirectOf(
      actions.updatePerson(form({ id: d.cal.id, firstName: "Cal", lastName: "Tester", email: "ben@example.edu", type: "full_time" })),
    );
    expect(to).toBe(`/staff/${d.cal.id}/edit?error=email`);
  });

  it("the migration stops, naming the people, when emails are shared", async () => {
    const folder = path.join(__dirname, "..", "drizzle");
    const files = readdirSync(folder)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    const db = new PGlite();
    const run = async (file: string) => {
      for (const statement of readFileSync(path.join(folder, file), "utf8").split("--> statement-breakpoint"))
        if (statement.trim()) await db.exec(statement);
    };
    const target = files.findIndex((f) => f.startsWith("0061_"));
    for (const f of files.slice(0, target)) await run(f);
    await db.exec(`insert into people (first_name, last_name, email) values ('A', 'One', 'pat@example.edu'), ('B', 'Two', 'Pat@Example.edu')`);
    await expect(run(files[target])).rejects.toThrow(/more than one person uses the same email: pat@example.edu \(people 1, 2\)/);
  });

  it("a new email on Profile only takes effect with the code sent to it", async () => {
    process.env.SIGN_IN_TEST_CODES = "1";
    await signInAs(d.cal.id);
    const me = (await session.currentPerson())!;
    const fields = { firstName: "Cal", lastName: "Tester", email: "cal.new@example.edu", type: "full_time" };
    const to = await redirectOf(actions.updateMyProfile(form({ ...fields, type: me.type, bannerId: "123456789", graduationMonth: "2028-05" })));
    expect(to).toMatch(/email=sent/);
    const code = /code=(\d{6})/.exec(to)![1];
    expect((await session.currentPerson())!.email).toBe("cal@example.edu");
    // The change code doesn't sign anyone in.
    expect((await actions.verifySignInCode(null, form({ email: "cal@example.edu", code })))?.error).toMatch(/isn't right/);
    expect((await actions.confirmEmailChange(null, form({ code: code === "000000" ? "111111" : "000000" })))?.error).toMatch(/isn't right/);
    expect((await actions.confirmEmailChange(null, form({ code })))?.ok).toMatch(/cal.new@example.edu/);
    expect((await session.currentPerson())!.email).toBe("cal.new@example.edu");
    // Someone else's email is refused on Profile.
    expect(await redirectOf(actions.updateMyProfile(form({ ...fields, email: "ann@example.edu", type: me.type, bannerId: "123456789", graduationMonth: "2028-05" })))).toBe(
      "/profile?email=taken#email",
    );
    await d.db.update(d.s.people).set({ email: "cal@example.edu" }).where(eq(d.s.people.id, d.cal.id));
  });
});

describe("Sign in with Microsoft", () => {
  const tenant = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
  const client = "11111111-2222-3333-4444-555555555555";
  const token = (claims: Record<string, unknown>) =>
    `x.${Buffer.from(JSON.stringify({ aud: client, tid: tenant, iss: `https://login.microsoftonline.com/${tenant}/v2.0`, nonce: "n1", exp: Date.now() / 1000 + 600, ...claims })).toString("base64url")}.y`;
  async function callback(claims: Record<string, unknown>) {
    vi.stubEnv("MICROSOFT_CLIENT_ID", client);
    vi.stubEnv("MICROSOFT_CLIENT_SECRET", "secret");
    vi.stubEnv("MICROSOFT_TENANT_ID", tenant);
    const { MS_COOKIE } = await import("@/lib/microsoft");
    jar.set(MS_COOKIE, JSON.stringify({ state: "s1", nonce: "n1", verifier: "v", next: "/" }));
    vi.stubGlobal("fetch", async () => Response.json({ id_token: token(claims) }));
    const { GET } = await import("@/app/api/auth/microsoft/callback/route");
    const res = await GET(new Request("http://localhost/api/auth/microsoft/callback?code=c&state=s1"));
    vi.stubGlobal("fetch", pwnedFetch);
    const to = new URL(res.headers.get("location")!);
    return to.pathname + to.search;
  }
  const oid1 = "0a1b2c3d-1111-2222-3333-444455556666";
  const oid2 = "0a1b2c3d-9999-2222-3333-444455556666";

  it("ties the person to their Microsoft account the first time, and refuses another account with that email", async () => {
    await signInAs(null);
    expect(await callback({ email: "ben@example.edu", oid: oid1 })).toBe("/welcome?next=%2F");
    expect((await d.db.select().from(d.s.people).where(eq(d.s.people.id, d.ben.id)))[0].microsoftOid).toBe(oid1);
    expect(await callback({ email: "ben@example.edu", oid: oid2 })).toBe("/sign-in?ms=bound");
    // Found by the account even when the email on it changed.
    expect(await callback({ email: "ben.renamed@example.edu", oid: oid1 })).toBe("/welcome?next=%2F");
  });

  it("refuses guests from other organizations", async () => {
    expect(await callback({ email: "ann@example.edu", oid: oid2, idp: "live.com" })).toBe("/sign-in?ms=failed");
    expect(await callback({ preferred_username: "ann_example.edu#EXT#@school.onmicrosoft.com", oid: oid2 })).toBe("/sign-in?ms=failed");
  });
});

describe("sign-in answers", () => {
  it("test codes never show on a production server, except the demo build", async () => {
    const { testCodesAllowed } = await import("@/lib/sign-in-codes");
    vi.stubEnv("SIGN_IN_TEST_CODES", "1");
    expect(testCodesAllowed()).toBe(true);
    vi.stubEnv("NODE_ENV", "production");
    expect(testCodesAllowed()).toBe(false);
    vi.stubEnv("DEMO_MODE", "1");
    expect(testCodesAllowed()).toBe(true);
  });

  it("say the same whether or not the email is on staff", async () => {
    await signInAs(null);
    const unknown = await auth.signInWithPassword(null, form({ email: "nobody@example.edu", password: "whatever123456" }));
    const wrong = await auth.signInWithPassword(null, form({ email: "ann@example.edu", password: "whatever123456" }));
    expect(unknown.error).toBe(wrong.error);
    // An unknown email locks after as many tries as a real one.
    const tries = [];
    for (let i = 0; i < 6; i++) tries.push(await auth.signInWithPassword(null, form({ email: "ghost@example.edu", password: "nope1234567890" })));
    expect(tries.at(-1)!.error).toMatch(/Too many wrong passwords/);

    process.env.SIGN_IN_TEST_CODES = "1";
    const a = await actions.requestSignInCode(null, form({ email: "nobody@example.edu" }));
    const b = await actions.requestSignInCode(null, form({ email: "ann@example.edu" }));
    expect(a?.info?.replace("nobody", "ann")).toBe(b?.info);
    const x = await actions.verifySignInCode(null, form({ email: "nobody@example.edu", code: "123456" }));
    const y = await actions.verifySignInCode(null, form({ email: "ann@example.edu", code: b!.testCode === "123456" ? "654321" : "123456" }));
    expect(x?.error).toBe(y?.error);
  });

  it("new passwords are 12 characters or more and not from a data breach", async () => {
    await codeSignIn("ben@example.edu");
    expect((await auth.setPassword(null, form({ password: "short1234", confirm: "short1234" }))).error).toMatch(/at least 12/);
    const { createHash } = await import("node:crypto");
    pwnedSuffix = createHash("sha1").update("breachedPassword1").digest("hex").toUpperCase().slice(5);
    expect((await auth.setPassword(null, form({ password: "breachedPassword1", confirm: "breachedPassword1" }))).error).toMatch(/breach/);
    pwnedSuffix = null;
  });

  it("goes back only to our own pages after notification setup", async () => {
    await signInAs(d.ann.id);
    const { finishNotificationSetup } = await import("@/app/notification-actions");
    expect(await redirectOf(finishNotificationSetup(form({ next: "/\\evil.com" })))).toBe("/");
    expect(await redirectOf(finishNotificationSetup(form({ next: "//evil.com" })))).toBe("/");
    expect(await redirectOf(finishNotificationSetup(form({ next: "/schedule" })))).toBe("/schedule");
  });
});

describe("Face ID challenges", () => {
  it("work once", async () => {
    const { rememberChallenge, takeChallenge } = await import("@/lib/auth");
    await rememberChallenge("abc");
    const cookie = jar.get("crew_passkey_challenge")!;
    expect(await takeChallenge()).toEqual({ challenge: "abc", personId: 0 });
    jar.set("crew_passkey_challenge", cookie);
    expect(await takeChallenge()).toBeNull();
  });

  it("take the site's address from APP_URL", async () => {
    vi.stubEnv("APP_URL", "https://crew.example.edu/");
    const { relyingParty } = await import("@/lib/auth");
    expect(await relyingParty()).toEqual({ rpID: "crew.example.edu", origin: "https://crew.example.edu" });
  });
});

describe("rate limits", () => {
  it("sign-in limits refuse when the counts can't be read; others allow", async () => {
    const { sql } = await import("drizzle-orm");
    const { allowHit } = await import("@/lib/rate-limit");
    await d.db.execute(sql`alter table rate_limits rename to rate_limits_away`);
    try {
      expect(await allowHit("x", 5, 60)).toBe(true);
      expect(await allowHit("x", 5, 60, { failClosed: true })).toBe(false);
    } finally {
      await d.db.execute(sql`alter table rate_limits_away rename to rate_limits`);
    }
  });

  it("only believe the platform's address headers", async () => {
    const { ipFrom } = await import("@/lib/rate-limit");
    const h = new Headers({ "x-forwarded-for": "6.6.6.6, 10.0.0.1", "x-vercel-forwarded-for": "1.2.3.4" });
    expect(ipFrom(h, {})).toBe("unknown");
    expect(ipFrom(h, { TRUST_PROXY: "1" })).toBe("10.0.0.1");
    expect(ipFrom(h, { VERCEL: "1" })).toBe("1.2.3.4");
  });
});

describe("cron", () => {
  it("takes the secret only in the Authorization header", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    const { GET } = await import("@/app/api/cron/reminders/route");
    expect((await GET(new Request("http://x/api/cron/reminders?key=s3cret"))).status).toBe(401);
    expect((await GET(new Request("http://x/api/cron/reminders", { headers: { authorization: "Bearer wrong" } }))).status).toBe(401);
  });
});

describe("headers", () => {
  it("the Content-Security-Policy uses the nonce and blocks plugins and other sites framing us", async () => {
    const { contentSecurityPolicy } = await import("@/middleware");
    const csp = contentSecurityPolicy("abc", false);
    expect(csp).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).not.toContain("unsafe-eval");
  });
});
