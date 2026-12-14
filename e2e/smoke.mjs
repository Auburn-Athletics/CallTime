// Screen tests (Jake, 2026-11-03): signs in to a running demo site in a real browser and walks the main
// screens, so a broken page is caught on every push before it reaches the live site.
//
//   DEMO_MODE=1 SESSION_SECRET=... npm start          (any empty database; the demo fills it)
//   E2E_URL=http://localhost:3000 node e2e/smoke.mjs
//   E2E_SCHEME=dark E2E_URL=http://localhost:3000 node e2e/smoke.mjs     (the same walk with the browser in dark mode)
//
// CHROMIUM_PATH points at a browser already on the machine; otherwise Playwright's own is used.
// Screenshots of every failure go to e2e-results/.
//
// Every screen opened is also checked with axe (WCAG 2.0/2.1 A and AA rules); a serious or critical
// problem fails the test, and the full list for that screen goes to e2e-results/axe-*.json.
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { writeFileSync } from "node:fs";
import { mkdirSync } from "node:fs";

const BASE = process.env.E2E_URL ?? "http://localhost:3000";
// Run once in light and once in dark: dark mode swaps the whole color scale, and a light-only run let unreadable
// buttons, dialog dimmers and policy-page links through (Dec 14 walkthrough).
const SCHEME = process.env.E2E_SCHEME === "dark" ? "dark" : "light";
const OUT = "e2e-results";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const failures = [];
let passed = 0;

async function test(name, viewport, fn) {
  const context = await browser.newContext({ viewport, colorScheme: SCHEME });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await fn(page);
    if (errors.length) throw new Error(`Script error on the page: ${errors[0]}`);
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`  ✗ ${name}\n      ${String(e.message ?? e).split("\n")[0]}`);
    await page.screenshot({ path: `${OUT}/${SCHEME}-${name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`, fullPage: true }).catch(() => {});
  }
  await context.close();
}

async function signIn(page, role) {
  await page.goto(`${BASE}/sign-in`);
  await page.getByRole("button", { name: `Sign in as ${role}` }).waitFor();
  if (role === "Administrator") await accessible(page, `${page.viewportSize()?.width ?? 0}px /sign-in`);
  await page.getByRole("button", { name: `Sign in as ${role}` }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/sign-in"), { timeout: 30_000 });
}

/** Checks the screen as it is now with axe, and fails on serious or critical problems. */
async function accessible(page, label) {
  // Let fade-ins finish first: half-faded text would read as too faint. Wait twice, a moment apart, because some
  // cards (the tab tips) appear just after the page settles and start their own pop-in then.
  const settled = () =>
    page
      .waitForFunction(
        () => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Infinity),
        null,
        {
          timeout: 5_000,
        },
      )
      .catch(() => {});
  await settled();
  await page.waitForTimeout(300);
  await settled();
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  if (!violations.length) return;
  writeFileSync(`${OUT}/axe-${SCHEME}-${label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.json`, JSON.stringify(violations, null, 2));
  for (const v of violations)
    console.log(
      `      axe ${v.impact} on ${label}: ${v.id} (${v.nodes.length}) ${v.nodes
        .slice(0, 3)
        .map((n) => n.target.join(" "))
        .join(" | ")}`,
    );
  if (bad.length) throw new Error(`${label}: ${bad.length} serious accessibility problem(s): ${bad.map((v) => v.id).join(", ")}`);
}

/** A page loaded when it shows its title and not the error screen. */
async function opens(page, path, heading) {
  const res = await page.goto(`${BASE}${path}`);
  if (!res || res.status() >= 400) throw new Error(`${path} answered ${res?.status()}`);
  if (await page.getByText("couldn't load").count()) throw new Error(`${path} showed the error screen`);
  await page.getByRole("heading", { level: 1, name: heading }).first().waitFor({ timeout: 15_000 });
  await accessible(page, `${page.viewportSize()?.width ?? 0}px ${path}`);
}

const desktop = { width: 1280, height: 900 };
const phone = { width: 390, height: 844 };

console.log(`Screen tests against ${BASE} (${SCHEME} mode)`);

await test("administrator opens every tab", desktop, async (page) => {
  await signIn(page, "Administrator");
  for (const [path, heading] of [
    ["/", /dashboard/i],
    ["/schedule", /schedule/i],
    ["/time-clock", /time clock/i],
    ["/leave", /leave/i],
    ["/availability", /availability/i],
    ["/staff", /staff/i],
    ["/payroll", /payroll/i],
    ["/reports", /reports/i],
    ["/admin", /admin settings/i],
    ["/profile", /,/],
  ])
    await opens(page, path, heading);
});

await test("dashboard shows the next game and the clock", desktop, async (page) => {
  await signIn(page, "Administrator");
  await page.getByRole("link", { name: /^Next game:/ }).waitFor({ timeout: 15_000 });
  await page.getByRole("region", { name: "Time clock" }).waitFor();
});

await test("administrator takes a break and clocks back in", desktop, async (page) => {
  await signIn(page, "Administrator");
  const clock = page.getByRole("region", { name: "Time clock" });
  await clock.getByRole("button", { name: "Take a Break" }).click();
  await clock.getByText("On a Break").waitFor({ timeout: 15_000 });
  await clock.getByRole("button", { name: "Clock Back In" }).click();
  await clock.getByText(/On the Clock/).waitFor({ timeout: 15_000 });
});

await test("schedule opens the crew picker and the publish box", desktop, async (page) => {
  await signIn(page, "Administrator");
  await opens(page, "/schedule", /schedule/i);
  await page.getByRole("button", { name: /^Publish( \d+)?$/ }).click();
  await page.getByRole("dialog", { name: /publish schedule/i }).waitFor();
  await accessible(page, "publish box");
  await page.keyboard.press("Escape");
  await page.locator("button[title*='Select Crew']").first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Update" }).waitFor({ timeout: 15_000 });
  await accessible(page, "crew picker");
});

await test("employee home on a phone", phone, async (page) => {
  await signIn(page, "Employee");
  await page.getByRole("heading", { level: 1, name: /^hi,/i }).waitFor();
  await page.getByRole("link", { name: /^Your next shift:/ }).waitFor({ timeout: 15_000 });
  const tabs = page.getByRole("navigation").last();
  if (!(await tabs.isVisible())) throw new Error("The phone tab bar isn't showing");
  await accessible(page, "phone employee home");
});

await test("scheduler opens the schedule on a phone", phone, async (page) => {
  await signIn(page, "Full-Time Staff");
  await opens(page, "/schedule", /schedule/i);
});

await test("policy pages are readable", desktop, async (page) => {
  for (const [path, heading] of [
    ["/privacy", /privacy/i],
    ["/terms", /terms/i],
    ["/cookies", /cookies/i],
    ["/accessibility", /accessibility/i],
  ])
    await opens(page, path, heading);
});

await test("add game box on the schedule", desktop, async (page) => {
  await signIn(page, "Administrator");
  await opens(page, "/schedule", /schedule/i);
  await page.getByRole("button", { name: /^\+ Add Game$/ }).click();
  await page.getByRole("dialog", { name: /new game/i }).waitFor();
  await accessible(page, "new game box");
});

await browser.close();
console.log(`\n${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
