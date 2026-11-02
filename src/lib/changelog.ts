/**
 * What changed in CallTime, in plain words, for the Wednesday "What Changed This Week" email to Jake
 * (src/lib/changes-email.ts, Jake 2026-10-21). Add an entry with every change people would notice,
 * dated the day it went live (department time). `for` is who sees it: "all" is every permission,
 * otherwise the one permission it's for.
 */
export type ChangeAudience = "all" | "admin" | "scheduler" | "employee";
export type Change = { date: string; for: ChangeAudience; text: string };

export const CHANGES: Change[] = [
  // November 1, 2026
  { date: "2026-11-02", for: "admin", text: "Admin settings › Scheduling and Notifications now have buttons that group related settings: Clock-In/Clock Out, Shift Release & Pickups, Availability and Permissions in Scheduling, and Email Notifications and Push Notifications in Notifications. Everything else stays on the main page, and the search box takes you straight to the right button." },
  { date: "2026-11-01", for: "admin", text: "Behind the scenes: Schedule, Staff, Payroll, Reports, Time Clock, Leave, polls, certifications and achievements now each belong to a department, and every change checks it is made in the right one. You still have one department, so nothing looks different; this is the groundwork for adding a second." },
  { date: "2026-11-01", for: "admin", text: "Admin settings has a search box: type a word like \"hour limit\", \"logo\" or \"vacation\" and tap the setting to go straight to it. It also finds settings on the Staff and Payroll tabs." },
  { date: "2026-11-01", for: "admin", text: "New Admin settings › Setup: a checklist for getting a department going (name, time zone, show types, positions and rates, staff, first game, publishing, email, and the reminder timer). Each step ticks itself off from what's really saved, and a line at the top of Admin settings shows what's left." },
  { date: "2026-11-01", for: "admin", text: "Behind the scenes: the database now has departments, with everything in yours, as the first step toward more than one department on a site. Nothing looks different yet. A brand-new school's database now also sets itself up in one go." },
  { date: "2026-11-01", for: "admin", text: "Staff › Employee Types: each type can now have its own Paid, Weekly Hour Limit and Kronos ID (Banner or Employee ID). Leave one on \"Same as\" to follow the type it works like." },
  { date: "2026-11-01", for: "admin", text: "Graduation terms are now a rolling list from last year to six years out, with Summer added. Set the month each term ends in Admin settings › Scheduling › Graduation Terms; profiles, staff imports and Shifts by Graduation use them." },
  { date: "2026-11-01", for: "admin", text: "Admin settings › Scheduling › Forgotten Clock-Outs: choose how long after a shift ends Time Clock flags someone still clocked in, and how long an Office Hours or training clock-in can run." },
  { date: "2026-11-01", for: "admin", text: "Show types now have a Make It a Training button (Staff › Show Types) and positions an Only Some Games checkbox, instead of going by the words \"train\" and \"observe\" in the name. Existing ones were set from their names." },
  { date: "2026-11-01", for: "admin", text: "New Admin settings › Scheduling › Shift Releases and Pickups and Shift Swaps: turn each on or off, choose whether pickups and swaps wait for an administrator or go through automatically, and how far ahead swaps can reach." },
  { date: "2026-11-01", for: "admin", text: "Admin settings › Scheduling › Leave Tab: leave requests can be approved automatically, and you set the longest one request can be." },
  { date: "2026-11-01", for: "admin", text: "New Admin settings › Scheduling › Crew Picker: how far past call time it looks for people who can come late, and when it warns that someone is near their weekly hour limit." },
  { date: "2026-11-01", for: "admin", text: "New Shift Details for This Game on each game's page: change where to start, the pass or the dress code for just that game. A blank box keeps the template's, and Use the Templates goes back." },
  { date: "2026-11-01", for: "admin", text: "Admin settings › Scheduling › Certification Warnings: choose how many days before a certification expires the warnings start." },
  { date: "2026-11-01", for: "admin", text: "Admin settings › Notifications › Birthdays: turn birthdays off for everyone (greetings, the Birthdays panel and Wish Happy Birthday), and pick the hour greetings go out." },
  { date: "2026-11-01", for: "admin", text: "Admin settings › Customization › Dashboard: hide any panel from everyone's Dashboard. On your Dashboard, Customize Dashboard has Make This Everyone's Starting Layout, which is what people see until they customize their own." },
  { date: "2026-11-01", for: "all", text: "Customize Dashboard has a Use the Starting Layout button to go back to the department's layout." },
  { date: "2026-11-01", for: "admin", text: "New Admin settings › Customization › Tab Names: rename any tab, like Schedule to Crew Calendar." },
  { date: "2026-11-01", for: "admin", text: "New Admin settings › Sign-In: how long people stay signed in (with a separate time for administrators), how many wrong passwords before password sign-in waits and for how long, how long emailed codes work, and the shortest password." },
  { date: "2026-11-01", for: "employee", text: "Shift Details can now be changed for one game, so the box always matches that game." },
  // October 30, 2026
  { date: "2026-10-30", for: "employee", text: "New Shift Details button beside Matchup Preview on your upcoming shifts: it shows where to start, whether the event needs a pass, and the dress code." },
  { date: "2026-10-30", for: "admin", text: "New Admin settings › Shift Details: set where to start, whether a pass is required (with pass details), and the dress code for each show type, and for each sport within a show type. Employees see them in the Shift Details box on their upcoming shifts (pass details only when a pass is required). A sport's template wins for that sport's games, and anything it leaves blank comes from the show type's." },
  { date: "2026-10-30", for: "admin", text: "Shift Details has a Copy To button under each show type: it copies that show type's templates to another one, like Digital broadcast to Linear broadcast. A template the other show type already has for the same sport is replaced." },
  { date: "2026-10-30", for: "admin", text: "Shift Details: Gymnastics (and Equestrian, Track & Field, Swimming & Diving, Golf, Tennis and Cross Country) are now Sport choices, and pass details only show employees when a pass is required." },
  { date: "2026-10-30", for: "admin", text: "Reports › Shifts by Graduation has a Show Type pick, so you can run the report for one show type at a time (or All Show Types)." },
  // October 29, 2026
  { date: "2026-10-29", for: "scheduler", text: "Fixed: imported videoboard games got every Videoboard position. Import Schedule now uses the Sport column's positions for a show type with sports, and a row with no sport (or one the show type doesn't have) is listed to fix instead of imported with every position. One-row-per-shift files can have a Sport column too." },
  { date: "2026-10-29", for: "admin", text: "Student Leadership Team now pays like Office Hours: one hourly rate on every show type, $9 an hour for students (no TES rate). Change it in Payroll › Time Card." },
  { date: "2026-10-29", for: "scheduler", text: "Import Schedule now reads a Second Show Type column: each game gets a second crew, like New Game's second show type. A show type with sports (like Videoboard) uses the Sport column's positions. In a one-row-per-shift file, the same game on the same day with two show types becomes one game with two crews." },
  { date: "2026-10-29", for: "admin", text: "Show types can have sports, each with its own positions and how many: open a show type on Staff › Show Types and use + Add Sport (it starts with the show type's positions). Built for videoboard, where the crew depends on the sport." },
  { date: "2026-10-29", for: "scheduler", text: "New Game asks which sport when the show type has sports (like Videoboard), then starts with that sport's positions. The sport is saved on the game." },
  { date: "2026-10-29", for: "admin", text: "New Admin settings › Your Data › Clear Staff: deletes everyone but you (type DELETE to confirm), for taking test employees off before real staff sign up. Their past work stays in Reports and Payroll." },
  { date: "2026-10-29", for: "admin", text: "New Pay for This Game on each game's page: set a different rate for any position on just that game, like extra pay over a holiday or school break. \"Add $ to every usual rate\" fills them in quickly. Payroll, time sheets, the schedule budget and Reports use it; full-time staff still aren't paid, and employees never see pay." },
  { date: "2026-10-29", for: "admin", text: "Staff › Inactive has a Delete All button (administrators only) that deletes everyone listed there at once. Like deleting one person, their upcoming shifts become open spots and their past work stays in Reports and Payroll." },
  { date: "2026-10-29", for: "admin", text: "New Admin settings › Achievements: an achievement tracker showing every employee and the achievements they've earned, with dates. Pick one achievement to see who has it, or sort by most earned." },
  // October 27, 2026
  { date: "2026-10-27", for: "admin", text: "The CallTime website is ready for Google and AI search: a clearer page title and headings, a description search engines read, a sitemap, a robots file and an llms.txt summary, and it opens much faster (screenshots load as separate files; Lighthouse now scores 100 on speed, accessibility, best practices and SEO). It stays hidden from search until SEARCH_INDEXING is turned on (after the new domain and Auburn's IP answer); the signed-in app is never listed." },
  { date: "2026-10-27", for: "admin", text: "Fixed: the CallTime website's browser-tab icon now shows." },
  { date: "2026-10-27", for: "all", text: "Design polish: matching corners on cards, pop-ups and buttons, three button sizes used everywhere, softer shadows under pop-ups and menus, and line icons for close and done marks instead of typed symbols." },
  { date: "2026-10-27", for: "all", text: "Pages load with a gray outline in the shape of the page (Dashboard, Schedule, Staff, Payroll, Reports, Time Clock), so nothing jumps when it arrives. Empty lists show a small icon, and a button for the next step where there is one." },
  { date: "2026-10-27", for: "admin", text: "The CallTime website now uses the app's burnt orange as its one accent color, has the CallTime icon in the browser tab, and matches the app's corner sizes. Its small orange labels now meet the color contrast rule." },
  { date: "2026-10-26", for: "all", text: "On a coworker's birthday, the Dashboard banner has a Wish Happy Birthday button. They get a notification saying you wished them, and on your birthday you'll see how many coworkers wished you." },
  { date: "2026-10-26", for: "all", text: "A happy birthday push notification on your birthday. Turn it off in Profile › Notifications (\"It's my birthday\")." },
  { date: "2026-10-26", for: "admin", text: "Achievements can unlock for birthday wishes sent. Birthday Buddy (5), Party Starter (10) and Birthday Champion (20) are added and on. The birthday greeting's wording is in Admin settings › Notifications › Message Templates." },
  { date: "2026-10-26", for: "admin", text: "Achievements can now count several show types at once: check the ones that count, so trainings and Office Hours shifts can be left out." },
  { date: "2026-10-25", for: "all", text: "New Matchup Preview button on your upcoming games: both teams' record, conference record, ranking, RPI or NET, streak, last result and stat leaders, from ESPN and NCAA.com." },
  { date: "2026-10-25", for: "admin", text: "Admin settings › Integration › Matchup Preview: turn the button on or off and set your school. It shows on games whose Sport, title or show type names the sport." },
  { date: "2026-10-25", for: "admin", text: "Reports › Scheduled vs. Actual now shows pay too: scheduled pay, actual pay and the difference for each person, and the pay difference on each shift that ran off schedule." },
  { date: "2026-10-25", for: "admin", text: "New Staff › Achievements: make your own badges and give them by hand, or have them unlock on their own for shifts worked, availability in on time, or a first shift at a new position. Three starter ones are there, turned off until you turn them on." },
  { date: "2026-10-25", for: "all", text: "Achievements: you'll get a notification when you unlock one, and see yours in your profile under My Achievements." },
  // October 25, 2026
  { date: "2026-10-25", for: "all", text: "Tapping a save button twice no longer saves twice: the button dims and a thin bar runs across the top until it's done." },
  { date: "2026-10-25", for: "all", text: "Pages show a loading screen right away on slow connections, and broken or old links show a \"Page not found\" page with a way back." },
  { date: "2026-10-25", for: "all", text: "If CallTime can't load at all, the error page has a link to the call sheet saved on your phone." },
  { date: "2026-10-25", for: "admin", text: "Admin settings › Activity shows how many errors happened this week, with an Errors page listing them. Jake gets an email when errors happen (at most one every 30 minutes)." },
  { date: "2026-10-25", for: "admin", text: "Approving the same pickup or swap twice at once (a double tap, or two admins) can no longer put someone on two spots or undo the swap." },
  { date: "2026-10-25", for: "all", text: "Behind the scenes: limits on how often one internet address can try passwords, ask for sign-in codes or sign up, and on how much feedback one person can send an hour." },

  // October 22, 2026
  { date: "2026-10-22", for: "all", text: "Security update for the software CallTime is built on, and for its email sender." },
  { date: "2026-10-22", for: "all", text: "On phones, the bottom tab bar shows up to five tabs and puts the rest under More, and the Time Clock page no longer slides sideways." },
  { date: "2026-10-22", for: "all", text: "iPhones no longer zoom in when you tap a text box." },
  { date: "2026-10-22", for: "all", text: "Staff profile pictures only show to people who are signed in or using their My Schedule link." },
  { date: "2026-10-22", for: "all", text: "Shift reminders can't go out twice, and one failed email no longer stops the other reminders and emails." },
  { date: "2026-10-22", for: "admin", text: "The new-hire sign-up link now has a code in it. Old links without it stop working, so copy the new one from Staff › Sign-up link for new hires. Admins can get a new link there anytime, and sign-ups are capped at 25 a day." },
  { date: "2026-10-22", for: "admin", text: "If someone types 20 wrong sign-in codes for an account in a day, emailed codes stop for that account until tomorrow and the admins get an email. Passwords and Face ID still work." },
  { date: "2026-10-22", for: "scheduler", text: "Buttons on the Schedule are bigger and easier to tap on phones." },
  { date: "2026-10-22", for: "all", text: "Behind the scenes: database updates run once while a new version is built, other websites can't show CallTime in a frame, and the Request a Demo form's spam limit holds up." },

  // October 21, 2026
  { date: "2026-10-21", for: "all", text: "A weekly \"What Changed This Week\" email now goes to Jake every Wednesday at 8 AM, and Leave Feedback / Request a Feature messages are saved so they can be listed in it." },
  { date: "2026-10-21", for: "admin", text: "Payroll › Pay Period shows each person's Kronos ID (Banner ID for students, Employee ID for everyone else) and their units by pay code, in the table and in the CSV/Excel downloads." },
  { date: "2026-10-21", for: "all", text: "Polls can go to everyone or only to the people in chosen positions, and only the people asked see the poll." },
  { date: "2026-10-21", for: "scheduler", text: "Schedulers can start polls too, and they get the results email for polls they started." },
  { date: "2026-10-21", for: "admin", text: "The Kronos unit amount moved to Admin settings › Scheduling, and the separate Kronos tab under Payroll was removed (units are on Pay Period)." },
  { date: "2026-10-21", for: "admin", text: "The Week Ahead send time now stays put after you save it, the email sender can have several reply-to addresses, and the notifications list shows 20 at a time." },
  { date: "2026-10-21", for: "admin", text: "New Admin settings: pay period length, how many minutes late counts as late, how early people can clock in, shift reminder times, default crew size per position, the day the week starts, show type colors, The Week Ahead day and time, the email sender name, a copy of feedback emails, and on/off switches for Leave and Availability." },
  { date: "2026-10-21", for: "admin", text: "Admin customization: set the department name, the weather city, your own employee types, show type pay rates, and custom roles with chosen powers." },
  { date: "2026-10-21", for: "admin", text: "Game day readiness: a call sheet that works offline, a status page, Export All Data, and a cap of 10 administrators." },
  { date: "2026-10-21", for: "admin", text: "Scheduler Alerts: pick schedulers who also get the release and pickup emails. Auto Clock-Out now has its own on/off switch." },
  { date: "2026-10-21", for: "all", text: "Password boxes have an eye button to show what you typed." },
  { date: "2026-10-21", for: "admin", text: "Certifications: track licenses and trainings under Staff › Certifications, require them for positions, and get alerts before they expire." },
  { date: "2026-10-21", for: "admin", text: "The Week Ahead: a Monday morning email with who's close to their hour limit, open released shifts, who's on leave, trainings and the schedule. Each admin picks Off, Weekly, Every 2 Weeks or Monthly." },
  { date: "2026-10-21", for: "scheduler", text: "Schedulers can publish trainings and Office Hours, and admins choose what else they're allowed to publish (Admin settings › Scheduling)." },
  { date: "2026-10-21", for: "all", text: "Sign in with a password or Face ID after the first email code, turn on dark mode in Profile › Appearance, and pick lock screen reminders for each shift." },
  { date: "2026-10-21", for: "admin", text: "Admins get email and push alerts for shift releases, pickup requests and leave requests, and choose which ones they want." },
  { date: "2026-10-21", for: "all", text: "Dashboard polls: vote on the Dashboard and change your vote until the poll closes." },
  { date: "2026-10-21", for: "admin", text: "Admins can start polls, see the counts, and get the results by email once when a poll closes." },

  // October 20, 2026
  { date: "2026-10-20", for: "admin", text: "Notifications moved to Admin settings, with editable message templates, a first sign-in setup guide, and Send Me a Test." },
  { date: "2026-10-20", for: "all", text: "Push notifications recover on their own and explain what's wrong when they can't be turned on." },
  { date: "2026-10-20", for: "admin", text: "Check Schedule looks for problems before you publish, and Reports has a new Scheduled vs. Actual report." },
  { date: "2026-10-20", for: "employee", text: "Shift swaps: ask a coworker to trade a shift. They accept, then an admin approves it." },
  { date: "2026-10-20", for: "all", text: "Behind the scenes: every table in the database is locked down with row-level security." },

  // October 19, 2026
  { date: "2026-10-19", for: "admin", text: "Availability can show several employees at once, and the header's request buttons stand out more." },
  { date: "2026-10-19", for: "admin", text: "Pay Period has an Adjusted Unit column, WEP-AV and other show types can have their own units, Change Show Type is on each game, and long tables can be sorted and searched by name." },
  { date: "2026-10-19", for: "employee", text: "The Time Card shows the WEP-AV pay rate." },
  { date: "2026-10-19", for: "all", text: "New Privacy, Terms, Cookies and Accessibility pages, a cookie notice on the website, and better color contrast for easier reading." },

  // October 16, 2026
  { date: "2026-10-16", for: "admin", text: "Shift History: see every change made to a shift from the ⋯ menu on the crew picker." },
  { date: "2026-10-16", for: "employee", text: "A Crew List button on your upcoming shifts shows who you're working with." },
  { date: "2026-10-16", for: "admin", text: "The Staff list shows 20 people a page." },

  // October 15, 2026
  { date: "2026-10-15", for: "admin", text: "Schedule › Tools: Import Schedule from Excel or CSV (full crews on new games, trainings without a game), and Delete Schedule can clear a whole month." },
  { date: "2026-10-15", for: "all", text: "The left tabs stay on screen while the page scrolls, and text stays readable over the background image." },
  { date: "2026-10-15", for: "admin", text: "Auto Clock-Out: clock people out when they're too far from the office and venues (with address suggestions), or one hour after their shift ends as a backup." },
  { date: "2026-10-15", for: "employee", text: "Clocking out asks for a note, filled in with the event and position." },
  { date: "2026-10-15", for: "admin", text: "On/off switches for employee clock-in, Slack, availability due dates and weekly hour limits, plus a custom background image." },
  { date: "2026-10-15", for: "employee", text: "Release Shift lets you pick who to send it to, and hours left are no longer shown to employees." },
  { date: "2026-10-15", for: "admin", text: "Admins approving a release see the person's hours left, and Reports uses a dropdown on phones." },
  { date: "2026-10-15", for: "all", text: "The app is now called CallTime, with a CallTime website and a Request a Demo form." },
  { date: "2026-10-15", for: "admin", text: "Breaks (Take a Break), the PSC employee type and pay rate, a Pay Period tab, Late Clock-Ins, a weather on/off switch, monthly availability due dates, and removed people stay in reports." },
  { date: "2026-10-15", for: "all", text: "Pages no longer hang when one database read gets stuck." },
];
