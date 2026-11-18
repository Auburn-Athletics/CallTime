# Running CallTime: operations guide

How the live site is kept safe and recoverable. Read it before taking over the site, and again after
anything goes wrong. The live site runs on Vercel (the app) and Supabase (the Postgres database).

## Backups and restore

**What is backed up**

- **Supabase daily backups.** Supabase backs up the database every day on paid plans (7 days kept on Pro,
  14 on Team, 30 on Enterprise; the free plan has none you can restore yourself). Turn on
  **Point-in-Time Recovery (PITR)** (Project › Database › Backups) for the live project: it lets you restore to
  any second in the retention window, so a bad import or a mistaken bulk delete at 2:14 pm can be undone to
  2:13 pm instead of to last night.
- **Export-all, as an extra copy.** An administrator can download every table as a spreadsheet from Admin
  settings › Your Data › Export All Data (`/admin/export-all`). Passwords, passkeys, sign-in codes, push addresses, secret
  links and uploaded files are left out on purpose. Download one at the end of every pay period and keep it in the
  department's university storage (not a personal laptop), since it holds employee and pay data.

**Retention.** Keep Supabase backups for at least the plan's window (7+ days) and PITR for at least 7 days. Keep
pay-period exports as long as the university's payroll records schedule requires, then delete them.

**How to restore**

1. Decide the moment to go back to (just before the problem). Write down what will be lost after it.
2. In Supabase: Project › Database › Backups › choose the daily backup or the PITR time › Restore. The project is
   unavailable for a few minutes while it restores; the connection string doesn't change.
3. If only a few rows were lost, restore into a **new** Supabase project instead, then copy just those rows
   across, so the rest of the day's work isn't undone.
4. Open `/api/health` (should answer `200`) and sign in to check the schedule and time clock look right.
5. Tell the crew what was lost (e.g. clock-ins after the restore point) so they can re-enter it.

**Test a restore every quarter.** Restore the latest backup into a scratch Supabase project, point a local copy
at it (`DATABASE_URL=… npm run dev`), sign in and check a recent pay period. Note the date and result. A backup
that has never been restored is not known to work.

## Incident response

Something is wrong if, for example: someone signed in who shouldn't have, data was changed or downloaded that
shouldn't have been, a secret was posted somewhere public, or the site is down.

1. **Contact.** The site owner (see `OPERATOR` in `src/lib/legal.ts`) and the department's supervisor. If personal
   or payroll data may have been exposed, contact **Auburn University IT security (OIT security)** the same day:
   they decide what happens next and whether anyone must be notified.
2. **Contain.** Rotate every secret that may be known (list below). Rotating `SESSION_SECRET` signs everyone out
   and makes old cookies useless. Rotating `CRON_SECRET` means updating the scheduler that calls
   `/api/cron/reminders`. Change the Supabase database password (and update `DATABASE_URL`). Remove any
   administrator or scheduler access that shouldn't be there (Staff › profile › Role).
3. **Look.** Admin settings › Activity shows who changed what; Admin settings › Errors shows server errors.
   Vercel's logs and Supabase's logs cover the rest. Save copies before they roll over.
4. **Notify.** If personal information (names with student IDs, pay, contact details) was or may have been seen
   by someone who shouldn't have, the university and Alabama's data breach law (Ala. Code § 8-38) may require
   telling the people affected; university IT security and legal decide this. Don't contact those affected
   before they've agreed on the wording.
5. **Afterwards.** Write down what happened, when, what was done, and what will change so it can't happen again.

## Database updates (migrations)

- Updates live in `drizzle/` and run **while a production build is made on Vercel** (`scripts/migrate.ts`), before
  the new version goes live. Preview builds never touch the live database. If an update fails, the build fails and
  the version already live stays up.
- Because the old version keeps serving until the new one is live, every update must work with **both** versions.
  For anything destructive use **expand / contract**: first add the new column or table and ship code that writes
  both; later, once nothing reads the old one, ship a second update that removes it. Never rename or drop a column
  the live version still uses in one step.
- Take (or confirm) a backup before an update that rewrites or deletes data.

## Monitoring

- **Health check:** `/api/health` answers `200` with `{"ok":true}` when the site and database work, and `503`
  when the database doesn't answer. Point an uptime monitor (e.g. UptimeRobot, free) at it every 5 minutes.
- **Error log:** server errors are kept at Admin settings › Errors and emailed to `ERRORS_EMAIL` (or
  `FEEDBACK_EMAIL`). Set it to a **role mailbox** the department controls (e.g. a shared production inbox),
  not one person's address, so alerts still arrive when people leave.
- **Reminders:** the health check also reports when shift reminders last ran; if that's old, check the external
  scheduler calling `/api/cron/reminders`.

## Secrets

Kept in Vercel › Project › Settings › Environment Variables (never in the code or in chat). Rotate them when
someone with access leaves and after any incident.

| Secret | What it protects |
| --- | --- |
| `DATABASE_URL` | Everything in the database (contains the database password) |
| `DATABASE_CA_CERT` | Not secret, but required: the Supabase CA certificate used to check the database connection |
| `SESSION_SECRET` | Every sign-in; changing it signs everyone out |
| `CRON_SECRET` | The shift-reminder job (`/api/cron/reminders`) |
| `SMTP_PASS` / `RESEND_API_KEY` | Sending email as the department |
| `VAPID_PRIVATE_KEY` | Sending push notifications (changing it means people turn notifications on again) |
| `MICROSOFT_CLIENT_SECRET` | Microsoft sign-in |
| Keys saved in Admin settings (e.g. Slack) | Those services; rotate in the service and re-save |

Never set `SIGN_IN_TEST_CODES`, `DATABASE_SSL_NO_VERIFY` or `ALLOW_EMBEDDED_DB` on the live site.
