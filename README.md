# Crew Scheduler

Scheduling for sports production departments: events by show type, crew
assignments, staff approvals, and hours for payroll. Built as a responsive web
app that installs to an iPhone or Android home screen; App Store and Google
Play builds come later from the same code.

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
  phone, birthday, employee type, Employee ID, Banner ID for students, photo);
  the sign-up date is recorded, and each profile shows time in the department
  and hours worked. Schedulers review, set positions and show types, and approve.
- **Payroll**: a date window (From/To plus This week, Last week, Last 2 weeks, This month, Last month) shared by its sections. **Scheduled hours** totals every scheduled shift across all show types and positions, by employee and by show type and position, with every shift listed and a CSV. **Confirmed time sheets** lists only clock-outs an administrator approved (a banner counts ones still waiting), by employee and by day, with a CSV.
- **Payroll › Time card**: an hourly pay rate per position. Approving someone for a position copies its rate onto them; "Also give this rate to …" updates everyone already in it. Each person's rates can be changed on their profile (Pay rates). Confirmed time sheets and the approved-hours CSV show rate and pay.
- **Staff profile** (click any row on Staff): banner with photo and status; Overview / Edit details / View schedule. Employee details, Admin actions (disable or enable the account, My schedule link), Position assignments (every show type with its positions as checkboxes plus each position's hourly rate for this person; checking a show type selects its positions), Upcoming shifts (with Today, seen eye, rate and pay), Recent shifts, Unavailable dates. Positions are shared across show types, so a position checked under one show type is checked under all.
- **Availability**: pick an employee (or crew open My availability from their My schedule link). A Sunday–Saturday week with the schedule's mini calendar; tap a day (or +) to add a time they can't work: date filled in, start/end time or all day, Repeat on weekdays (e.g. Mon/Wed/Fri for class), optional end date, notes, Save. Tap a time to edit or delete it (the whole series). These times keep people out of Select crew and copy/paste, and show in the Schedule Employee view.
- **Schedule › Positions view** shows each position's total hours, people and budget (hours × each person's pay rate; open shifts use the Time card rate), plus a week total row with hours and budget per day.
- **Profile menu**: the signed-in person's photo sits top right; it opens Profile (/profile: edit sign-up info and photo; scheduler-only fields untouched) and Sign out.
- **Sign-in** (/sign-in): enter your email, get a 6-digit code (good for 10 minutes, 5 tries, at most 5 codes per 15 minutes), type it in. Only approved, active staff can sign in; unknown emails get the same "a code is on its way" message. The session is a signed cookie that lasts 30 days. Every page needs sign-in except /sign-in, /join, crew My schedule links (/my/...), profile photos and app icons. Codes are emailed through Resend (`RESEND_API_KEY`, `EMAIL_FROM`). Until email is set up, start the server with `SIGN_IN_TEST_CODES=1` to show the code on screen (testing only). Set `SESSION_SECRET` in production; otherwise a random one is kept in .data/session-secret.
- **Reports**: confirmed hours per person and event coverage, with CSV export.
- **Staff › Show types & positions**: collapsible show types; add or delete show types, add or remove the positions in each (and how many a new game starts with). A removed position no show type or shift uses is deleted. /setup redirects here. An **Add show type** button opens a pop-up: name, color, a checklist of positions with how many each game needs, and a box to add new positions.

## Not yet

- Per-user permissions: anyone signed in can use every admin page today (no admin vs. crew roles yet).
- Crew confirming shifts themselves, push and email notifications.
- Calendar feed, Kronos payroll integration, native app builds.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build && npm start` | Production build |
| `npm run seed` | Load sample data into an empty database |
| `npm run db:generate` | Create a migration after editing `src/db/schema.ts` |
| `npm run typecheck` / `npm run lint` | Checks |
