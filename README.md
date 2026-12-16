# CallTime

Scheduling for sports production departments: events by show type, crew
assignments, staff approvals, and hours for payroll. Built as a responsive web
app that installs to an iPhone or Android home screen; App Store and Google
Play builds come later from the same code.

_Repository home: Auburn-Athletics/CallTime._

## Run it locally

```bash
npm install
npm run seed   # sample department: roster, show types, three weeks of events
npm run dev    # http://localhost:3000
```

With no `DATABASE_URL`, the app uses an embedded Postgres stored in `.data/`,
so nothing else needs installing. Set `DATABASE_URL` to a Postgres connection
string (for example Supabase) to use a real database; migrations run on start.

`APP_TIME_ZONE` sets the department's time zone (default `America/Chicago`).

## What's here

- **Dashboard**: who's working today, events in the next 7 days, birthdays and
  work anniversaries in the next 7 days, open positions, and shared files that
  admins upload. Each person can hide and reorder panels.
- **Schedule**: day, week, month, timeline, positions, employees, and list views.
  Weeks run Sunday to Saturday. A mini calendar with month and year dropdowns
  jumps to a day or a week. Every view can be filtered by show type and by
  position within a show type (`?f=`), and narrowed to one employee's shifts
  with the employee search (`?person=`). The timeline has one lane per show
  type and a start and end date picker.
- **Schedule tools**: Publish (finalizes a date range; crew only see published
  shifts and get a notification listing new or changed ones, emailed through
  Resend when `RESEND_API_KEY`, `EMAIL_FROM`, and `APP_URL` are set). Tools menu:
  Copy and paste schedule (a day or week, with or without the crew; anyone
  unavailable or busy is left off) and Delete schedule (whole games, or only the
  crew).
- **Time Clock**: Overview is live (refreshes every few seconds) with who is on
  the clock, who should be, and every clock-in. Crew clock in and out from their
  My schedule link. Add clock time lets an admin enter a forgotten clock-in (and
  clock-out, unless "Only clock in"), limited to the person's show types and
  positions, with notes. Manage time sheets lists finished shifts by day to
  approve for payroll, with a CSV of approved hours.
- **Staff**: side menu with All staff, Waiting for approval, Inactive, and each
  show type (with counts) opening to its positions. The list always shows name,
  phone, email, status (Student / TES / Full-time), and expected graduation.
  Export downloads the list that is showing as Excel (.xlsx) or CSV.
- **Leave**: Request leave (employee, start and end date, notes) from the Leave
  tab or a crew member's My schedule page. Admins approve or deny; approving
  marks every day unavailable (so the crew picker skips them) and flags any
  shifts the person already has in those dates. Taking back an approval frees
  the days.
- **Seen**: each person has a private "My schedule" link (on their staff page).
  Opening it marks their upcoming shifts as seen, which shows an eye on those
  shifts for the scheduler. Changing who is on a shift or its times clears it.
- **Games**: click a day on the schedule, pick the show type, keep the
  positions that show type needs, set start and end times, and add notes for
  the crew. On the game, "Select crew" on each position opens a picker that
  lists only people qualified for the position, approved for the show type,
  and free at that time; choose any number and press Done.
- **Staff**: master list filterable by show type approval, position, and
  employee type. New hires create their own profile at `/join` (name, email,
  phone, birthday, employee type, Banner ID for students and full-time staff, photo);
  the sign-up date is recorded, and each profile shows time in the department
  and hours worked. Schedulers review, set positions and show types, and approve.
- **Payroll**: a date window (From/To plus This week, Last week, Last 2 weeks, This month, Last month) shared by its sections. **Scheduled hours** totals every scheduled shift across all show types and positions, by employee and by show type and position, with every shift listed and a CSV. **Confirmed time sheets** lists only clock-outs an administrator approved (a banner counts ones still waiting), by employee and by day, with a CSV.
- **Payroll › Time card**: an hourly pay rate per position. Approving someone for a position copies its rate onto them; "Also give this rate to …" updates everyone already in it. Each person's rates can be changed on their profile (Pay rates). Confirmed time sheets and the approved-hours CSV show rate and pay.
- **Staff profile** (click any row on Staff): banner with photo and status; Overview / Edit details / View schedule. Employee details, Admin actions (disable or enable the account, My schedule link), Position assignments (every show type with its positions as checkboxes plus each position's hourly rate for this person; checking a show type selects its positions), Upcoming shifts (with Today, seen eye, rate and pay), Recent shifts, Unavailable dates. Positions are shared across show types, so a position checked under one show type is checked under all.
- **Availability**: pick an employee (or crew open My availability from their My schedule link). A Sunday–Saturday week with the schedule's mini calendar; tap a day (or +) to add a time they can't work: date filled in, start/end time or all day, Repeat on weekdays (e.g. Mon/Wed/Fri for class), optional end date, notes, Save. Tap a time to edit or delete it (the whole series). These times keep people out of Select crew and copy/paste, and show in the Schedule Employee view.
- **Schedule › Positions view** shows each position's total hours, people and budget (hours × each person's pay rate; open shifts use the Time card rate), plus a week total row with hours and budget per day.
- **Profile menu**: the signed-in person's photo sits top right; it opens Profile (/profile: edit sign-up info and photo; scheduler-only fields untouched) and Sign out.
- **Roles** (people.role): *Employee* (dashboard with the time clock, My schedule, availability, own profile), *Scheduler* (also schedules and approves clock-outs for the show types and positions picked for them on Admin settings; a show type covers all its positions, a position covers it in every show type; only show-type schedulers add or edit games), *Administrator* (everything: payroll, reports, staff details, show types, leave approval, roles, enabling/disabling accounts). Pages check the role (lib/permissions.ts `requirePage`) and every server action checks it too (`requireRole`, `canSchedule`, `canManageGames`). If no administrator exists, the next person to sign in becomes one. There must always be one active administrator.
- **Admin settings** (/admin, from the photo menu, administrators only): header color for the tab bars (preset swatches, a hex code box, or a color picker, with a live preview; text turns dark on light colors), a logo for the top left (PNG/JPEG/WebP/GIF up to 2 MB, served from /brand/logo), and Permissions (role, scheduler scope, account enabled) per person.
- **Notifications** (Profile › Notifications, and asked once right after a person's first sign-in at /welcome): switches for Email and Push notification (text messages are left out until there's a free way to send them). Turning one on (or tapping it) opens a box of what to be notified about: upcoming schedule is posted, changes to my schedule, a position is available for pick up, my shift starts in 24 hours, my shift starts in 60 minutes. Everything is on by default (notification_opt_outs stores only what someone turns off). Every notification is also kept in the app on My schedule.
  - Email goes through Resend (`RESEND_API_KEY`, `EMAIL_FROM`). Push uses Web Push with VAPID keys (`VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`, or generated once and kept in app_settings) and public/sw.js; each device turns it on with the browser's permission prompt (iPhone: add to Home Screen first). Without those settings, that channel is skipped.
  - Publishing sends "schedule posted" for new shifts and "changes" for shifts that were published before; taking someone off a published shift tells them right away. Shift reminders (24 hours and 60 minutes before) are checked every 5 minutes by the running server (src/instrumentation.ts; `REMINDERS_TIMER=off` to disable) or by a cron calling `/api/cron/reminders` with `Authorization: Bearer $CRON_SECRET`.
- **Open shifts**: in a position's Select crew box, set how many open shifts (0–100) crew can pick up themselves. They show on the game as "N open shifts for crew to pick up". Publishing sends each qualified (position and show type), available (not unavailable, not blocked by availability, not already working then) employee one notification listing them (in-app on My schedule; email when set up). Crew pick them up from their dashboard or My schedule ("Pick up"); the spot becomes theirs, confirmed, marked "Picked up". If two people race for the last spot, the second is told it's gone.
- **Time clock on the dashboard** (and My schedule): Clock in opens 5 minutes before the person's next assigned shift. Tapping it asks which position they're working (only positions they're approved for, the scheduled one marked), then Clock in. A running timer and a Clock out button follow; Clock out asks to Confirm clock out. Finished clock-outs wait on Time Clock › Manage time sheets, and the Time Clock tab shows a red count of clock-outs waiting for that admin or scheduler to approve.
- **Sign-in** (/sign-in): enter your email, get a 6-digit code (good for 10 minutes, 5 tries, at most 5 codes per 15 minutes), type it in. Only approved, active staff can sign in; unknown emails get the same "a code is on its way" message. The session is a signed cookie that lasts 30 days. Every page needs sign-in except /sign-in, /join, crew My schedule links (/my/...), profile photos and app icons. Codes are emailed by SMTP (e.g. Gmail) or Resend; see Going live. Until email is set up, start the server with `SIGN_IN_TEST_CODES=1` to show the code on screen (testing only). Set `SESSION_SECRET` in production; otherwise a random one is kept in .data/session-secret.
- **Reports**: confirmed hours per person and event coverage, with CSV export.
- **Staff › Show types**: collapsible show types; add or delete show types, add or remove the positions in each (and how many a new game starts with). A removed position no show type or shift uses is deleted. /setup redirects here. An **Add show type** button opens a pop-up: name, color, a checklist of positions with how many each game needs, and a box to add new positions.
- **Staff › Positions**: every position, the show types that use it, staff approved and its rate. **Add position** opens a pop-up: one or more rows of name and optional hourly rate (+ Add another position, or Enter), and the show types that use them (with how many per game). All are saved together, or none if a name is taken. **Edit** changes a position's name and hourly rate (optionally giving the new rate to staff already approved); positions can be deleted while no shift uses them.

- **Coverage** (Schedule › Coverage): every game in the next 7, 14 or 28 days that still needs people, with counts of empty spots, open shifts not picked up, and released shifts waiting for a taker. Each position links to its game, and **Post as open shifts** turns its empty spots into open shifts (an administrator's go out to qualified, free crew right away; a scheduler's wait for an administrator to publish).
- **Suggest** in the crew picker: fills the empty spots with qualified, free people who have the fewest hours scheduled that week and room under their limit. It only checks them; Update or Publish saves.
- **Import games** (Schedule › Tools): a season of games from Excel or CSV (Date, Game, Show type, Call time, End; optional On air, Venue, Sport, Network, Notes), checked first, then added together, each with its show type's usual positions. Games already on the schedule with the same name and call time are left out. A template is on the page.
- **Call sheet** (on each game): a printable page with when and where, notes, and every position with who's on it, their phone and times.
- **Calendar feed**: each person's published shifts at `/my/<link>/calendar.ics`, with Apple/Outlook and Google Calendar buttons on My schedule. Reading the feed doesn't mark shifts seen.
- **Reset link** (staff profile › My schedule link): gives someone a new My schedule link and feed; the old ones stop working. Use it when a link was forwarded.
- **My schedule links only view** (security review, 2026-11-18): the link shows the schedule, the calendar feed and the offline call sheet without signing in, but clocking in or out, breaks, Running Late, leave, availability, picking up, releasing or swapping shifts and voting need the person signed in (a "Sign in to clock in and make changes" note shows on the page). Links are looked up by a SHA-256 hash (`people.schedule_token_hash`), stop working a year after they were made (the reminders job, `/api/cron/reminders` or the built-in timer, gives expired ones a new token), and get a new token automatically when someone is turned off or removed. An old or reset link shows "This link doesn't work anymore" with a sign-in button; the person's current link is on Profile › My Schedule Link. Calendar subscriptions need re-adding once a year. The offline call sheet now sends the link in an `X-Schedule-Token` header instead of `?token=` in the address. Nothing to set up; migration 0062 fills in the hashes.
- **Activity** (Admin settings › Activity, a History on each game and staff profile): who changed what. Crew changes, publishing, releases, pickups and take-backs, time sheet edits and approvals, clock time added by hand, staff, pay rates, leave, permissions, link resets, copy/delete/import schedule.
- **Still on the clock**: someone on the clock 30 minutes past their shift's end (12 hours with no shift) is flagged on Time Clock and gets one reminder (Notifications: "I'm still clocked in after my shift ends"), sent with the shift reminders.
- **Safety**: multi-step saves (games, crew, pickups, staff, rates, leave, permissions, copy schedule, imports) save all or nothing. A person can only have one open clock-in, even if they tap twice. Hours count the hour clocks gain or lose when daylight saving time starts or ends. Each sign-in code takes at most five guesses. A double tap on a save button sends it once (`src/components/submit-guard.tsx`), and the database keeps one pending pickup request per person and shift and one open swap per pair of shifts; approvals claim the request first, so two at once can't both go through.
- **Errors** (Admin settings › Activity › Errors): errors on the server (`onRequestError` in `src/instrumentation.ts`) and in browsers (the error pages, via `/api/client-error`) are kept 30 days. An email goes out at most every 30 minutes when they happen (`ERRORS_EMAIL`, else `FEEDBACK_EMAIL`, else `ADMIN_EMAIL`; none set: no email).
- **Rate limits** (`src/lib/rate-limit.ts`, counted in the database so every server copy shares them): per internet address, 30 password tries in 15 minutes, 30 sign-in code requests and 60 code checks an hour, 5 sign-ups an hour, 20 error reports an hour; 10 feedback messages an hour per person; 60 address lookups a minute per admin.
- **Data retention** (Delete on Staff, Delete All, Clear Staff; `scrubPeople` in `src/app/actions/staff.ts`): deleting someone erases their email, phone, birthday, graduation term, notes, photo, password, passkeys, sign-in codes, push devices, notification settings, quiet hours, location consent, availability and unavailable days, leave notes, certification card files and messages, and gives them a new My schedule link so the old one stops working. Kept: first and last name, Banner ID and employee ID, with their past shifts, clock-ins, time sheets and pay, so payroll reports and Pay Period downloads of past periods still add up and match what the university paid (those IDs are shown only to administrators and the Payroll role). Clear Staff only touches the administrator's own department; someone who is also in another department is just taken out of this one. The privacy page says the same.
- **Birthdays**: month and day only, stored in the year 2000 (a leap year, so Feb 29 fits; `BIRTHDAY_YEAR` in `src/lib/people.ts`). Coworkers see one only when its owner turns on Show My Birthday on their Profile: first name and last initial on the Dashboard banner on the day; administrators and schedulers also get the birthday calendar of those people.

## Not yet

- Scheduler scope is checked when crewing and approving; the Time Clock › Add clock time form still lists every show type (out-of-scope picks get an error).
- Crew confirming shifts themselves, push and email notifications.
- Kronos payroll integration, native app builds.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build && npm start` | Production build |
| `npm run seed` | Load sample data into an empty database |
| `npm run db:generate` | Create a migration after editing `src/db/schema.ts` |
| `npm run typecheck` / `npm run lint` | Checks |
| `npx tsx scripts/load-test.ts <address> [people] [rounds]` | Many people opening their pages at once; prints how long pages took and any errors. Needs that copy's `DATABASE_URL` and `SESSION_SECRET`; refuses the live site |
| `npm test` | Tests: time math, imports, calendar feed, the database migration, and the scheduling, publishing, release and pickup flows run through the real server actions on an in-memory database |

GitHub Actions runs typecheck, lint, tests, `npm audit` (live-site packages, high and critical) and a build on every push to main and every pull request (`.github/workflows/ci.yml`), plus screen tests with automated accessibility checks (axe, WCAG 2.1 A/AA) on the main screens. CodeQL code scanning runs on pushes, pull requests and weekly (`.github/workflows/codeql.yml`), and Dependabot proposes package updates (`.github/dependabot.yml`).

Backups and restores, incident response, database updates, monitoring and the list of secrets: see [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Going live (Vercel + Supabase)

1. **Supabase**: new project (free plan). Project Settings › Database › Connection string › "Transaction pooler" (port 6543). Copy it and put the database password in it.
2. **Vercel**: Add New › Project › import the GitHub repo. Before Deploy, add Environment Variables:
   - `DATABASE_URL`: the Supabase connection string, ending in `?sslmode=require`. Tables are created on first use.
   - `DATABASE_CA_CERT` (**required before deploying**): the database's certificate is checked on every connection, and
     Supabase signs it with its own authority. Download the CA certificate from Supabase › Project Settings › Database ›
     SSL Configuration › Download certificate, and paste the file's contents (or the contents base64-encoded) here. Without
     it the connection fails with a certificate error. `DATABASE_SSL_NO_VERIFY=1` skips the check (still encrypted, but
     open to a machine in the middle); it logs a warning on every start and must not be left on.
   - A production server with no `DATABASE_URL` refuses to start rather than keep data in a throwaway folder
     (`ALLOW_EMBEDDED_DB=1` overrides this, for a local production test only).
   - `SESSION_SECRET`: a long random string (required when hosted).
   - `ADMIN_EMAIL`: your email. While there's no administrator, signing in with it creates your administrator profile.
   - `APP_URL`: the site's address, e.g. `https://crewscheduler.vercel.app` (links in emails).
   - `APP_TIME_ZONE`: `America/Chicago` (the default).
   - Email for sign-in codes and notifications, either:
     - a department Gmail account: `SMTP_HOST=smtp.gmail.com`, `SMTP_USER` (the Gmail address), `SMTP_PASS` (a Google "app password", which needs 2-Step Verification on that account); optional `EMAIL_FROM`, e.g. `Auburn Crew <crew.example@gmail.com>`. Gmail allows about 500 emails a day; or
     - Resend: `RESEND_API_KEY`, `EMAIL_FROM` (Resend only sends to anyone once you verify a domain you control).
   - `CRON_SECRET`: a random string, for shift reminders (below).
   - `SEARCH_INDEXING`: leave unset to keep the site out of Google and other search engines. Set to `1` to let them list the website (`/calltime`) and policy pages; the signed-in app is never listed. Set it once the site has its own domain (put that domain in `APP_URL`, or in `SITE_URL` if the app lives elsewhere).
   - Never set `SIGN_IN_TEST_CODES` on the live site (it's ignored on a production build unless `DEMO_MODE=1`).
   - `ERRORS_EMAIL`, `CHANGES_EMAIL`, `FEEDBACK_EMAIL`: where error alerts, the weekly What Changed email, and Leave Feedback / Request a Demo messages go. Set them to a department role mailbox (not one person's inbox). Unset, error alerts and What Changed fall back to `FEEDBACK_EMAIL`, and all of them to `ADMIN_EMAIL`; with none set the email is skipped with a warning in the server log. There is no built-in address.
   - `SETTINGS_ENCRYPTION_KEY` (recommended): 32 random bytes, base64 (`openssl rand -base64 32`). Secrets kept in the database (the Slack bot token, the web push private key) are encrypted with it (AES-256-GCM). Unset, a key is derived from `SESSION_SECRET` (HKDF, its own purpose string). Changing the key (or `SESSION_SECRET` when it's the source) makes the saved secrets unreadable: connect Slack again, and people turn push notifications back on (new push keys are made). Secrets saved before encryption are encrypted the next time they're read.
   - `TRUST_PROXY`: leave unset on Vercel (the address rate limits use comes from Vercel's own `x-vercel-forwarded-for`). On your own server behind a reverse proxy, set `TRUST_PROXY=1` so the last address in `X-Forwarded-For` (the one your proxy adds) is used; without it, per-address limits are skipped and only the per-account ones apply.
   - `PWNED_PASSWORDS`: set to `off` only on a server with no internet access. Otherwise new passwords are checked against Have I Been Pwned (only the first 5 characters of the password's SHA-1 are sent).

   **Sign-in security (security review, 2026-11-18)**: `APP_URL` is also the address Face ID trusts, so set it to the exact site address. Deploying this signs everyone out once (sign-ins changed format). A sign-in ends after 14 days unused; administrators and schedulers sign in again at least every 7 days, and when they sign in with a password they also enter a code emailed to them (skipped, with a warning in the logs, if email isn't set up). New passwords need 12 characters or more. Profile › Sign-In has **Sign Out Everywhere**; a new password, removing a Face ID device, or an administrator disabling or deleting someone also ends their sign-ins. Each email belongs to one person: migration 0061 stops with a message naming any people who share one; fix those on Staff and deploy again. A new email on Profile takes effect once the code sent to it is entered. Nobody becomes an administrator by signing in any more, except the `ADMIN_EMAIL` person while there is none.
3. **Shift reminders**: Vercel doesn't keep a server running, and its free cron runs once a day, so use a free scheduler (e.g. cron-job.org) to call `https://<site>/api/cron/reminders` every 5 minutes with the header `Authorization: Bearer <CRON_SECRET>`. The secret is only accepted in that header: a `?key=<CRON_SECRET>` in the address no longer works (security review, 2026-11-18), so update any scheduler that still uses it.

## Demo site (for prospective customers)

A second copy of the app with made-up data, kept apart from the real department:

1. **Supabase**: a second, separate project. Never point the demo at the real department's database: the demo wipes its database every day.
2. **Vercel**: Add New › Project › import the same GitHub repo again (Vercel asks for a new project name, e.g. `crewscheduler-demo`). Environment Variables:
   - `DEMO_MODE`: `1`
   - `DATABASE_URL`: the demo Supabase connection string.
   - `SESSION_SECRET`: a new long random string (not the real site's).
   - `APP_URL`: the demo's address. `APP_TIME_ZONE`: `America/Chicago`.
   - Optional: the SMTP settings, only so Leave Feedback and Request a Feature reach you. Nothing else is emailed.

With `DEMO_MODE` on, the site fills itself with the sample department on the first visit, starts over on the first visit each day (an administrator can also tap **Start over now** in the yellow banner), signs people in with one tap as Administrator, Scheduler or Employee, and sends no email or push notifications. Both sites deploy from `main`, so every change reaches both.

## Pay rates

**Payroll policy sign-off needed:** pay-period "adjusted units" round each shift's hours **up** to the next quarter hour (3.01 → 3.25; `adjustUnits` in `src/lib/pay-period.ts`). This is a payroll policy, not just a display choice; HR / payroll must approve it in writing before these numbers are used to pay people.

Every position has four rates: Digital per hour, VB per hour, Linear (per game) and Football (per game), set on Staff › Positions or Payroll › Time card; staff approved for a position get them, and can be given their own on their profile. Which one a shift pays depends on its show type's name (src/lib/pay.ts), checked in this order: "linear" → Linear, "football" → Football, "videoboard" or "VB" → VB per hour, anything else → Digital per hour. Time sheets, the approved-hours CSV (with a "Rate type" column), profile shift pay and schedule budgets all use this.

### Payroll safeguards (security review, 2026-11-18)

- **Nobody approves their own records.** Approving, editing, adding, deleting or unapproving your own clock time, and approving your own leave, pickup (or a pickup of a shift you released) or a swap you're in, is refused. The one exception is an administrator when there is no other active administrator in the department, so payroll can still run. Departments should have at least two administrators so each one's time is checked by the other. People approving shift requests through an added role only approve pickups and swaps for shifts in their scheduler scope.
- **Your own pay.** Someone with the Payroll and Reports job who isn't an administrator can't change the Time Card or Pay for This Game rate of a position they work, and only administrators can tick "Also give these rates to the people already in this position".
- **Close Pay Period.** After sending payroll, an administrator presses Close Pay Period on Payroll › Pay Period. Clock times that start on or before its last day can then no longer be added, edited, deleted, approved or unapproved. Reopen Pay Period moves the closed day back; both are in Admin settings › Activity. The setting is stored per department in `app_settings` (`payrollLockedThrough:<department id>`).
- **Overlapping time** can't be saved (checked under a per-person lock), and existing overlaps show on Fix Before Payroll.
- **Daylight saving.** Live clock-ins and clock-outs record the UTC offset (migration 0063), so time worked across the repeated 1–2 AM hour on the night clocks fall back is right. A time typed by hand in that hour counts as the first pass unless the Add Clock Time form's "second time" box is ticked; Fix Before Payroll lists typed times in that hour to check.
- **Hours over 40.** Pay Period downloads have an informational "Hours over 40" column (per Sunday–Saturday week), and Fix Before Payroll lists anyone over 40 hours in a week. Pay amounts are not changed; how overtime is paid is an HR decision.
