// Admin settings › Scheduling (split from page.tsx, security review 2026-11-18).

import { GroupNav } from "./group-nav";
import { SchedulerPublishForm } from "./scheduler-publish";
import { getDb } from "@/db";
import { schedulerPositions, schedulerShowTypes } from "@/db/schema";
import type { CustomRole } from "@/lib/role-powers";
import { RolesCard } from "./roles";
import { callRules, listPeople, listPositions, listShowTypes, listShowTypesWithPositions } from "@/lib/data";
import { listCustomRoles } from "@/lib/permissions";
import {
  AUTO_CLOCK_OUT_MILES,
  autoClockOut,
  BACKUP_CLOCK_OUT_MINUTES,
  backupClockOutMinutes,
  availabilityDueDates,
  schedulerAlertIds,
  schedulerPublish,
  weeklyLimits,
  payPeriodStart,
  gameDayContactId,
} from "@/lib/settings";
import { saveAutoClockOutMiles, saveBackupClockOut, saveFeature } from "./actions";
import { ClockInWindowForm, GameDayContactForm, LateRulesForm } from "./rule-forms";
import {
  CERT_WARN_CHOICES,
  duration,
  LATE_OPENS_AFTER_CHOICES,
  LATE_OPENS_BEFORE_CHOICES,
  OVERTIME_CHOICES,
  RUN_LATE_MAX_CHOICES,
  TARDY_WARN_CHOICES,
  CLOCK_OUT_GRACE_CHOICES,
  COME_LATE_CHOICES,
  LEAVE_MAX_CHOICES,
  NEAR_LIMIT_CHOICES,
  NO_SHIFT_LIMIT_CHOICES,
  rules,
  SWAP_DAYS_CHOICES,
  RELEASE_CUTOFF_CHOICES,
} from "@/lib/rules";
import { RuleChoices } from "./rule-choices";
import { WorkPlaces } from "./work-places";
import { isTrainingType } from "@/lib/positions";
import { UnitForm } from "./unit-form";
import { PayPeriodStartForm } from "@/app/payroll/pay-period/start-form";
import { DEFAULT_PERIOD_START } from "@/lib/pay-period";
import { groupOf, type AdminGroup } from "@/lib/admin-groups";
import { APPROVAL, count, field, GAME_TIMES, MILES_LABEL, MONTHS, opts } from "./choices";
import { LimitOffDatesForm, WeeklyLimitsForm } from "./weekly-limits";
import { AvailabilityDueForm } from "./availability-due";
import { weekSpan } from "@/lib/time";
import { FeatureHeader, Toggle } from "./toggle";
import { SchedulerAlerts } from "./scheduler-alerts";
import { MAX_ADMINS } from "@/lib/plan";
import { features } from "@/lib/features";
import { dueMonths } from "@/lib/due-months";
import { PermissionsList } from "./permissions";
import { CallRulesForm } from "./call-rules";

export async function Scheduling({ meId, group }: { meId: number; group: AdminGroup | null }) {
  // Only the cards behind the button picked, or the ones in no group on the main page (Jake, 2026-11-02).
  const show = (id: string) => groupOf("scheduling", id) === (group?.id ?? null);
  const db = await getDb();
  const [backup, auto, due, limits, staff, showTypes, positions, scopeShows, scopePositions, publishRules, alertIds, roles, contactId] =
    await Promise.all([
      backupClockOutMinutes(),
      autoClockOut(),
      availabilityDueDates(),
      weeklyLimits(),
      listPeople({ includeInactive: true }),
      listShowTypes(),
      listPositions(),
      db.select().from(schedulerShowTypes),
      db.select().from(schedulerPositions),
      schedulerPublish(),
      schedulerAlertIds(),
      listCustomRoles(),
      gameDayContactId(),
    ]);
  const people = staff
    .filter((p) => !p.removedAt)
    .map((p) => ({
      id: p.id,
      firstName: p.firstName,
      lastName: p.lastName,
      photoVersion: p.photoVersion,
      role: p.role,
      customRoleId: p.customRoleId,
      active: p.active,
      showTypeIds: scopeShows.filter((s) => s.personId === p.id).map((s) => s.showTypeId),
      positionIds: scopePositions.filter((s) => s.personId === p.id).map((s) => s.positionId),
    }));
  const on = features();
  return (
    <>
      <GroupNav section="scheduling" group={group} />
      {show("clock-in") && (
        <section id="clock-in" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <FeatureHeader feature="clockIn" on={on.clockIn} title="Employees Clock In">
            {on.clockIn
              ? "Employees clock in and out for their shifts, and hourly rates are paid on the hours they work."
              : "Off: no Time Clock tab or Confirmed Time Sheets, and every rate is a flat rate per shift, paid on published shifts."}
          </FeatureHeader>
          {on.clockIn && (
            <>
              <h3 className="mt-6 font-semibold">Clock-In Window</h3>
              <p className="mb-3 text-sm text-slate-500">How soon before a shift starts employees can clock in.</p>
              <ClockInWindowForm early={rules().clockInEarly} />

              <div id="late" className="mt-6 scroll-mt-4 border-t border-slate-100 pt-6">
                <h3 className="font-semibold">Late Clock-Ins</h3>
                <p className="mb-3 text-sm text-slate-500">
                  How many minutes after a shift starts a clock-in counts as late on time sheets, and which clock-ins the Late Clock-Ins report lists.
                </p>
                <LateRulesForm lateAfter={rules().lateAfter} from={rules().lateReportFrom} to={rules().lateReportTo} />
              </div>

              <div id="auto-clock-out" className="mt-6 flex scroll-mt-4 flex-wrap items-start justify-between gap-3 border-t border-slate-100 pt-6">
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold">Auto Clock-Out</h3>
                  <p className="text-sm text-slate-500">
                    {on.autoClockOut
                      ? "CallTime clocks people out who forget: by distance when they leave, and as a backup after their shift ends."
                      : "Off: no one is clocked out automatically and locations aren't checked. People clock themselves out, and you fix missed ones in Time Clock."}
                  </p>
                </div>
                <Toggle on={on.autoClockOut} label="Auto Clock-Out" action={saveFeature} fields={{ feature: "autoClockOut" }} />
              </div>
              {on.autoClockOut && (
                <>
                  <h4 className="mt-4 text-sm font-semibold">By Distance</h4>
                  <p className="mb-3 text-sm text-slate-500">
                    Clocks someone out when they&apos;re farther than this from the office and every venue below. Phones only share their location
                    while CallTime is open, so this checks whenever someone on the clock has it open, and asks them to allow location the first time.
                  </p>
                  <form
                    action={saveAutoClockOutMiles}
                    className="mb-4 inline-flex max-w-full flex-wrap rounded-lg border border-orange-200 bg-white p-0.5"
                  >
                    {[null, ...AUTO_CLOCK_OUT_MILES].map((m) => (
                      <button
                        key={m ?? "off"}
                        name="miles"
                        value={m ?? ""}
                        aria-pressed={m === auto.miles}
                        className={`shrink-0 rounded-md px-3 py-2 text-sm font-medium ${m === auto.miles ? "bg-accent text-white" : "text-slate-600 hover:bg-slate-100"}`}
                      >
                        {m == null ? "Off" : `${MILES_LABEL[m] ?? m} ${m > 1 ? "miles" : "mile"}`}
                      </button>
                    ))}
                  </form>
                  <WorkPlaces places={auto.places} />
                  {auto.miles != null && !auto.places.length && (
                    <p className="mt-2 text-sm text-amber-700">Add the office or a venue to start clocking people out by distance.</p>
                  )}

                  <h4 className="mt-6 text-sm font-semibold">Backup Clock-Out</h4>
                  <p className="mb-3 text-sm text-slate-500">
                    Works even when CallTime is closed: anyone still on the clock this long after their shift ends is clocked out at the shift&apos;s
                    end time, and told. Their time still comes to you for approval.
                  </p>
                  <form action={saveBackupClockOut} className="inline-flex max-w-full flex-wrap rounded-lg border border-orange-200 bg-white p-0.5">
                    {[null, ...BACKUP_CLOCK_OUT_MINUTES].map((m) => (
                      <button
                        key={m ?? "off"}
                        name="minutes"
                        value={m ?? ""}
                        aria-pressed={m === backup}
                        className={`shrink-0 rounded-md px-3 py-2 text-sm font-medium ${m === backup ? "bg-accent text-white" : "text-slate-600 hover:bg-slate-100"}`}
                      >
                        {m == null ? "Off" : m < 60 ? `${m} min after` : `${m / 60} ${m === 60 ? "hour" : "hours"} after`}
                      </button>
                    ))}
                  </form>
                </>
              )}

              <div id="forgotten-clock-outs" className="mt-6 scroll-mt-4 border-t border-slate-100 pt-6">
                <h3 className="font-semibold">Forgotten Clock-Outs</h3>
                <p className="mb-3 text-sm text-slate-500">
                  When Time Clock flags someone who&apos;s still clocked in: this long after their shift ends, or, for Office Hours and trainings with
                  no shift, this long after they clocked in.
                </p>
                <RuleChoices
                  fields={[
                    field(
                      "clockOutGrace",
                      "After a shift ends",
                      opts(CLOCK_OUT_GRACE_CHOICES, (m) => (m < 60 ? `${m} minutes` : m === 60 ? "1 hour" : `${m / 60} hours`)),
                    ),
                    field(
                      "noShiftLimit",
                      "With no shift",
                      opts(NO_SHIFT_LIMIT_CHOICES, (h) => count(h, "hour")),
                    ),
                  ]}
                />
              </div>
            </>
          )}
        </section>
      )}

      {show("call-times") && <CallTimesCard />}

      {show("game-defaults") && (
        <section id="game-defaults" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <h2 className="text-lg font-semibold">New Game Starting Times</h2>
          <p className="mb-4 text-sm text-slate-500">
            The times the New Game form starts with when there is no earlier game of that sport or show type to copy.
          </p>
          <RuleChoices
            fields={[field("gameStart", "Starts", GAME_TIMES), field("gameOnAir", "On air", GAME_TIMES), field("gameEnd", "Ends", GAME_TIMES)]}
          />
        </section>
      )}

      {show("tardy-warnings") && (
        <section id="tardy-warnings" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <h2 className="text-lg font-semibold">Tardy Warnings</h2>
          <p className="mb-4 text-sm text-slate-500">
            A tardy is a clock-in in the Late Clock-Ins range. The employee and the administrators are warned at this many tardies in a semester, and
            again at every multiple of it. Spring runs from January; Summer and Fall start in the months below.
          </p>
          <RuleChoices
            fields={[
              field(
                "tardyWarnAt",
                "Warn at",
                opts(TARDY_WARN_CHOICES, (n) => `${n} tardies`),
              ),
              field("termSummer", "Summer starts in", MONTHS),
              field("termFall", "Fall starts in", MONTHS),
            ]}
          />
        </section>
      )}

      {show("running-late") && (
        <section id="running-late" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <h2 className="text-lg font-semibold">Running Late</h2>
          <p className="mb-4 text-sm text-slate-500">
            When the Running Late button shows on an employee&apos;s next shift, and the longest delay they can report.
          </p>
          <RuleChoices
            fields={[
              field(
                "lateOpensBefore",
                "Opens before the shift",
                opts(LATE_OPENS_BEFORE_CHOICES, (n) => duration(n)),
              ),
              field(
                "lateOpensAfter",
                "Stays open after it starts",
                opts(LATE_OPENS_AFTER_CHOICES, (n) => duration(n)),
              ),
              field(
                "runLateMax",
                "Longest delay to report",
                opts(RUN_LATE_MAX_CHOICES, (n) => duration(n)),
              ),
            ]}
          />
        </section>
      )}

      {show("game-day-contact") && (
        <section id="game-day-contact" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <h2 className="text-lg font-semibold">Game Day Contact</h2>
          <p className="mb-4 text-sm text-slate-500">
            From 3 hours before their shift, crew see Running Late and a Call button for this person on their Dashboard. Only people with a phone
            number are listed.
          </p>
          <GameDayContactForm
            personId={contactId}
            options={staff
              .filter((p) => p.active && !p.removedAt && p.phone?.trim())
              .map((p) => ({ value: String(p.id), label: `${p.lastName}, ${p.firstName}`, hint: p.phone! }))}
          />
        </section>
      )}

      {show("pickups") && (
        <section id="pickups" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <FeatureHeader feature="pickups" on={on.pickups} title="Shift Releases and Pickups">
            {on.pickups
              ? "Employees can release shifts they can't work, and pick up released and open shifts."
              : "Off: no Release Shift button, and no open or released shifts are offered. Shifts already released stay released until you fill them."}
          </FeatureHeader>
          {on.pickups && (
            <div className="mt-4">
              <RuleChoices
                fields={[
                  field("pickupApproval", "When someone picks up a shift", APPROVAL),
                  field(
                    "releaseCutoff",
                    "No releases within",
                    opts(RELEASE_CUTOFF_CHOICES, (h) => (h === 0 ? "Off (until call time)" : `${count(h, "hour")} of call time`)),
                  ),
                ]}
              />
              <p className="mt-2 text-xs text-slate-500">
                Automatic puts the shift on their schedule right away. Hour limits and certifications still apply. Inside the release window, crew see
                why Release Shift is gone and are told to talk to their scheduler; swaps aren&rsquo;t affected.
              </p>
            </div>
          )}
        </section>
      )}

      {show("earnings") && (
        <section id="earnings" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <FeatureHeader feature="earnings" on={on.earnings} title="What I've Earned">
            {on.earnings
              ? "Students see their own approved pay on What I've Earned, but only for a pay period that has ended, been closed on Payroll › Pay Period, and has every time sheet confirmed. They pick a pay period, a month, the year to date, or their own dates."
              : "Off: students see no pay anywhere. Turn it on when you're ready for students to see what they earned."}
          </FeatureHeader>
          {on.earnings && (
            <div className="mt-4 space-y-4">
              <RuleChoices
                fields={[
                  field("earningsCheck", "A pay period opens when", [
                    { value: "all", label: "Every Time Sheet Is Confirmed" },
                    { value: "own", label: "That Student's Time Sheets Are Confirmed" },
                  ]),
                ]}
              />
              <div className="flex flex-wrap items-start justify-between gap-3 border-t border-slate-100 pt-4">
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold">Show on the Dashboard</h3>
                  <p className="text-sm text-slate-500">
                    {on.earningsDashboard
                      ? "Students also get a What I've Earned link on their Dashboard."
                      : "Off: students find it only from the button on their profile."}
                  </p>
                </div>
                <Toggle
                  on={on.earningsDashboard}
                  label="What I've Earned on the Dashboard"
                  action={saveFeature}
                  fields={{ feature: "earningsDashboard" }}
                />
              </div>
              <p className="text-xs text-slate-500">
                Gross pay before taxes, from approved time sheets and published games at each student&rsquo;s rate. It is an estimate and not the
                official pay stub. Only students see it, and only their own. Closing a pay period is what releases it; reopening one hides it again.
                Pay amounts are never written to the activity log.
              </p>
            </div>
          )}
        </section>
      )}

      {show("swaps") && (
        <section id="swaps" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <FeatureHeader feature="swaps" on={on.swaps} title="Shift Swaps">
            {on.swaps
              ? "Employees can offer to trade a shift with a coworker. The coworker accepts first."
              : "Off: no Swap Shift button. Swaps already asked for can still be answered."}
          </FeatureHeader>
          {on.swaps && (
            <div className="mt-4">
              <RuleChoices
                fields={[
                  field("swapApproval", "After the coworker accepts", APPROVAL),
                  field(
                    "swapDays",
                    "Shifts they can swap for, up to",
                    opts(SWAP_DAYS_CHOICES, (d) => `${d} days ahead`),
                  ),
                ]}
              />
            </div>
          )}
        </section>
      )}

      {show("crew-picker") && (
        <section id="crew-picker" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <h2 className="text-lg font-semibold">Crew Picker</h2>
          <p className="mb-4 text-sm text-slate-500">
            How far past call time the crew picker looks for people who can come late, and when it warns that someone is close to their weekly hour
            limit.
          </p>
          <RuleChoices
            fields={[
              field(
                "comeLate",
                "Can come late, up to",
                opts(COME_LATE_CHOICES, (m) => (m === 0 ? "Off" : m < 60 ? `${m} minutes` : m === 60 ? "1 hour" : `${m / 60} hours`)),
              ),
              field(
                "nearLimit",
                "Warn within",
                opts(NEAR_LIMIT_CHOICES, (h) => (h === 0 ? "Off" : `${count(h, "hour")} of the limit`)),
              ),
            ]}
          />
        </section>
      )}

      {show("graduation") && (
        <section id="graduation" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <h2 className="text-lg font-semibold">Graduation Terms</h2>
          <p className="mb-4 text-sm text-slate-500">
            The month each term ends. Employee profiles offer Spring, Summer and Fall from last year to six years out, and the Shifts by Graduation
            report and staff imports use these months.
          </p>
          <RuleChoices fields={[field("gradSpring", "Spring", MONTHS), field("gradSummer", "Summer", MONTHS), field("gradFall", "Fall", MONTHS)]} />
        </section>
      )}

      {show("certification-warnings") && (
        <section id="certification-warnings" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <h2 className="text-lg font-semibold">Certification Warnings</h2>
          <p className="mb-4 text-sm text-slate-500">
            How long before a certification expires that Staff › Certifications and the alerts start warning.
          </p>
          <RuleChoices
            fields={[
              field(
                "certWarnDays",
                "Warn",
                opts(CERT_WARN_CHOICES, (d) => `${d} days before`),
              ),
            ]}
          />
        </section>
      )}

      {show("availability-tab") && (
        <section id="availability-tab" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <FeatureHeader feature="availability" on={on.availability} title="Availability Tab">
            {on.availability
              ? "Employees mark the times they can't work, and the crew picker shows it."
              : "Off: no Availability tab and no availability due dates. Availability already saved is kept."}
          </FeatureHeader>
        </section>
      )}

      {on.availability && show("availability-due") && (
        <section id="availability-due" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <FeatureHeader feature="availabilityDue" on={on.availabilityDue} title="Availability Due Dates">
            {on.availabilityDue
              ? "The last day employees can put in each month's availability. Anyone who adds or changes availability for a month after its due date shows up on the Late Availability report. Three months show at a time; a month moves off once its date passes. Leave a month blank if it has no due date."
              : "Off: employees can put in availability any time, and there's no Late Availability report."}
          </FeatureHeader>
          {on.availabilityDue && (
            <div className="mt-4">
              <AvailabilityDueForm dates={due} months={dueMonths(due)} />
            </div>
          )}
          {on.availabilityDue && (
            <div id="availability-reminders" className="mt-6 scroll-mt-4 border-t border-slate-100 pt-4">
              <FeatureHeader feature="availabilityReminders" on={on.availabilityReminders} title="Availability Reminders">
                {on.availabilityReminders
                  ? "3 days and 1 day before a month's availability is due, anyone who hasn't put in availability for that month gets a reminder by email and push, at 9 AM. Repeating entries, like a class schedule, don't count as putting it in. Administrators and full-time staff aren't reminded. Each person can turn it off in Profile › Notifications."
                  : "Off: no reminders before availability is due."}
              </FeatureHeader>
            </div>
          )}
        </section>
      )}

      {show("leave-tab") && (
        <section id="leave-tab" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <FeatureHeader feature="leave" on={on.leave} title="Leave Tab">
            {on.leave
              ? "Employees request time off, and approved leave keeps them off the crew picker."
              : "Off: no Leave tab and no leave requests. Leave already saved is kept."}
          </FeatureHeader>
          {on.leave && (
            <div className="mt-4">
              <RuleChoices
                fields={[
                  field("leaveApproval", "When someone asks for leave", APPROVAL),
                  field(
                    "leaveMaxDays",
                    "Longest request",
                    opts(LEAVE_MAX_CHOICES, (d) => `${d} days`),
                  ),
                ]}
              />
            </div>
          )}
        </section>
      )}

      {show("hours") && (
        <section id="hours" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <FeatureHeader feature="hourLimits" on={on.hourLimits} title="Weekly Hour Limits">
            {on.hourLimits
              ? `The most hours each kind of employee can be scheduled ${weekSpan()}. Released and open shifts are only offered to people with enough hours left that week. Leave a box blank for no limit.`
              : "Off: no one has a weekly hour limit, and hour limits don't show anywhere."}
          </FeatureHeader>
          {on.hourLimits && (
            <div className="mt-4">
              <WeeklyLimitsForm limits={limits} />
              <div className="mt-6 border-t border-slate-100 pt-4">
                <LimitOffDatesForm ranges={limits.off ?? []} />
              </div>
            </div>
          )}
        </section>
      )}

      {show("scheduler-publishing") && (
        <section id="scheduler-publishing" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <h2 className="font-semibold">Full-Time Staff Publishing</h2>
          <p className="mb-4 text-sm text-slate-500">
            Schedulers publish only the trainings they oversee (Jake, Nov 27): pick which training show types. They always publish Clock-In shifts
            like Office Hours - CLOCK IN (Dec 1). Games and broadcasts wait for an administrator to publish.
          </p>
          <SchedulerPublishForm
            showTypes={showTypes.filter(isTrainingType).map(({ id, name }) => ({ id, name }))}
            checked={publishRules.showTypeIds ?? showTypes.filter(isTrainingType).map((t) => t.id)}
            hourlyOnly={publishRules.hourlyOnly}
          />
        </section>
      )}

      {show("scheduler-alerts") && (
        <section id="scheduler-alerts" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <h2 className="font-semibold">Full-Time Staff Alerts</h2>
          <p className="mb-4 text-sm text-slate-500">
            Schedulers you turn on get an email (and a push notification, if they use them) when someone releases a shift or asks to pick one up in
            the show types and positions they schedule. Administrators already get these.
          </p>
          <SchedulerAlerts
            initial={alertIds}
            schedulers={people
              .filter((p) => p.role === "scheduler" && p.active)
              .map((p) => ({
                id: p.id,
                firstName: p.firstName,
                lastName: p.lastName,
                photoVersion: p.photoVersion,
                scope: [
                  ...showTypes.filter((t) => p.showTypeIds.includes(t.id)).map((t) => t.name),
                  ...positions.filter((x) => p.positionIds.includes(x.id)).map((x) => x.name),
                ].join(", "),
              }))}
          />
        </section>
      )}

      {/* Walkthrough (Dec 7, Jake): what full-time staff see about the crew is a choice made here, on purpose. */}
      {show("staff-access") && (
        <section id="staff-access" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <h2 className="mb-1 font-semibold">Full-Time Staff Access</h2>
          <p className="mb-4 text-sm text-slate-500">What full-time staff see about the crew. Administrators always see all of it.</p>
          <div className="space-y-4">
            <FeatureHeader feature="staffContact" on={on.staffContact} title="Emails and Staff Notes">
              {on.staffContact
                ? "Full-time staff see each employee's email on Staff, and read and write Staff Notes. Expected Graduation shows to them but only administrators change it."
                : "Off: full-time staff don't see employees' emails or Staff Notes. Phone numbers still show on Staff."}
            </FeatureHeader>
            <div className="border-t border-slate-100 pt-4">
              <FeatureHeader feature="boardPhones" on={on.boardPhones} title="Phone Numbers on the Game Day Board">
                {on.boardPhones
                  ? "Full-time staff get a Call button with the phone number of anyone due or missing on the Game Day Board."
                  : "Off: only people who manage the Time Clock see phone numbers on the Game Day Board."}
              </FeatureHeader>
            </div>
          </div>
        </section>
      )}

      {show("roles") && (
        <section id="roles" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <h2 className="text-lg font-semibold">Roles</h2>
          <p className="mb-4 text-sm text-slate-500">
            The three built-in roles, and roles your department adds. A role built on Full-Time Staff can also do the administrator jobs you pick for
            it.
          </p>
          <RolesCard
            roles={roles}
            counts={Object.fromEntries(roles.map((r) => [r.id, people.filter((p) => p.customRoleId === r.id && p.role === r.base).length]))}
          />
        </section>
      )}

      {show("pay-period") && (
        <section id="pay-period" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <h2 className="text-lg font-semibold">Pay Period</h2>
          <p className="mb-4 text-sm text-slate-500">
            How long pay periods are, and for weekly and 2-week ones, the first day of any of them. Payroll › Pay Period uses this. (Moved here from
            Pay Period, 2026-11-14.)
          </p>
          <PayPeriodStartForm start={await payPeriodStart(DEFAULT_PERIOD_START)} length={rules().periodLength} />
        </section>
      )}

      {show("overtime") && (
        <section id="overtime" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <h2 className="text-lg font-semibold">Overtime</h2>
          <p className="mb-4 text-sm text-slate-500">
            Hours in one week before overtime shows in the Pay Period download and the Fix Before Payroll list. CallTime doesn&apos;t change
            anyone&apos;s pay for it.
          </p>
          <RuleChoices
            fields={[
              field(
                "overtimeAfter",
                "Overtime after",
                opts(OVERTIME_CHOICES, (n) => `${n} hours`),
              ),
            ]}
          />
        </section>
      )}

      {show("kronos-unit") && (
        <section id="kronos-unit" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
          <h2 className="text-lg font-semibold">Kronos Unit</h2>
          <p className="mb-4 text-sm text-slate-500">Every shift&rsquo;s pay is divided by this to get units on Payroll › Pay Period.</p>
          <UnitForm dollars={rules().unitDollars} />
        </section>
      )}

      {show("permissions") && <PermissionsSection meId={meId} people={people} showTypes={showTypes} positions={positions} roles={roles} />}
    </>
  );
}

/** Call Time Rules (Jake, 2026-11-24): each position's call time from the game time. */
async function CallTimesCard() {
  const [rules, withPositions, positions] = await Promise.all([callRules(), listShowTypesWithPositions(), listPositions()]);
  const sports = [...new Set(withPositions.flatMap((t) => t.sports.map((x) => x.name)))].sort((a, b) => a.localeCompare(b));
  return (
    <section id="call-times" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
      <h2 className="text-lg font-semibold">Call Time Rules</h2>
      <p className="mb-4 text-sm text-slate-500">
        How long before the game time (on air) each position is called, by show type, sport and position. New games, positions added to a game and
        imported games use them, and moving a game&apos;s time moves these calls with it.
      </p>
      <CallRulesForm
        on={rules.on}
        rules={rules.rules}
        saved={rules.saved}
        showTypes={withPositions.map(({ id, name }) => ({ id, name }))}
        positions={positions.map(({ id, name }) => ({ id, name }))}
        sports={sports}
      />
    </section>
  );
}

function PermissionsSection({
  meId,
  people,
  showTypes,
  positions,
  roles,
}: {
  meId: number;
  people: React.ComponentProps<typeof PermissionsList>["people"];
  showTypes: Awaited<ReturnType<typeof listShowTypes>>;
  positions: Awaited<ReturnType<typeof listPositions>>;
  roles: CustomRole[];
}) {
  const admins = people.filter((p) => p.role === "admin" && p.active).length;
  return (
    <>
      <section id="permissions" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">Permissions</h2>
          <p className="text-sm text-slate-500">
            {admins} of {MAX_ADMINS} administrators
          </p>
        </div>
        <p className="mt-1 mb-4 text-sm text-slate-500">Tap someone to change their role. What each role can do is in Roles above.</p>
        <PermissionsList
          meId={meId}
          people={people}
          showTypes={showTypes.map((t) => ({ id: t.id, name: t.name, color: t.color }))}
          positions={positions.map((p) => ({ id: p.id, name: p.name }))}
          roles={roles}
        />
      </section>
    </>
  );
}
