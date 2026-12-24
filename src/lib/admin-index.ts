import { ADMIN_GROUPS, adminHref as A } from "@/lib/admin-groups";

// Every administrator setting, for the search box on Admin settings (Jake, 2026-11-01).
// `words` are other ways someone might ask for it. Keep this list in step with the page's sections.

export type SettingEntry = { title: string; where: string; href: string; words: string };

const ENTRIES: SettingEntry[] = [
  // Setup
  {
    title: "Setup Checklist",
    where: "Admin settings › Setup",
    href: "/admin?section=setup",
    words: "getting started new department onboarding first steps",
  },
  // Customization
  { title: "Tab Names", where: "Admin settings › Customization", href: A(null, "tab-names"), words: "rename tabs labels menu navigation" },
  {
    title: "Dashboard for Everyone",
    where: "Admin settings › Customization",
    href: A(null, "dashboard"),
    words: "panels hide starting layout home page widgets",
  },
  {
    title: "Department Name",
    where: "Admin settings › Customization",
    href: A(null, "department-name"),
    words: "school name title sender browser tab",
  },
  {
    title: "Contact and Help",
    where: "Admin settings › Customization",
    href: A(null, "support-contact"),
    words: "support email phone policy privacy terms accessibility questions help links status",
  },
  { title: "Header Color", where: "Admin settings › Customization", href: A(null, "header-color"), words: "colour sidebar theme brand tabs bar" },
  { title: "Secondary Color", where: "Admin settings › Customization", href: A(null, "secondary-color"), words: "colour top bar theme brand" },
  { title: "Logo", where: "Admin settings › Customization", href: A(null, "logo"), words: "image brand picture svg png" },
  { title: "Background Image", where: "Admin settings › Customization", href: A(null, "background"), words: "picture wallpaper photo fade" },
  // Scheduling
  {
    title: "Employees Clock In",
    where: "Admin settings › Scheduling",
    href: A("scheduling", "clock-in"),
    words: "time clock punch hourly flat rate clock-in window",
  },
  {
    title: "Tardy Warnings",
    where: "Admin settings › Scheduling",
    href: A("scheduling", "tardy-warnings"),
    words: "late tardies semester warning count spring summer fall term",
  },
  {
    title: "Running Late",
    where: "Admin settings › Scheduling",
    href: A("scheduling", "running-late"),
    words: "late button delay minutes window employee shift",
  },
  {
    title: "New Game Starting Times",
    where: "Admin settings › Scheduling",
    href: A("scheduling", "game-defaults"),
    words: "default game times start on air end new game form",
  },
  { title: "Overtime", where: "Admin settings › Scheduling", href: A("scheduling", "overtime"), words: "40 hours week over payroll download" },
  { title: "Late Clock-Ins", where: "Admin settings › Scheduling", href: A("scheduling", "late"), words: "tardy late minutes report" },
  {
    title: "Auto Clock-Out",
    where: "Admin settings › Scheduling",
    href: A("scheduling", "auto-clock-out"),
    words: "distance location backup clock out venue office miles",
  },
  {
    title: "Game Day Contact",
    where: "Admin settings › Scheduling",
    href: A("scheduling", "game-day-contact"),
    words: "producer call phone running late game day contact",
  },
  {
    title: "Forgotten Clock-Outs",
    where: "Admin settings › Scheduling",
    href: A("scheduling", "forgotten-clock-outs"),
    words: "still clocked in flag grace no shift office hours limit",
  },
  {
    title: "Shift Releases and Pickups",
    where: "Admin settings › Scheduling",
    href: A("scheduling", "pickups"),
    words: "release pick up open shifts approval automatic hours before call time cutoff window",
  },
  {
    title: "What I've Earned",
    where: "Admin settings › Scheduling",
    href: A("scheduling", "earnings"),
    words: "student pay earnings paycheck payroll see own pay closed pay period timesheets confirmed per employee dashboard link",
  },
  { title: "Shift Swaps", where: "Admin settings › Scheduling", href: A("scheduling", "swaps"), words: "trade swap coworker approval days ahead" },
  { title: "Crew Picker", where: "Admin settings › Scheduling", href: A("scheduling", "crew-picker"), words: "come late near limit warning" },
  {
    title: "Call Time Rules",
    where: "Admin settings › Scheduling",
    href: A("scheduling", "call-times"),
    words: "call time game time on air hours before broadcast videoboard football stage manager toc logger dak replay",
  },
  {
    title: "Graduation Terms",
    where: "Admin settings › Scheduling",
    href: A("scheduling", "graduation"),
    words: "spring summer fall semester month graduate",
  },
  {
    title: "Certification Warnings",
    where: "Admin settings › Scheduling",
    href: A("scheduling", "certification-warnings"),
    words: "expire expiring license days",
  },
  {
    title: "Leave",
    where: "Admin settings › Scheduling",
    href: A("scheduling", "leave-tab"),
    words: "time off vacation approval automatic longest request",
  },
  { title: "Availability", where: "Admin settings › Scheduling", href: A("scheduling", "availability-tab"), words: "unavailable times can't work" },
  {
    title: "Availability Due Dates",
    where: "Admin settings › Scheduling",
    href: A("scheduling", "availability-due"),
    words: "deadline late availability month",
  },
  {
    title: "Availability Reminders",
    where: "Admin settings › Scheduling",
    href: A("scheduling", "availability-reminders"),
    words: "remind reminder due soon notify email push availability 3 days 1 day",
  },
  {
    title: "Weekly Hour Limits",
    where: "Admin settings › Scheduling",
    href: A("scheduling", "hours"),
    words: "max hours cap student tes 20 29 dates without limits not enforced break school not in session semester",
  },
  {
    title: "Full-Time Staff Publishing",
    where: "Admin settings › Scheduling",
    href: A("scheduling", "scheduler-publishing"),
    words: "publish schedulers trainings office hours",
  },
  {
    title: "Full-Time Staff Alerts",
    where: "Admin settings › Scheduling",
    href: A("scheduling", "scheduler-alerts"),
    words: "email schedulers releases pickups notify",
  },
  {
    title: "Full-Time Staff Access",
    where: "Admin settings › Scheduling",
    href: A("scheduling", "staff-access"),
    words: "email staff notes phone numbers game day board privacy schedulers",
  },
  { title: "Roles", where: "Admin settings › Scheduling", href: A("scheduling", "roles"), words: "custom role powers jobs permissions" },
  {
    title: "Pay Period",
    where: "Admin settings › Scheduling",
    href: A("scheduling", "pay-period"),
    words: "pay period length weekly biweekly first day payroll",
  },
  { title: "Kronos Unit", where: "Admin settings › Scheduling", href: A("scheduling", "kronos-unit"), words: "units payroll dollars 25" },
  {
    title: "Permissions",
    where: "Admin settings › Scheduling",
    href: A("scheduling", "permissions"),
    words: "administrator scheduler employee role change admins",
  },
  // Time and Language
  {
    title: "Time and Language",
    where: "Admin settings › Time and Language",
    href: "/admin?section=time",
    words: "time zone date format 24 hour country week starts",
  },
  // Notifications
  {
    title: "What Changed This Week",
    where: "Admin settings › Notifications",
    href: A("notifications", "changes-email"),
    words: "wednesday email changes release notes day time",
  },
  {
    title: "Quiet Hours Starting Times",
    where: "Admin settings › Notifications",
    href: A("notifications", "quiet-hours"),
    words: "overnight push night default 11 pm 7 am",
  },
  { title: "The Week Ahead", where: "Admin settings › Notifications", href: A("notifications", "week-ahead"), words: "monday email summary weekly" },
  {
    title: "Coverage Outlook",
    where: "Admin settings › Notifications",
    href: A("notifications", "coverage-outlook"),
    words: "empty spots open free people email monday two weeks",
  },
  {
    title: "Shift Reminders",
    where: "Admin settings › Notifications",
    href: A("notifications", "reminders"),
    words: "remind before shift push email hours",
  },
  { title: "Birthdays", where: "Admin settings › Notifications", href: A("notifications", "birthdays"), words: "birthday greeting wish happy" },
  { title: "Email Sender", where: "Admin settings › Notifications", href: A("notifications", "email-sender"), words: "from name reply to email" },
  {
    title: "Feedback and Feature Requests",
    where: "Admin settings › Notifications",
    href: A("notifications", "feedback-copy"),
    words: "feedback copy email",
  },
  {
    title: "Who Can Get Notifications",
    where: "Admin settings › Notifications",
    href: A("notifications", "who-can-get"),
    words: "push email turned on devices setup steps employees",
  },
  {
    title: "Message Templates",
    where: "Admin settings › Notifications",
    href: A("notifications", "templates"),
    words: "wording alerts text push email messages",
  },
  // Sign-In
  { title: "Stay Signed In", where: "Admin settings › Sign-In", href: A("sign-in", "sessions"), words: "session length days logged in log out" },
  {
    title: "Passwords",
    where: "Admin settings › Sign-In",
    href: A("sign-in", "passwords"),
    words: "lockout wrong password length shortest security",
  },
  { title: "Emailed Sign-In Codes", where: "Admin settings › Sign-In", href: A("sign-in", "codes"), words: "code minutes email login" },
  {
    title: "Require 2-Step for Administrators",
    where: "Admin settings › Sign-In",
    href: A("sign-in", "require-two-step"),
    words: "mfa two factor 2-step authenticator app required administrators start date grace period reminder",
  },
  {
    title: "Face ID for Administrators",
    where: "Admin settings › Sign-In",
    href: A("sign-in", "face-id"),
    words: "passkey touch id biometric two factor mfa 2-step authenticator app totp backup codes",
  },
  // Integration
  {
    title: "Activity Log Retention",
    where: "Admin settings › Activity",
    href: "/admin?section=activity#activity-keep",
    words: "keep delete purge old entries audit log how long records",
  },
  { title: "Weather", where: "Admin settings › Integration", href: A("integration", "weather"), words: "game day forecast city" },
  { title: "Matchup Preview", where: "Admin settings › Integration", href: A("integration", "matchup"), words: "espn school opponent record" },
  { title: "Slack", where: "Admin settings › Integration", href: A("integration", "slack"), words: "channels dashboard messages" },
  // Others
  {
    title: "Shift Details Templates",
    where: "Admin settings › Shift Details",
    href: "/admin?section=shift-details&group=templates#shift-details",
    words: "where to start pass dress code",
  },
  {
    title: "Position Checklists",
    where: "Admin settings › Shift Details",
    href: "/admin?section=shift-details&group=checklists#checklists",
    words: "checklist upload pdf word tick off pregame gameday position",
  },
  {
    title: "Production Books",
    where: "Admin settings › Shift Details",
    href: "/admin?section=shift-details&group=production-books#production-books",
    words: "production book tech book xlsx show at a glance cameras replay td engineer",
  },
  { title: "Achievements Tracker", where: "Admin settings › Achievements", href: "/admin?section=achievements", words: "badges earned" },
  { title: "Activity", where: "Admin settings › Activity", href: "/admin?section=activity", words: "log history audit who changed" },
  {
    title: "How Long Things Are Kept",
    where: "Admin settings › Your Data",
    href: "/admin?section=data#keep",
    words: "retention delete checklist ticks undo days records",
  },
  {
    title: "Built-In Limits",
    where: "Admin settings › Your Data",
    href: "/admin?section=data#limits",
    words: "upload size file limit mb image logo import repeat open shifts sign-in code tries fixed",
  },
  { title: "Your Data", where: "Admin settings › Your Data", href: "/admin?section=data", words: "export download backup clear staff" },
  // Elsewhere
  {
    title: "Employee Types",
    where: "Staff › Employee Types",
    href: "/staff/employee-types",
    words: "student tes psc full-time paid kronos id hour limit",
  },
  {
    title: "Show Types",
    where: "Staff › Show Types",
    href: "/staff/show-types",
    words: "linear digital videoboard training sports show levels level 1 2 3 show formats pcr-c pcr c smaller crew",
  },
  { title: "Positions and Pay Rates", where: "Staff › Positions", href: "/staff/positions", words: "camera director rates pay only some games" },
  {
    title: "Import Work History",
    where: "Staff › Employees",
    href: "/staff/import-history",
    words: "humanity past shifts history import excel csv hours before calltime migrate old",
  },
  { title: "Certifications", where: "Staff › Certifications", href: "/staff/certifications", words: "license required training expire" },
  { title: "Achievements", where: "Staff › Achievements", href: "/staff/achievements", words: "badges awards" },
  { title: "Pay Rates", where: "Payroll › Pay Rates", href: "/payroll/show-type-rates", words: "pay per game hourly rate types" },
  { title: "Pay Period", where: "Payroll › Pay Period", href: "/payroll/pay-period", words: "units kronos payroll length" },
];

/** Settings behind a button inside their section say so (Admin settings › Scheduling › Permissions). */
export const SETTINGS_INDEX: SettingEntry[] = ENTRIES.map((e) => {
  const [, section, group] = e.href.match(/section=([\w-]+)&group=([\w-]+)/) ?? [];
  const label = group && ADMIN_GROUPS[section]?.find((g) => g.id === group)?.label;
  return label ? { ...e, where: `${e.where} › ${label}` } : e;
});

/** Entries matching every word typed, best title matches first. */
export function searchSettings(query: string, list = SETTINGS_INDEX): SettingEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return list
    .filter((e) => words.every((w) => `${e.title} ${e.where} ${e.words}`.toLowerCase().includes(w)))
    .sort((a, b) => Number(!a.title.toLowerCase().includes(words[0])) - Number(!b.title.toLowerCase().includes(words[0])));
}
