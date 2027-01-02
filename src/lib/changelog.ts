/**
 * What changed in CallTime, in plain words, for the Wednesday "What Changed This Week" email to Jake
 * (src/lib/changes-email.ts, Jake 2026-10-21). Add an entry with every change people would notice,
 * dated the day it went live (department time). `for` is who sees it: "all" is every permission,
 * otherwise the one permission it's for.
 */
export type ChangeAudience = "all" | "admin" | "scheduler" | "employee";
export type Change = { date: string; for: ChangeAudience; text: string };

export const CHANGES: Change[] = [
  {
    date: "2027-01-01",
    for: "all",
    text: "Tidier screens: the tip at the top of a tab stays on one line, Dashboard panels with nothing in them take one short line instead of a tall box, and Time Clock card titles match the rest of the app.",
  },
  {
    date: "2027-01-01",
    for: "admin",
    text: "On Staff \u203a Employees the Save button beside a note only shows once you have changed that note.",
  },
  {
    date: "2026-12-28",
    for: "admin",
    text: "Approving a new profile now shows a confirmation and stays on the profile.",
  },
  {
    date: "2026-12-28",
    for: "all",
    text: "The Day view of the schedule says Day Total instead of Week Total. A shift release no longer shows the same message twice. The Dashboard weather card shows the low on its own when the day's high has already passed. The leave date picker no longer jumps to a past year when you choose an earlier month.",
  },
  {
    date: "2026-12-27",
    for: "admin",
    text: "New Reports tab Graduation Planner: pick a graduation term to see which students graduate and how many people are trained in each of their positions before and after they leave.",
  },
  {
    date: "2026-12-27",
    for: "all",
    text: "Status chips now match: Approved, Period to Send, Still Open, Released, Thin, Disabled, No-show and Late each show a colored light and a word inside the same rounded tag, so the color is never the only clue.",
  },
  {
    date: "2026-12-27",
    for: "all",
    text: "Every page now follows one design spec: the same spacing, text sizes, corners, button heights and page titles. On phones every button and field is at least 44 pixels tall, and the Profile sections use the same switcher as the other tabs.",
  },
  {
    date: "2026-12-27",
    for: "scheduler",
    text: "New Bench Depth page under Staff. For each position it shows how many people are trained and who they are, flags positions with fewer than 5 as Thin with people who could cross-train, and counts who is free for each of the next 5 games. It is a reference, not a way to crew a game.",
  },
  {
    date: "2026-12-23",
    for: "all",
    text: "Bigger buttons on phones: Swap Shift, Shift Details, Running Late, Forgot to Clock Out, Search, Notifications and the tip buttons are now at least 44 pixels tall, so they are easier to tap.",
  },
  {
    date: "2026-12-23",
    for: "scheduler",
    text: "Select Crew now has a Not Available list under the others. It names qualified people who can't be picked and says Unavailable or Already booked.",
  },
  {
    date: "2026-12-23",
    for: "scheduler",
    text: "Call times count back real minutes from the game when the clocks change overnight, so a call set before the 2 AM change is no longer an hour off.",
  },
  {
    date: "2026-12-23",
    for: "employee",
    text: "A fresher look on phones: a bigger tab bar with a pill behind the open tab, a taller Clock In button, and Clock In, Pick Up, Request Shift and Request Leave now in burnt orange. Fields are bigger and no longer make the page zoom on iPhone, and pop-ups slide up from the bottom. My Schedule has a week strip to jump to a day, My Availability shows a day with nothing on it as one line, and your profile photo has an Add Photo button.",
  },
  {
    date: "2026-12-23",
    for: "all",
    text: "A softer look on computers: rounder cards, check boxes in the department color, clearer main buttons in dark mode, Today's column highlighted on the Schedule, and My Schedule has its own icon so it isn't mixed up with Schedule.",
  },
  {
    date: "2026-12-23",
    for: "admin",
    text: "Admin settings has a side menu on wide screens instead of two rows of tabs, the Staff table fits a laptop screen without side-scrolling (Email is on each person's page), and Manage Time Sheets filters Approval with buttons instead of a drop-down.",
  },
  {
    date: "2026-12-21",
    for: "admin",
    text: "Pay Period downloads now warn you instead of a plain pop-up: if Fix Before Payroll still has open items, a box lists each one with its count and offers Go Fix Them or Download Anyway. Close Pay Period shows the same list and says Close Anyway. Nothing is blocked. The Pay Period tiles no longer count up while loading, so the cards and the table always show the same totals, and Employee ID moved under each name so the vs. Last Period column is no longer cut off.",
  },
  {
    date: "2026-12-21",
    for: "admin",
    text: "Time sheet counts say what they count: Fix Before Payroll names the pay period and the Time Clock banner says it counts every date (with the oldest), which is why the numbers can differ.",
  },
  {
    date: "2026-12-21",
    for: "admin",
    text: "New Reports tab Season Over Season: hours and shifts for the last four seasons (August to July), by sport and by person, with the change from last season.",
  },
  {
    date: "2026-12-21",
    for: "admin",
    text: "View As on the Dashboard: pick any Employee or Full-Time Staff member and see their Dashboard read-only, with no trip through the Staff list. Visits are logged.",
  },
  {
    date: "2026-12-21",
    for: "admin",
    text: "Time Clock \u203a Clock-Out Requests: employees who forgot to clock out ask for a clock-out time. Approving sets the time but leaves the time sheet to be approved as usual. Requests also show in the Requests menu.",
  },
  {
    date: "2026-12-21",
    for: "scheduler",
    text: "Suggest Crew on a game's page picks one free, qualified person for each empty spot you schedule (most times in that position on this kind of show, then fewest hours that week). Untick anyone you don't want, then Add. Nothing is published.",
  },
  {
    date: "2026-12-21",
    for: "scheduler",
    text: "Saved Crews: name the crew on a game, then fill another game of the same sport with it from Saved Crews. People who are busy, not qualified, or over their weekly hour limit are skipped.",
  },
  {
    date: "2026-12-21",
    for: "scheduler",
    text: "Change Game Time moves a whole game (all crews, call times and every shift) by one new start time, keeping each person's time before the game. Anyone who would go over their weekly hour limit stops the change, and moved shifts need publishing again.",
  },
  {
    date: "2026-12-21",
    for: "scheduler",
    text: "Staff \u203a Crew Attendance shows who on your crews was late, a no-show or excused this semester. No pay is shown.",
  },
  {
    date: "2026-12-21",
    for: "scheduler",
    text: "The week grid gives busy days more room than empty ones, and Position view has a short key for the clock, person and card icons.",
  },
  {
    date: "2026-12-21",
    for: "employee",
    text: "Forgot to Clock Out: on your Dashboard, pick the clock-in and the time you left and add a note. An administrator approves it. Clock In shows as a plain notice (instead of a dimmed button) until it opens.",
  },
  {
    date: "2026-12-21",
    for: "employee",
    text: "Your own late count shows on your Dashboard before the warning, such as Late 2 of 3 times this semester.",
  },
  {
    date: "2026-12-21",
    for: "employee",
    text: "What I've Earned no longer shows an empty dropdown when no pay period is ready, and the Fall Wrap banner is easy to read in dark mode.",
  },
  {
    date: "2026-12-21",
    for: "admin",
    text: "Saving a new game is faster. Add Game now looks things up and saves in far fewer steps, so a weekly training that repeats for weeks saves about as quickly as a single game.",
  },
  {
    date: "2026-12-20",
    for: "scheduler",
    text: "The Game Day Board has a Find Replacement button on open spots and on anyone Due, Missing, Running Late or marked No-show. It lists only the people who are free for the whole shift (no unavailable day, availability, leave or overlapping shift), have hours left under their weekly limit, and are approved for that position and show type with current required certifications. Administrators and Full-Time Staff can see it, for every position on the board, with phone numbers where the board shows them. Only Administrators get an Assign button, which checks the person is still free, qualified and under their hours before putting them on the shift and tells them and the person replaced.",
  },
  {
    date: "2026-12-20",
    for: "scheduler",
    text: 'The numbers in Publish now agree. Check Schedule\'s "ready to publish" count comes from the same shifts Publish uses (it used to skip games already started and shifts you may not publish), and "This will notify" counts everyone who hears anything, people with shifts plus people told about open spots, counted once each, which is the number in Who Gets Notified. After you publish, the message uses that same number.',
  },
  {
    date: "2026-12-14",
    for: "admin",
    text: "Publish now shows Who Gets Notified before you press the button. Open it under the amber note to see each person with how many shifts are Added (new to them) or Changed (already theirs, edited), and who hears about open spots. The list follows the games you leave checked and hides when Don't Notify Anyone is on. Names only, no contact details.",
  },
  {
    date: "2026-12-14",
    for: "all",
    text: "Dark mode is easier to read: buttons keep white text, pop-up boxes dim the page instead of lightening it, links on the Privacy, Terms, Cookies and Accessibility pages show up, and the Game Day Board and team availability chips have clear contrast.",
  },
  {
    date: "2026-12-14",
    for: "all",
    text: "Layout fixes: wide tables on Pay Period and Staff show a soft edge when there is more to scroll to, the call sheet fits on a phone, the schedule's phone view menu names crew views as List, and long labels on the Payroll tiles wrap.",
  },
  {
    date: "2026-12-14",
    for: "employee",
    text: "Availability no longer offers a + on days that have already passed, and a one-time entry for a past day is turned away with a message.",
  },
  {
    date: "2026-12-13",
    for: "scheduler",
    text: 'New Game: the call time you type is the call time that saves. A call time is changed only when a Call Time Rule matches the positions you checked, and the step now says "This crew saves with a call time of" before you save. The Activity log shows the time that saved.',
  },
  {
    date: "2026-12-13",
    for: "scheduler",
    text: "Game Day Board and Time Clock now count from the same clock-ins: On the Clock is everyone clocked in (full-time staff and anyone clocked in without a shift too), and Missing matches the Time Clock's Should be clocked in count. A full-time person who is clocked in shows as In.",
  },
  {
    date: "2026-12-13",
    for: "scheduler",
    text: "The Publish button's number is now the count Publish opens on, everything unpublished from today on that you may publish, not just the dates on screen.",
  },
  {
    date: "2026-12-13",
    for: "scheduler",
    text: "Approve, Decline, No-show, Excused and Undo buttons say what they are doing (Approving…, Marking…) and wait until it is done, and No-show and Excused now confirm with a message. The + on the schedule is bigger and easier to press.",
  },
  {
    date: "2026-12-13",
    for: "employee",
    text: "What I've Earned: students can see their own approved pay once their department turns it on. Pay for a pay period shows only after it has ended, an administrator has closed it, and every time sheet in it is confirmed. Look at a pay period, a month, the year to date, or pick your own dates. It is an estimate of gross pay and not your official pay stub. Find it from the button at the top of your profile.",
  },
  {
    date: "2026-12-13",
    for: "admin",
    text: "What I've Earned is a new switch in Admin settings › Scheduling, off until you turn it on. Once on, students see their own pay for pay periods you've closed on Payroll › Pay Period, but only when every time sheet in that period is confirmed. Reopening a pay period hides it again. You can switch between needing every time sheet confirmed (the default) and only that student's own, and add a link on students' Dashboards. Pay amounts are never written to the activity log.",
  },
  {
    date: "2026-12-09",
    for: "scheduler",
    text: "Import Games names videoboard games with the sport: a game listed as Alabama St on the Women's Basketball sport now comes in as Women's Basketball vs Alabama St. A name that already starts with the sport, or a blank Sport, is left alone, and a game already on the schedule under the plain name still counts as a duplicate.",
  },
  {
    date: "2026-12-09",
    for: "scheduler",
    text: "Upload Production Book on the Dashboard: with Production Books turned on, the Dashboard lists your upcoming home games that don't have a production book yet, with an Add Book button for each. You see the games for the shows you schedule.",
  },
  {
    date: "2026-12-09",
    for: "admin",
    text: "Upload Production Book on the Dashboard: administrators get the same list of upcoming home games without a production book, so a book can be added without opening the game.",
  },
  {
    date: "2026-12-09",
    for: "admin",
    text: "Admin settings: Shift Details now holds Position Checklists and Production Books too, each behind its own button like Notifications. The settings and switches are the same; they just moved.",
  },
  {
    date: "2026-12-09",
    for: "admin",
    text: "Production Books: Admin settings has a new Production Books section (off until you turn it on). Then, on a game, use Production Book for This Game to upload that game's production book (.xlsx). The book's Away Team is checked against the game's opponent, and a different one asks before it's attached. Only what crew need is kept, not the file. Set which positions are camera, replay, TD or engineer in the same section.",
  },
  {
    date: "2026-12-09",
    for: "scheduler",
    text: "Production Book for This Game: on a game you schedule, upload its production book (.xlsx) so camera ops, replay operators, TDs and engineers get Show at a Glance on their shift. Needs an administrator to have turned on Production Books.",
  },
  {
    date: "2026-12-09",
    for: "employee",
    text: "Show at a Glance: when a game has a production book, your shift has a Show at a Glance button next to Shift Details. Camera ops and engineers see the crew cameras, replay operators see their own machine, output and looks, and TDs and engineers see what changed since the last home game.",
  },
  {
    date: "2026-12-08",
    for: "admin",
    text: "More of CallTime is in Admin settings: Tardy Warnings (how many tardies warn, when Summer and Fall start), Running Late (when the button shows and the longest delay), New Game Starting Times, Overtime (the weekly hours line), What Changed This Week (day and time), Quiet Hours Starting Times, How Long Things Are Kept (Checklist ticks and undoing a delete), Built-In Limits, and Contact and Help (who the policy pages send questions to, plus your own help links). Your Department Name now names the browser tab too. Picking a country keeps your time zone's name when it can and tells you when it changes it.",
  },
  {
    date: "2026-12-08",
    for: "admin",
    text: "Position Checklists: Admin settings has a new Position Checklists section (off until you turn it on). Upload each position's checklist as a PDF or Word file, check what was read, and approve it. Replace one any time by uploading the new file for the same position. A1 can have one for linear and one for digital shows. Ticks and notes belong to each person for each game and are deleted 90 days after.",
  },
  {
    date: "2026-12-08",
    for: "employee",
    text: "Checklist button: when your department has turned on Position Checklists, your shift has a Checklist button next to Shift Details. Tick items off as you go and see how many are done. Only you see your ticks, and every game starts with a clean checklist.",
  },
  {
    date: "2026-12-07",
    for: "all",
    text: 'Pages no longer scroll sideways because of a hidden help tip (Payroll\'s Pay Period was the worst). The Game Day Board\'s small labels and the Achievements dates are easier to read, the Board and Season Wrap have page titles for screen readers, and the Cookies page fits a phone. Dashboard panel names are in Title Case, the birthday confetti stays clear of the greeting, and "open" now only means a spot posted for pickup: unfilled spots on game cards say "empty".',
  },
  {
    date: "2026-12-07",
    for: "employee",
    text: "Before a shift there's one countdown, on Clock In; the pass shows when you're off instead. The Clocked out badge only shows after you clock out of the shift on the card. A game's page has Shift Details and Add to Calendar. My Schedule says Waiting for Approval once everything there is clocked out, the hours bar shows which week it counts (Dec 6 – 12), and typing /leave opens your own leave.",
  },
  {
    date: "2026-12-07",
    for: "scheduler",
    text: "The Requests menu shows releases, pickups and swaps in the show types and positions you schedule, and you can approve or decline them. Your Trainings at the top of the Dashboard lists the trainings you oversee in the next two weeks (with anything unpublished) and who came to the last few. When you have nothing to publish, the Schedule says so. Tab tips no longer mention things you can't do.",
  },
  {
    date: "2026-12-07",
    for: "admin",
    text: "Pay Period keeps the Employee column in place while the numbers scroll, shows time sheet hours as H:MM with the decimal hours Kronos takes (5:50, 5.83 h), and adds vs. Last Period with Changes From Last Period to look at before downloading. Fix Before Payroll can approve the time sheets that match the schedule within 5 minutes at both ends, with Undo. The Requests button names its biggest kind (7 time sheets). New in Admin settings: Full-Time Staff Access (emails and Staff Notes, and phone numbers on the Game Day Board, both on as before) and Coverage Outlook, a Week Ahead-day email of every empty spot in the next 14 days with how many qualified people are free (off until you turn it on).",
  },
  {
    date: "2026-12-07",
    for: "all",
    text: "Timers on the Dashboard and the Time Clock all read H:MM now, and every Time Clock total adds up the same minutes, so the Overview, Manage Time Sheets and Payroll agree. Game links open a read-only game page for employees (when, where, their shift and the published crew) instead of No Access.",
  },
  {
    date: "2026-12-07",
    for: "admin",
    text: "Publish opens on Everything Unpublished, and the Ready to Publish request is gone: full-time staff publish trainings and Office Hours themselves. The Fix pop-up on Manage Time Sheets opens upward when it would run off the bottom of the screen, and the Requests list loads faster after each approval.",
  },
  {
    date: "2026-12-07",
    for: "employee",
    text: "A shift you have clocked out of now says Clocked out. Waiting for approval, instead of Waiting for Clock-Out.",
  },
  {
    date: "2026-12-07",
    for: "all",
    text: "Accessibility Settings on Profile: each person picks their own Text Size, High Contrast, Dark Mode, Reduced Motion and how ticking timers behave (Live, Calm, Paused or Hidden), and the choices follow them to every device. Disabled buttons are easier to read, icon buttons are at least 24 by 24 pixels, form errors are tied to the box they are about, screen readers no longer read the same words twice, and the phone's bottom tab bar no longer covers what you are tabbing to. Every timer on the Dashboard, the next-game card and the Clock In button now reads the same way (1:02:05), and each can be paused.",
  },
  {
    date: "2026-12-07",
    for: "admin",
    text: "Publish says how many people it will notify, and has Don't Notify to publish quietly (the crew picker too). Its quick picks are One Day, Current Week, Current Month and Everything Unpublished. Approving a released shift or an open shift request is quicker. Weekly hour limits are now enforced in bulk edit, Copy Crew and changing a shift's times, and hours read the same on every page. A role with Approve Leave, Time Clock, Payroll or Reports gets those tabs on the sidebar and the phone's tab bar.",
  },
  {
    date: "2026-12-07",
    for: "employee",
    text: "My Schedule keeps a shift under Waiting for Clock-Out or Approval until you have clocked out and an administrator has approved it; only then does it move to Past Shifts. You can cancel a leave request that is still waiting from the Leave tab.",
  },
  {
    date: "2026-12-04",
    for: "admin",
    text: "The Activity log no longer records dollar amounts or email addresses, and a game's History hides pay entries from schedulers. Admin settings › Activity has a Keep the activity log for setting (keep everything, or 1, 2, 3 or 5 years); older entries are removed each night.",
  },
  {
    date: "2026-12-02",
    for: "admin",
    text: "A PSC's rate shows on their profile for administrators only.",
  },
  {
    date: "2026-12-02",
    for: "admin",
    text: "Full-time staff and administrators no longer have any clock-in: no Clock In on the Dashboard, and Office Hours clock-in is gone for them (students, TES and PSC still clock in). Pay rates can no longer be typed in someone's profile; they come from Payroll › Pay Rates. No Shift in 2+ Weeks lists everyone and says how many shifts each person was unavailable for. Close Pay Period has Undo Last Change. Event Coverage shows Employees, Avg. Hours and Cost for each event in place of Filled and Open.",
  },
  {
    date: "2026-12-02",
    for: "scheduler",
    text: "Full-Time Staff can read and write Employee Notes on Staff. Add Game no longer asks for Opponent, Home or Away, Sport or Venue, and the videoboard Sport box sits under the second show type.",
  },
  {
    date: "2026-12-01",
    for: "admin",
    text: "Staff has an Employee Notes list under Inactive that gathers every private note on an employee in one place to read through and edit. Copy and Paste Schedule and Import Schedule are now for administrators only.",
  },
  {
    date: "2026-12-01",
    for: "scheduler",
    text: "Full-Time Staff get + Add Training and + Add Office Hours - CLOCK IN on the Schedule, with a start and end time. Edit on the Schedule changes Training and Clock-In shifts only, and Copy and Paste Schedule and Import Schedule are gone from Tools. Availability opens to All employees with the heat map of when the most people are free, for scheduling trainings and equipment set-ups. Staff no longer shows who is waiting for approval. They can publish Clock-In shifts as well as trainings, but not games.",
  },
  {
    date: "2026-12-01",
    for: "admin",
    text: "Adding a person is smoother: a green note and a message confirm they were added, with Add and Add Another for a batch. Required fields are marked with a red star. Delete Schedule asks you to confirm with the counts, and has an Undo for 24 hours. Undo is also on the message after Approve All on Time Sheets. The Publish window says it will notify the crew.",
  },
  {
    date: "2026-12-01",
    for: "scheduler",
    text: "The Scheduler permission now reads Full-Time Staff everywhere people see it (the permission itself is unchanged). Select Crew closes as soon as it saves and the lists update, and Use Crew From refreshes right away. Editing a published game tells the crew and checks the schedule again.",
  },
  {
    date: "2026-12-01",
    for: "employee",
    text: "You can cancel a pending or approved leave request from Leave. Availability shows its due date as the end of that day, with a countdown, on your Dashboard and Availability page. A shift you released says Released on its Dashboard card, finished swaps no longer show, and notifications open the thing they are about. Your hours match across pages.",
  },
  {
    date: "2026-12-01",
    for: "all",
    text: "Call Time and Game Time are labeled in each game's header, with a hover explanation. Pay rate labels no longer break across lines, and terms like VB and Adjusted Unit have hover help. Add Game, Availability and Schedule open faster.",
  },
  {
    date: "2026-11-30",
    for: "admin",
    text: "Weekly hour limits are now enforced when a crew is saved: no one is put on a shift that takes them over. Admin settings › Scheduling › Weekly Hour Limits has Dates Without Limits for breaks when school isn't in session. Full-time staff don't clock in, so they never show as missing, late or without a clock-in on the Game Day Board, Fix Before Payroll or any report.",
  },
  {
    date: "2026-11-30",
    for: "scheduler",
    text: "Select Crew saves faster, and clicking a name adds or takes off that person. Someone a shift would put over their weekly limit shows greyed out with the reason.",
  },
  {
    date: "2026-11-30",
    for: "admin",
    text: "Ready to Publish: when a scheduler finishes a stretch of schedule, they ask you to publish it and it shows under Requests. Approve on a Shift Swap is greyed out, with the reason, when the trade can't happen. Publishing lists every game and position so you can uncheck any you want to hold back. Delete Schedule is yours alone.",
  },
  {
    date: "2026-11-30",
    for: "scheduler",
    text: "Add Game is now Add Training for schedulers, and the window offers only trainings. Delete Schedule is gone from your Tools menu. You publish the trainings you oversee, and ask an administrator to publish the rest with one button in Publish.",
  },
  {
    date: "2026-11-30",
    for: "all",
    text: "Games that aren't published yet no longer show on Game Day Weather. Times everywhere (Slack posts, the Live updated time, the seen eye) follow the department's time zone and 12 or 24-hour choice. Saving availability closes its window and confirms with a message, Check Schedule opens faster, and approvals on Leave, Time Sheets and Staff confirm with a message.",
  },
  {
    date: "2026-11-30",
    for: "admin",
    text: "Administrators and schedulers choose how they sign in: Profile › Sign-In › How I Sign In. Pick a password then an emailed code (the default), a password then your authenticator app, or Face ID only.",
  },
  {
    date: "2026-11-30",
    for: "all",
    text: 'Shift Swaps no longer get lost: after a coworker accepts, the swap shows "Waiting for admin approval" until an administrator approves, and if it can no longer go through you\'re told why. Approve, Release, Leave and Save buttons show a spinner, close their window when done, refresh the page and confirm with a short message. Messages and emails now send in the background, so these take about a second instead of 4 to 9.',
  },
  {
    date: "2026-11-30",
    for: "all",
    text: "A Notifications inbox: the bell beside your name shows how many are new and opens every message the app sent you. Pages you can't open now say why on a No Access page instead of bouncing you to the Dashboard.",
  },
  {
    date: "2026-11-30",
    for: "employee",
    text: "Shifts that have ended move from Upcoming to Past. Clocking in with no shift shows a No Shift badge, and the hours on the Time Clock read the same way as the timer (1:16, not 1.27h).",
  },
  {
    date: "2026-11-30",
    for: "employee",
    text: "Saving unavailable times over a shift you're working warns you and tells your scheduler. Repeating availability shows the day it stops and lets you change it, with End of Term buttons. Hiding the tips banner is remembered on every device.",
  },
  {
    date: "2026-11-30",
    for: "admin",
    text: "Pay periods ask \"Are you sure?\" before Close or Reopen and show who did it last. Time Clock's Fix is a real button, and Delete Clock-In sits apart from Save and asks first. The Admin setup checklist counts all its steps, and Publish isn't marked done while shifts are unpublished.",
  },
  {
    date: "2026-11-30",
    for: "scheduler",
    text: "Publish has quick picks: the dates on screen, the whole month, one day, or everything unpublished. Check Schedule and Coverage leave out games that have already happened, and the counts match the games listed. Released shifts are tagged Released on the schedule. On a phone, the position and employee grids show as a day-by-day list.",
  },
  {
    date: "2026-11-30",
    for: "scheduler",
    text: "New Game has Opponent and Home or Away, and fills in the title for you. It says why Create is greyed out, and confirms when a game is saved as a draft. Availability's All employees view outlines game hours, marks anyone scheduled while unavailable, and shows which weeks have games.",
  },
  {
    date: "2026-11-30",
    for: "scheduler",
    text: "Schedulers publish and delete only the trainings they oversee, and see only their own leave requests.",
  },
  {
    date: "2026-11-26",
    for: "scheduler",
    text: "Import Schedule's games file reads Show Level and Show Format columns, so a month of games can come in as Level 2 linear shows or PCR-C digital games. The Excel template for games now has dropdowns for show type, sport, level, format, venue and network, filled with your department's own lists, plus a How To sheet and examples.",
  },
  {
    date: "2026-11-26",
    for: "scheduler",
    text: "PCR-C shows on digital baseball and softball: New Game has a Show choice next to the sport. Pick PCR-C and just a Director, 2 Cameras, EIC and Bug Op are checked. The game page shows the format.",
  },
  {
    date: "2026-11-26",
    for: "employee",
    text: 'A tidier Dashboard: on a phone your next-shift pass is smaller so the time clock fits on the first screen; the Clock In button always says how long until it opens ("Clock In opens in 2 hr 38 min"); Running Late is inside the time clock card; Upcoming Shifts show the venue and show type; and the cards now go shift and clock, swaps, released and open shifts, upcoming shifts, then polls and birthdays. Tips show once, on the first tab you open; the ? beside each title still has them.',
  },
  {
    date: "2026-11-26",
    for: "all",
    text: "Shifts can't be released within 6 hours of call time. Release Shift is replaced by a short note to talk to the scheduler. Swaps aren't affected.",
  },
  {
    date: "2026-11-26",
    for: "admin",
    text: "Show Formats on Staff › Show Types: smaller named crews like PCR-C, each with exactly its positions and how many of each, offered only for the sports you pick. Digital show types start with PCR-C for Baseball and Softball.",
  },
  {
    date: "2026-11-26",
    for: "employee",
    text: "My Availability shows when next month's availability is due and whether yours is in, shows your own shifts on the week in blue so you can spot a conflict, and has Copy This Week to repeat the week's times on every later week of the month. The small month calendar is gone, and Today no longer runs into the + button.",
  },
  {
    date: "2026-11-26",
    for: "scheduler",
    text: "Show Levels for linear games: New Game asks for the level (starting at Level 3). Level 1 takes away Director, Producer, AD, Stage Manager and AP; Level 2 takes away Director and Stage Manager; Level 3 takes away Stage Manager. Those positions start unchecked. Change a game's level on the game: positions the new level takes away come off and the ones it keeps come back. If someone is on a spot that would come off, you're asked to unassign them first. Imported linear games start at Level 3.",
  },
  {
    date: "2026-11-26",
    for: "admin",
    text: "Show Levels on Staff › Show Types: open a show type to choose which positions each level takes away, add or remove levels, pick the level new games start at, or turn levels off. Linear show types start with Level 1 to 3.",
  },
  {
    date: "2026-11-26",
    for: "scheduler",
    text: "Bulk Edit on the Schedule: in the Positions or Employees view, press Edit and every shift box gets a check box, with Select All under each day. Check the shifts you want, then Edit Shifts to change their call time, end time, position, who's working, or whether empty ones are posted as Open Shifts. Anything left blank stays the same. Changed shifts wait for Publish to notify the crew, and anyone taken off a shift they could already see is told right away. Delete removes the checked shifts.",
  },
  {
    date: "2026-11-26",
    for: "admin",
    text: "Admin settings › Scheduling › Shift Releases and Pickups has No Releases Within: how close to call time crew can still release a shift (Off, or 1 to 72 hours; 6 to start).",
  },
  {
    date: "2026-11-26",
    for: "employee",
    text: "My Schedule, Leave and Availability now open at plain addresses (/my, /my/leave, /my/availability), so your private schedule link no longer shows in the address bar or in screenshots. The link still works for opening your schedule without signing in. My Schedule also says it plainly: your calendar link doesn't expire (reset it on Profile if it was shared); only the schedule link lasts a year.",
  },
  {
    date: "2026-11-26",
    for: "scheduler",
    text: "On Availability, an employee's week now shows their shifts in blue and whether they've put in the month's availability, and Copy This Week repeats their times through the end of the month.",
  },
  {
    date: "2026-11-26",
    for: "employee",
    text: "My Leave lists any shifts you still have during a leave you asked for, with Release Shift and Swap right there, and the approval message says how many there are. Request Leave no longer shows your own name as a field.",
  },
  {
    date: "2026-11-26",
    for: "employee",
    text: "Shift Details (where to start, pass and dress code) is now its own button under each upcoming shift on the Dashboard and My Schedule, so it opens in one tap instead of being inside More.",
  },
  {
    date: "2026-11-26",
    for: "all",
    text: "My Profile is split into tabs: About Me (your info and dark mode), Notifications (with your calendar feed), Sign-In and Security (password, 2-step, schedule link and location), and My Record (season stats, shifts, certifications, achievements and downloads). Expected Graduation starts at the current term, and hours and shifts no longer count up when the page opens.",
  },
  {
    date: "2026-11-26",
    for: "admin",
    text: "See What They See on each employee's and scheduler's profile: their Dashboard exactly as it looks to them, under a yellow Read-Only banner with an Exit button. Nothing on it can be clicked, you can't act as them, their shifts aren't marked seen, and each look is saved in Admin settings › Activity.",
  },
  {
    date: "2026-11-26",
    for: "admin",
    text: "No more $0.00 on the Schedule's Positions view when only full-time staff are on a position, show type, day or week, and no $0.00 under a full-timer's shifts on their profile. Positions with student or TES pay still show their budget.",
  },
  {
    date: "2026-11-26",
    for: "admin",
    text: "Edit Details: the Employee Type choices are now one named, required group, so screen readers announce them as Employee Type and the form won't save without one.",
  },
  {
    date: "2026-11-26",
    for: "scheduler",
    text: "Schedulers and administrators who are on upcoming shifts now get a My Schedule tab, right under Dashboard: your own shifts with Release Shift, Swap, Crew List, Shift Details and your calendar link, the same as crew. It shows only while you have a published shift coming up.",
  },
  {
    date: "2026-11-26",
    for: "scheduler",
    text: "Schedulers now have a Game Day Board tab: today's games live, with who's in, due, running late or missing and a Call button for each crew member. Clock In and No-show on the board stay with administrators and roles that have the Time Clock job.",
  },
  {
    date: "2026-11-26",
    for: "scheduler",
    text: '"Filled" instead of "Confirmed" for shifts: games show "4/6 filled", a shift\'s status reads Filled, and Reports and the Coverage spreadsheet say Filled. Nobody has to confirm a shift; being scheduled is enough.',
  },
  {
    date: "2026-11-26",
    for: "scheduler",
    text: 'Empty spots stand out on the Schedule: on the Positions and Employees views each open spot is a dashed amber chip after the crew, and several open spots for the same game and time show as one chip, like "4 open". Tap it to pick crew.',
  },
  {
    date: "2026-11-26",
    for: "scheduler",
    text: "Less empty space: on the Schedule's Positions view the + for adding a shift floats in the corner of each day instead of taking its own line, so rows are shorter and a week fits on fewer screens. The Dashboard's Slack card is gone until Slack is connected (administrators see one line to connect it).",
  },
  {
    date: "2026-11-26",
    for: "scheduler",
    text: "New Game now asks for the Sport, Venue and Network, like Edit Game, and suggests the ones used before as you type. Each sport's venue fills in from its last game. The call, on air and end times start from the last game of that sport (or show type) instead of 5, 6 and 9 PM every time, and the form says which game they came from.",
  },
  {
    date: "2026-11-26",
    for: "scheduler",
    text: "Check Schedule now starts with everything unpublished: from today through the last unpublished game, not just the week on screen. Tap Dates on Screen to check only the week you're looking at, or pick any dates.",
  },
  {
    date: "2026-11-26",
    for: "scheduler",
    text: 'Free at Game Times: on Availability, All Employees now lists each game this week with every position that has empty spots and how many qualified people are free at its call time, like "Camera: 3 free · 1 open". Red means not enough people are free to fill it, amber means exactly enough. It replaces Most Available Times; the hour grid and Who\'s Unavailable stay.',
  },
  {
    date: "2026-11-26",
    for: "admin",
    text: "Requests in one spot: time sheets waiting for approval are counted only in the Requests menu at the top, which already listed them, so the Time Clock tab no longer shows its own number. Anyone who may approve time sheets gets the Requests menu, even if they don't handle shift or leave requests.",
  },
  {
    date: "2026-11-26",
    for: "admin",
    text: "Add Clock Time is quicker: pick the employee, then the shift they forgot to clock in for, and the date, times, show type and position fill in. The two month calendars are now one date box, and the clock-out date matches it unless you check Ends the Next Day. People who worked in the last 3 days are at the top of the list.",
  },
  {
    date: "2026-11-24",
    for: "scheduler",
    text: "Call times from the game time: on New Game, each position's call time now comes from the Call Time Rules once you type the on air time (digital broadcast 3 hours before, linear broadcast 5 hours, Stage Manager, TOC and Logger 2 hours, videoboard by sport, football videoboard 6 hours or 5 for 11:00 and 11:45 AM games). Step 3 lists each position's call. Uncheck Use Call Time Rules to type one call time for everyone, and you can still change anyone's times on the game after. Positions added later and imported games use the rules too, and moving a game's time moves these calls with it.",
  },
  {
    date: "2026-11-24",
    for: "admin",
    text: "Call Time Rules in Admin settings › Scheduling › Call Times: how long before the game time each position is called, by show type, sport, position and game time, with a switch to turn them off and a button to go back to the starting rules.",
  },
  {
    date: "2026-11-23",
    for: "admin",
    text: "Import Work History on Staff: bring in the shifts people worked before CallTime from Humanity's Excel or CSV export, one file for everyone or one employee's file. Anyone in the file who isn't in CallTime is left out. You can change which column is which before importing; shifts already imported or already on the CallTime schedule are left out, and an import can be undone. Imported shifts show under Shifts Before CallTime on each profile and count toward Hours Worked, Shifts Worked, Achievements and the Work History PDF, but never reach the Schedule, Payroll, Kronos or the Time Clock, and no one is notified.",
  },
  {
    date: "2026-11-23",
    for: "employee",
    text: "My profile now shows Shifts Before CallTime: the shifts you worked before CallTime, brought in from Humanity, by school year. They count toward your hours, shifts, achievements and your Work History PDF.",
  },
  {
    date: "2026-11-21",
    for: "scheduler",
    text: "Season Templates: save what every game of a sport's season has in common (show types, sport, game name, crew call before the start, length, venue, network) on Schedule › Import Schedule. Then import the whole season from a file of just dates, opponents and start times, or from the sport's calendar (.ics) on the athletics site. Away games and TBA times are left out.",
  },
  {
    date: "2026-11-21",
    for: "all",
    text: "My Calendar Feed on Profile: subscribe once in Apple, Google or Outlook Calendar and your published shifts stay in sync on their own, including moved and removed shifts. It has its own private link that no longer expires after a year, a Copy Link button, and Reset Calendar Link if it was shared. Calendars already subscribed keep working.",
  },
  {
    date: "2026-11-21",
    for: "admin",
    text: "Staff profiles › Admin actions now show each person's calendar link with Reset Calendar Link. Resetting someone's My schedule link no longer breaks their calendar.",
  },
  {
    date: "2026-11-21",
    for: "all",
    text: "2-Step Sign-In: in Profile › Sign-In, turn it on and signing in with your password or an emailed code also asks for the 6-digit code from an authenticator app on your phone (Google Authenticator, Microsoft Authenticator, 1Password or the iPhone's Passwords app). You get 10 backup codes for a lost phone. Face ID sign-in doesn't need the extra code.",
  },
  {
    date: "2026-11-21",
    for: "admin",
    text: "2-Step Sign-In for administrators and schedulers: with it on, the authenticator app's code replaces the emailed code after your password. If someone loses their phone and their backup codes, turn their 2-step sign-in off from their Staff page › Admin actions.",
  },
  {
    date: "2026-11-21",
    for: "scheduler",
    text: "Staff › Employees has a Notes column: type in the box next to someone and press Save. Their profile has the same Notes box. Only schedulers and administrators see notes; employees never do. Notes typed on Edit Details before now moved here.",
  },
  {
    date: "2026-11-21",
    for: "admin",
    text: "Activity is back as its own tab in Admin settings: who changed what, grouped by day, with a search box and a See All page. Export All Data and Clear Staff are on their own Your Data tab again.",
  },
  {
    date: "2026-11-20",
    for: "employee",
    text: "Your Dashboard now has a Released Shift Board. It lists shifts coworkers released that you can work: you're qualified for the position, free for the whole shift, not already on that game, and under your weekly hours. Tap Pick Up to ask for one.",
  },
  {
    date: "2026-11-21",
    for: "admin",
    text: "Disable Account: each person's profile now has a Disable Account button at the top, shown only to administrators. A disabled person is signed out right away and can't sign in, be scheduled or clock in. Enable Account brings them back.",
  },
  {
    date: "2026-11-18",
    for: "scheduler",
    text: "Staff › Sign-up link for new hires now has a Copy Link button, so you can paste the link straight into a text or email.",
  },
  {
    date: "2026-11-18",
    for: "admin",
    text: "Fix Before Payroll and the Pay Period table only flag a missing ID for students now. TES, PSC and full-time staff don't have one, so they're no longer counted as missing.",
  },
  {
    date: "2026-11-17",
    for: "employee",
    text: "Availability reminders: 3 days and 1 day before a month's availability is due, you get an email and push if you haven't put it in yet. Turn it off in Profile › Notifications.",
  },
  {
    date: "2026-11-17",
    for: "admin",
    text: "Availability Reminders: Admin settings › Scheduling › Availability Due Dates now reminds everyone who hasn't put in a month's availability, 3 days and 1 day before it's due, at 9 AM. Only one-off entries in that month count, not repeating ones like a class schedule. Administrators and full-time staff aren't reminded. A switch there turns it off.",
  },
  { date: "2026-11-17", for: "employee", text: "When an administrator approves or turns down your leave, you now get a notification saying so." },
  {
    date: "2026-11-17",
    for: "employee",
    text: 'Your Dashboard shows your hours this week against your weekly limit, like "8 of 20 hours this week", so you know why a pickup isn\'t offered.',
  },
  {
    date: "2026-11-17",
    for: "employee",
    text: "Game day: from 3 hours before your shift, Running Late on your Dashboard tells the producers how late you'll be, and Call puts you through to your department's game day contact.",
  },
  {
    date: "2026-11-17",
    for: "admin",
    text: "Running Late shows on the Game Day Board with the time the person expects to arrive, and admins are told. Pick who crew call on game day in Admin settings › Scheduling › Game Day Contact.",
  },
  {
    date: "2026-11-17",
    for: "all",
    text: "Availability: Import Classes reads a calendar file from Outlook, Google Calendar or Canvas and adds each weekly class as a repeating time through the end of the semester.",
  },
  {
    date: "2026-11-17",
    for: "all",
    text: "Profile: Download My Work History makes a one-page PDF of your games, hours, positions, certifications and achievements for a résumé, with a link an employer can open to confirm it.",
  },
  {
    date: "2026-11-17",
    for: "all",
    text: "Semester Wrap: near the end of each semester, see your games, hours, top sport and position and your crewmate as cards you can share. It's on your Dashboard and Profile.",
  },
  {
    date: "2026-11-17",
    for: "scheduler",
    text: "On a game's page, Use Crew From… fills the empty spots with the crew from an earlier game of the same sport, as far as each person is free and qualified. Nothing is published.",
  },
  {
    date: "2026-11-17",
    for: "all",
    text: "Search: the search button at the top (or Ctrl+K) finds pages and help, and for schedulers and admins people, games and settings too.",
  },
  {
    date: "2026-11-17",
    for: "all",
    text: "Quiet Hours in Profile › Notifications: no push overnight. Shift reminders still come through, and anything else is emailed instead.",
  },
  {
    date: "2026-11-14",
    for: "employee",
    text: "Your Profile shows your employee type and Banner ID, but only an administrator can change them, since they decide how you're paid.",
  },
  {
    date: "2026-11-14",
    for: "employee",
    text: "Simpler shifts: each shift shows Release Shift and Swap Shift, with Crew List, Matchup Preview and Shift Details under More. On game day, Clock In comes first on your phone and sits beside your pass on a computer.",
  },
  {
    date: "2026-11-14",
    for: "employee",
    text: "My Schedule is just your schedule now, with your past shifts. Leave has its own tab, and Availability uses your phone's time picker and repeats until the end of the semester unless you pick another date.",
  },
  {
    date: "2026-11-14",
    for: "all",
    text: "Tips sit in one line with More Tips and Hide All Tips, and they and Help only mention what you can use. A page you can't open takes you to the Dashboard with a note saying why.",
  },
  {
    date: "2026-11-14",
    for: "admin",
    text: "Requests now holds everything waiting on you, on every page: releases, pickups, leave, swaps, time sheets to approve and new profiles. The number on Time Clock opens the time sheets waiting.",
  },
  {
    date: "2026-11-14",
    for: "scheduler",
    text: "Schedule: phones open on the List view, the whole week fits on a laptop, + Add Game opens Add Game, and Publish only shows (as Publish Trainings) when there's something you can publish. Delete Shift moved under ⋯ in the crew picker.",
  },
  {
    date: "2026-11-14",
    for: "scheduler",
    text: "On a game's page, a note says which positions you schedule. Schedulers see leave dates but not the reasons, which only the person and administrators see.",
  },
  {
    date: "2026-11-14",
    for: "admin",
    text: "Payroll opens on Pay Period, on the period to send. Fix Before Payroll comes before the downloads, which ask first while anything is left to fix. Pay period length moved to Admin settings › Scheduling, and Show Type Rates is now Pay Rates, with a list of every rate and where it's set.",
  },
  {
    date: "2026-11-14",
    for: "admin",
    text: "Admin settings opens on Setup until setup is done, and Activity and Your Data are one Records tab. On the Dashboard, finished polls fold away and Who's Working Today names the game once.",
  },
  {
    date: "2026-11-14",
    for: "all",
    text: "Same style everywhere: tab pages have all-caps titles, games and people keep their names as written, and buttons use Title Case. The demo banner is one line on a phone.",
  },
  {
    date: "2026-11-13",
    for: "admin",
    text: "Payroll › Pay Period: a Fix Before Payroll list at the top shows what could make the period's hours wrong: people still clocked in, time sheets not approved, shifts with no clock-in, weeks over the hour limit, late clock-ins, missing Kronos IDs and lines with no rate. Each one links to where you fix it.",
  },
  {
    date: "2026-11-13",
    for: "all",
    text: "Tardies: clocking in 2 to 10 minutes after call time is a tardy. At 3 in a semester (and again at 6, 9 and so on) you get a warning and a note on your Dashboard, and the admins are told.",
  },
  {
    date: "2026-11-13",
    for: "admin",
    text: "Two new Dashboard panels for admins: Close to Hour Limits (within 3 hours of the weekly limit this week, or over it) and No Shift in 2+ Weeks (leaving out anyone who asked for leave or blocked out a whole day in that time).",
  },
  {
    date: "2026-11-13",
    for: "admin",
    text: "Game Day Board: Time Clock has a new live screen for the control room. Each of today's games lists its crew as in, due or missing, with their phone number one tap away and No-show and Clock In right beside them. Full Screen puts it on a monitor.",
  },
  {
    date: "2026-11-13",
    for: "admin",
    text: "Late arrivals and no-shows: mark someone a No-show or Excused once their shift has started, from the Time Clock or the Game Day Board. A marked shift isn't paid. Reports › Attendance lists each person's late clock-ins and no-shows, and each person's Staff page shows their season.",
  },
  {
    date: "2026-11-13",
    for: "all",
    text: "Help: your account menu has a Help page with answers for the tabs you use, a search box, and what's new this month.",
  },
  {
    date: "2026-11-13",
    for: "scheduler",
    text: "Schedule on a phone: Coverage and Check Schedule moved into Tools, and the Crew and Calendar views are one View menu, so the week starts on the first screen.",
  },
  { date: "2026-11-13", for: "scheduler", text: "Dashboard on a phone: only the first panel starts open. Tap a panel's title to open it." },
  {
    date: "2026-11-13",
    for: "all",
    text: "Easier to tap on a phone: bigger checkboxes, switches and small links. The phone menu says Availability in full.",
  },
  {
    date: "2026-11-13",
    for: "admin",
    text: "Availability: the busiest hours on the team chart are a darker green, so their numbers are easier to read.",
  },
  {
    date: "2026-11-13",
    for: "scheduler",
    text: "The eye that shows someone has seen their shift now appears in the crew picker beside each person working, and it also appears when they open the app and see the shift on their Dashboard, not only when they open their My schedule link.",
  },
  {
    date: "2026-11-05",
    for: "employee",
    text: "Your next shift on the Dashboard now looks like an event pass: your photo, name and season, then bands for the game, your position and where, with Call Time, On air and a countdown at the bottom.",
  },
  {
    date: "2026-11-05",
    for: "all",
    text: "Tab tips: after you press Got It, a small ? beside the page title opens the same tips again, so the page itself comes first.",
  },
  {
    date: "2026-11-05",
    for: "scheduler",
    text: "Schedule: the small month calendar now opens from the month button beside Today, so the week grid starts at the top of the page. Shift cards show the opponent in full, like Lakeview or @ Lakeview, instead of cutting it off.",
  },
  {
    date: "2026-11-05",
    for: "all",
    text: "Status lights everywhere: red is live or on the clock, green is confirmed or ready, amber is waiting on someone. Clock Out is now an outlined button; it still asks before clocking you out.",
  },
  { date: "2026-11-05", for: "all", text: "Times, hours and pay now use the scoreboard font with even-width numbers, so columns line up." },
  {
    date: "2026-11-05",
    for: "scheduler",
    text: "Dashboard: while you're on the clock, the next game and your clock share one dark panel. Shift releases, open shift requests, swaps and leave requests are now one Requests button at the top.",
  },
  {
    date: "2026-11-05",
    for: "employee",
    text: "Your Dashboard now opens with your next shift and the clock, with birthdays and notices after them.",
  },
  {
    date: "2026-11-05",
    for: "all",
    text: "The menu's tab icons are outlined in their color, and only the open tab is filled, so the show type colors on the Schedule stand out. Section headings are no longer all capitals.",
  },
  {
    date: "2026-11-05",
    for: "all",
    text: "A new sign-in page: the department name as a big wordmark, today's date and time, and yard lines behind the form.",
  },
  { date: "2026-11-03", for: "all", text: "Dashboard: Customize now sits right beside the Dashboard title at the top." },
  {
    date: "2026-11-03",
    for: "scheduler",
    text: "Dashboard: Events in the Next 7 Days is laid out like Who's Working Today, with a navy heading for each day and each event's show type color, Call and Air times, and how many are confirmed.",
  },
  {
    date: "2026-11-03",
    for: "all",
    text: "While you're on the clock, the clock card looks like the Countdown to the next game: your position, the time worked so far, and Take a Break and Clock Out side by side.",
  },
  {
    date: "2026-11-03",
    for: "scheduler",
    text: "Schedule: the link under the small calendar now says the month's name, like November at a Glance, and Month left the Calendar buttons.",
  },
  { date: "2026-11-03", for: "admin", text: "Admin settings › Customization › Tab Names is now one dropdown: pick the tab, and its box appears." },
  {
    date: "2026-11-03",
    for: "admin",
    text: "Admin settings › Notifications: Who Can Get Notifications and Message Templates now open from their own buttons, like Email and Push. Who Can Get Notifications shows 10 people at a time with arrows, and still has Email Setup Steps.",
  },
  {
    date: "2026-11-03",
    for: "admin",
    text: "Admin settings › Shift Details: each show type has a dropdown to pick the sport, which opens its boxes. Add Shift Details is still under each show type.",
  },
  {
    date: "2026-11-03",
    for: "admin",
    text: "Activity is grouped by day: each date is a heading you can open or close, with that day's changes under it.",
  },
  {
    date: "2026-11-03",
    for: "admin",
    text: "Availability opens showing every employee. The search box starts empty, so you can type a name and pick someone right away.",
  },
  {
    date: "2026-11-03",
    for: "admin",
    text: "Time Clock › Add Clock Time: people scheduled on the clock-in date are at the top of the employee list, and picking one fills in their show type and position. Every show type can be picked now, so Linear and Football Videoboard hours can be added for anyone.",
  },
  {
    date: "2026-11-03",
    for: "all",
    text: "Your profile now has a Season Stats card: games, shifts and hours worked this season, badges, the position you work most, and the sports you've covered. Admins see the same card on each person's Staff page.",
  },
  {
    date: "2026-11-03",
    for: "all",
    text: "The first time you open a tab, a short tip explains what it's for. Press Got It to hide it. Profile › Appearance › Show Tab Tips Again brings them back.",
  },
  { date: "2026-11-03", for: "admin", text: "Totals on Payroll, Reports and Time Clock now count up when the page opens." },
  {
    date: "2026-11-03",
    for: "admin",
    text: "Behind the scenes: the two largest code files were split by tab, and every change is now checked in a real browser (sign in, every tab, the clock, the publish box, phone size) before it reaches the live site.",
  },
  // November 1, 2026
  {
    date: "2026-11-02",
    for: "all",
    text: "A new game-day look: page titles and Dashboard headings use a bold sports font, everyone's initials have their own color, and the clock turns into a dark scoreboard while you're on the clock. Before clock-in opens, the Clock In button counts down the last hour.",
  },
  {
    date: "2026-11-02",
    for: "all",
    text: "Schedule and Dashboard games show a sport icon (football, basketball, baseball, softball, volleyball, soccer) and a show type color stripe. On shift cards the icon stands in for the sport's name, so the opponent fits.",
  },
  {
    date: "2026-11-02",
    for: "employee",
    text: "Your next shift sits at the top of your Dashboard like a credential: your position, the game, Call Time, On air, where, and a countdown to Call Time.",
  },
  {
    date: "2026-11-02",
    for: "scheduler",
    text: "The Dashboard opens with the next game: the matchup, a countdown to Call Time (then to On air, then Live Now), the crew, how many are confirmed, and your own position if you're on it.",
  },
  {
    date: "2026-11-02",
    for: "admin",
    text: "Publishing now flashes an ON AIR stamp, approving a pickup, swap or leave request shows a quick green check, and achievement badges pop in. None of it shows for anyone with Reduce Motion turned on.",
  },
  {
    date: "2026-11-02",
    for: "admin",
    text: "Admin settings › Scheduling and Notifications now have buttons that group related settings: Clock-In/Clock Out, Shift Release & Pickups, Availability and Permissions in Scheduling, and Email Notifications and Push Notifications in Notifications. Everything else stays on the main page, and the search box takes you straight to the right button.",
  },
  {
    date: "2026-11-01",
    for: "admin",
    text: "Behind the scenes: Schedule, Staff, Payroll, Reports, Time Clock, Leave, polls, certifications and achievements now each belong to a department, and every change checks it is made in the right one. You still have one department, so nothing looks different; this is the groundwork for adding a second.",
  },
  {
    date: "2026-11-01",
    for: "admin",
    text: 'Admin settings has a search box: type a word like "hour limit", "logo" or "vacation" and tap the setting to go straight to it. It also finds settings on the Staff and Payroll tabs.',
  },
  {
    date: "2026-11-01",
    for: "admin",
    text: "New Admin settings › Setup: a checklist for getting a department going (name, time zone, show types, positions and rates, staff, first game, publishing, email, and the reminder timer). Each step ticks itself off from what's really saved, and a line at the top of Admin settings shows what's left.",
  },
  {
    date: "2026-11-01",
    for: "admin",
    text: "Behind the scenes: the database now has departments, with everything in yours, as the first step toward more than one department on a site. Nothing looks different yet. A brand-new school's database now also sets itself up in one go.",
  },
  {
    date: "2026-11-01",
    for: "admin",
    text: 'Staff › Employee Types: each type can now have its own Paid, Weekly Hour Limit and Kronos ID (Banner or Employee ID). Leave one on "Same as" to follow the type it works like.',
  },
  {
    date: "2026-11-01",
    for: "admin",
    text: "Graduation terms are now a rolling list from last year to six years out, with Summer added. Set the month each term ends in Admin settings › Scheduling › Graduation Terms; profiles, staff imports and Shifts by Graduation use them.",
  },
  {
    date: "2026-11-01",
    for: "admin",
    text: "Admin settings › Scheduling › Forgotten Clock-Outs: choose how long after a shift ends Time Clock flags someone still clocked in, and how long an Office Hours or training clock-in can run.",
  },
  {
    date: "2026-11-01",
    for: "admin",
    text: 'Show types now have a Make It a Training button (Staff › Show Types) and positions an Only Some Games checkbox, instead of going by the words "train" and "observe" in the name. Existing ones were set from their names.',
  },
  {
    date: "2026-11-01",
    for: "admin",
    text: "New Admin settings › Scheduling › Shift Releases and Pickups and Shift Swaps: turn each on or off, choose whether pickups and swaps wait for an administrator or go through automatically, and how far ahead swaps can reach.",
  },
  {
    date: "2026-11-01",
    for: "admin",
    text: "Admin settings › Scheduling › Leave Tab: leave requests can be approved automatically, and you set the longest one request can be.",
  },
  {
    date: "2026-11-01",
    for: "admin",
    text: "New Admin settings › Scheduling › Crew Picker: how far past call time it looks for people who can come late, and when it warns that someone is near their weekly hour limit.",
  },
  {
    date: "2026-11-01",
    for: "admin",
    text: "New Shift Details for This Game on each game's page: change where to start, the pass or the dress code for just that game. A blank box keeps the template's, and Use the Templates goes back.",
  },
  {
    date: "2026-11-01",
    for: "admin",
    text: "Admin settings › Scheduling › Certification Warnings: choose how many days before a certification expires the warnings start.",
  },
  {
    date: "2026-11-01",
    for: "admin",
    text: "Admin settings › Notifications › Birthdays: turn birthdays off for everyone (greetings, the Birthdays panel and Wish Happy Birthday), and pick the hour greetings go out.",
  },
  {
    date: "2026-11-01",
    for: "admin",
    text: "Admin settings › Customization › Dashboard: hide any panel from everyone's Dashboard. On your Dashboard, Customize Dashboard has Make This Everyone's Starting Layout, which is what people see until they customize their own.",
  },
  { date: "2026-11-01", for: "all", text: "Customize Dashboard has a Use the Starting Layout button to go back to the department's layout." },
  { date: "2026-11-01", for: "admin", text: "New Admin settings › Customization › Tab Names: rename any tab, like Schedule to Crew Calendar." },
  {
    date: "2026-11-01",
    for: "admin",
    text: "New Admin settings › Sign-In: how long people stay signed in (with a separate time for administrators), how many wrong passwords before password sign-in waits and for how long, how long emailed codes work, and the shortest password.",
  },
  { date: "2026-11-01", for: "employee", text: "Shift Details can now be changed for one game, so the box always matches that game." },
  // October 30, 2026
  {
    date: "2026-10-30",
    for: "employee",
    text: "New Shift Details button beside Matchup Preview on your upcoming shifts: it shows where to start, whether the event needs a pass, and the dress code.",
  },
  {
    date: "2026-10-30",
    for: "admin",
    text: "New Admin settings › Shift Details: set where to start, whether a pass is required (with pass details), and the dress code for each show type, and for each sport within a show type. Employees see them in the Shift Details box on their upcoming shifts (pass details only when a pass is required). A sport's template wins for that sport's games, and anything it leaves blank comes from the show type's.",
  },
  {
    date: "2026-10-30",
    for: "admin",
    text: "Shift Details has a Copy To button under each show type: it copies that show type's templates to another one, like Digital broadcast to Linear broadcast. A template the other show type already has for the same sport is replaced.",
  },
  {
    date: "2026-10-30",
    for: "admin",
    text: "Shift Details: Gymnastics (and Equestrian, Track & Field, Swimming & Diving, Golf, Tennis and Cross Country) are now Sport choices, and pass details only show employees when a pass is required.",
  },
  {
    date: "2026-10-30",
    for: "admin",
    text: "Reports › Shifts by Graduation has a Show Type pick, so you can run the report for one show type at a time (or All Show Types).",
  },
  // October 29, 2026
  {
    date: "2026-10-29",
    for: "scheduler",
    text: "Fixed: imported videoboard games got every Videoboard position. Import Schedule now uses the Sport column's positions for a show type with sports, and a row with no sport (or one the show type doesn't have) is listed to fix instead of imported with every position. One-row-per-shift files can have a Sport column too.",
  },
  {
    date: "2026-10-29",
    for: "admin",
    text: "Student Leadership Team now pays like Office Hours: one hourly rate on every show type, $9 an hour for students (no TES rate). Change it in Payroll › Time Card.",
  },
  {
    date: "2026-10-29",
    for: "scheduler",
    text: "Import Schedule now reads a Second Show Type column: each game gets a second crew, like New Game's second show type. A show type with sports (like Videoboard) uses the Sport column's positions. In a one-row-per-shift file, the same game on the same day with two show types becomes one game with two crews.",
  },
  {
    date: "2026-10-29",
    for: "admin",
    text: "Show types can have sports, each with its own positions and how many: open a show type on Staff › Show Types and use + Add Sport (it starts with the show type's positions). Built for videoboard, where the crew depends on the sport.",
  },
  {
    date: "2026-10-29",
    for: "scheduler",
    text: "New Game asks which sport when the show type has sports (like Videoboard), then starts with that sport's positions. The sport is saved on the game.",
  },
  {
    date: "2026-10-29",
    for: "admin",
    text: "New Admin settings › Your Data › Clear Staff: deletes everyone but you (type DELETE to confirm), for taking test employees off before real staff sign up. Their past work stays in Reports and Payroll.",
  },
  {
    date: "2026-10-29",
    for: "admin",
    text: "New Pay for This Game on each game's page: set a different rate for any position on just that game, like extra pay over a holiday or school break. \"Add $ to every usual rate\" fills them in quickly. Payroll, time sheets, the schedule budget and Reports use it; full-time staff still aren't paid, and employees never see pay.",
  },
  {
    date: "2026-10-29",
    for: "admin",
    text: "Staff › Inactive has a Delete All button (administrators only) that deletes everyone listed there at once. Like deleting one person, their upcoming shifts become open spots and their past work stays in Reports and Payroll.",
  },
  {
    date: "2026-10-29",
    for: "admin",
    text: "New Admin settings › Achievements: an achievement tracker showing every employee and the achievements they've earned, with dates. Pick one achievement to see who has it, or sort by most earned.",
  },
  // October 27, 2026
  {
    date: "2026-10-27",
    for: "admin",
    text: "The CallTime website is ready for Google and AI search: a clearer page title and headings, a description search engines read, a sitemap, a robots file and an llms.txt summary, and it opens much faster (screenshots load as separate files; Lighthouse now scores 100 on speed, accessibility, best practices and SEO). It stays hidden from search until SEARCH_INDEXING is turned on (after the new domain and Auburn's IP answer); the signed-in app is never listed.",
  },
  { date: "2026-10-27", for: "admin", text: "Fixed: the CallTime website's browser-tab icon now shows." },
  {
    date: "2026-10-27",
    for: "all",
    text: "Design polish: matching corners on cards, pop-ups and buttons, three button sizes used everywhere, softer shadows under pop-ups and menus, and line icons for close and done marks instead of typed symbols.",
  },
  {
    date: "2026-10-27",
    for: "all",
    text: "Pages load with a gray outline in the shape of the page (Dashboard, Schedule, Staff, Payroll, Reports, Time Clock), so nothing jumps when it arrives. Empty lists show a small icon, and a button for the next step where there is one.",
  },
  {
    date: "2026-10-27",
    for: "admin",
    text: "The CallTime website now uses the app's burnt orange as its one accent color, has the CallTime icon in the browser tab, and matches the app's corner sizes. Its small orange labels now meet the color contrast rule.",
  },
  {
    date: "2026-10-26",
    for: "all",
    text: "On a coworker's birthday, the Dashboard banner has a Wish Happy Birthday button. They get a notification saying you wished them, and on your birthday you'll see how many coworkers wished you.",
  },
  {
    date: "2026-10-26",
    for: "all",
    text: 'A happy birthday push notification on your birthday. Turn it off in Profile › Notifications ("It\'s my birthday").',
  },
  {
    date: "2026-10-26",
    for: "admin",
    text: "Achievements can unlock for birthday wishes sent. Birthday Buddy (5), Party Starter (10) and Birthday Champion (20) are added and on. The birthday greeting's wording is in Admin settings › Notifications › Message Templates.",
  },
  {
    date: "2026-10-26",
    for: "admin",
    text: "Achievements can now count several show types at once: check the ones that count, so trainings and Office Hours shifts can be left out.",
  },
  {
    date: "2026-10-25",
    for: "all",
    text: "New Matchup Preview button on your upcoming games: both teams' record, conference record, ranking, RPI or NET, streak, last result and stat leaders, from ESPN and NCAA.com.",
  },
  {
    date: "2026-10-25",
    for: "admin",
    text: "Admin settings › Integration › Matchup Preview: turn the button on or off and set your school. It shows on games whose Sport, title or show type names the sport.",
  },
  {
    date: "2026-10-25",
    for: "admin",
    text: "Reports › Scheduled vs. Actual now shows pay too: scheduled pay, actual pay and the difference for each person, and the pay difference on each shift that ran off schedule.",
  },
  {
    date: "2026-10-25",
    for: "admin",
    text: "New Staff › Achievements: make your own badges and give them by hand, or have them unlock on their own for shifts worked, availability in on time, or a first shift at a new position. Three starter ones are there, turned off until you turn them on.",
  },
  {
    date: "2026-10-25",
    for: "all",
    text: "Achievements: you'll get a notification when you unlock one, and see yours in your profile under My Achievements.",
  },
  // October 25, 2026
  {
    date: "2026-10-25",
    for: "all",
    text: "Tapping a save button twice no longer saves twice: the button dims and a thin bar runs across the top until it's done.",
  },
  {
    date: "2026-10-25",
    for: "all",
    text: 'Pages show a loading screen right away on slow connections, and broken or old links show a "Page not found" page with a way back.',
  },
  { date: "2026-10-25", for: "all", text: "If CallTime can't load at all, the error page has a link to the call sheet saved on your phone." },
  {
    date: "2026-10-25",
    for: "admin",
    text: "Admin settings › Activity shows how many errors happened this week, with an Errors page listing them. Jake gets an email when errors happen (at most one every 30 minutes).",
  },
  {
    date: "2026-10-25",
    for: "admin",
    text: "Approving the same pickup or swap twice at once (a double tap, or two admins) can no longer put someone on two spots or undo the swap.",
  },
  {
    date: "2026-10-25",
    for: "all",
    text: "Behind the scenes: limits on how often one internet address can try passwords, ask for sign-in codes or sign up, and on how much feedback one person can send an hour.",
  },

  // October 22, 2026
  { date: "2026-10-22", for: "all", text: "Security update for the software CallTime is built on, and for its email sender." },
  {
    date: "2026-10-22",
    for: "all",
    text: "On phones, the bottom tab bar shows up to five tabs and puts the rest under More, and the Time Clock page no longer slides sideways.",
  },
  { date: "2026-10-22", for: "all", text: "iPhones no longer zoom in when you tap a text box." },
  { date: "2026-10-22", for: "all", text: "Staff profile pictures only show to people who are signed in or using their My Schedule link." },
  {
    date: "2026-10-22",
    for: "all",
    text: "Shift reminders can't go out twice, and one failed email no longer stops the other reminders and emails.",
  },
  {
    date: "2026-10-22",
    for: "admin",
    text: "The new-hire sign-up link now has a code in it. Old links without it stop working, so copy the new one from Staff › Sign-up link for new hires. Admins can get a new link there anytime, and sign-ups are capped at 25 a day.",
  },
  {
    date: "2026-10-22",
    for: "admin",
    text: "If someone types 20 wrong sign-in codes for an account in a day, emailed codes stop for that account until tomorrow and the admins get an email. Passwords and Face ID still work.",
  },
  { date: "2026-10-22", for: "scheduler", text: "Buttons on the Schedule are bigger and easier to tap on phones." },
  {
    date: "2026-10-22",
    for: "all",
    text: "Behind the scenes: database updates run once while a new version is built, other websites can't show CallTime in a frame, and the Request a Demo form's spam limit holds up.",
  },

  // October 21, 2026
  {
    date: "2026-10-21",
    for: "all",
    text: 'A weekly "What Changed This Week" email now goes to Jake every Wednesday at 8 AM, and Leave Feedback / Request a Feature messages are saved so they can be listed in it.',
  },
  {
    date: "2026-10-21",
    for: "admin",
    text: "Payroll › Pay Period shows each person's Kronos ID (Banner ID for students, Employee ID for everyone else) and their units by pay code, in the table and in the CSV/Excel downloads.",
  },
  {
    date: "2026-10-21",
    for: "all",
    text: "Polls can go to everyone or only to the people in chosen positions, and only the people asked see the poll.",
  },
  { date: "2026-10-21", for: "scheduler", text: "Schedulers can start polls too, and they get the results email for polls they started." },
  {
    date: "2026-10-21",
    for: "admin",
    text: "The Kronos unit amount moved to Admin settings › Scheduling, and the separate Kronos tab under Payroll was removed (units are on Pay Period).",
  },
  {
    date: "2026-10-21",
    for: "admin",
    text: "The Week Ahead send time now stays put after you save it, the email sender can have several reply-to addresses, and the notifications list shows 20 at a time.",
  },
  {
    date: "2026-10-21",
    for: "admin",
    text: "New Admin settings: pay period length, how many minutes late counts as late, how early people can clock in, shift reminder times, default crew size per position, the day the week starts, show type colors, The Week Ahead day and time, the email sender name, a copy of feedback emails, and on/off switches for Leave and Availability.",
  },
  {
    date: "2026-10-21",
    for: "admin",
    text: "Admin customization: set the department name, the weather city, your own employee types, show type pay rates, and custom roles with chosen powers.",
  },
  {
    date: "2026-10-21",
    for: "admin",
    text: "Game day readiness: a call sheet that works offline, a status page, Export All Data, and a cap of 10 administrators.",
  },
  {
    date: "2026-10-21",
    for: "admin",
    text: "Scheduler Alerts: pick schedulers who also get the release and pickup emails. Auto Clock-Out now has its own on/off switch.",
  },
  { date: "2026-10-21", for: "all", text: "Password boxes have an eye button to show what you typed." },
  {
    date: "2026-10-21",
    for: "admin",
    text: "Certifications: track licenses and trainings under Staff › Certifications, require them for positions, and get alerts before they expire.",
  },
  {
    date: "2026-10-21",
    for: "admin",
    text: "The Week Ahead: a Monday morning email with who's close to their hour limit, open released shifts, who's on leave, trainings and the schedule. Each admin picks Off, Weekly, Every 2 Weeks or Monthly.",
  },
  {
    date: "2026-10-21",
    for: "scheduler",
    text: "Schedulers can publish trainings and Office Hours, and admins choose what else they're allowed to publish (Admin settings › Scheduling).",
  },
  {
    date: "2026-10-21",
    for: "all",
    text: "Sign in with a password or Face ID after the first email code, turn on dark mode in Profile › Appearance, and pick lock screen reminders for each shift.",
  },
  {
    date: "2026-10-21",
    for: "admin",
    text: "Admins get email and push alerts for shift releases, pickup requests and leave requests, and choose which ones they want.",
  },
  { date: "2026-10-21", for: "all", text: "Dashboard polls: vote on the Dashboard and change your vote until the poll closes." },
  { date: "2026-10-21", for: "admin", text: "Admins can start polls, see the counts, and get the results by email once when a poll closes." },

  // October 20, 2026
  {
    date: "2026-10-20",
    for: "admin",
    text: "Notifications moved to Admin settings, with editable message templates, a first sign-in setup guide, and Send Me a Test.",
  },
  { date: "2026-10-20", for: "all", text: "Push notifications recover on their own and explain what's wrong when they can't be turned on." },
  {
    date: "2026-10-20",
    for: "admin",
    text: "Check Schedule looks for problems before you publish, and Reports has a new Scheduled vs. Actual report.",
  },
  { date: "2026-10-20", for: "employee", text: "Shift swaps: ask a coworker to trade a shift. They accept, then an admin approves it." },
  { date: "2026-10-20", for: "all", text: "Behind the scenes: every table in the database is locked down with row-level security." },

  // October 19, 2026
  { date: "2026-10-19", for: "admin", text: "Availability can show several employees at once, and the header's request buttons stand out more." },
  {
    date: "2026-10-19",
    for: "admin",
    text: "Pay Period has an Adjusted Unit column, WEP-AV and other show types can have their own units, Change Show Type is on each game, and long tables can be sorted and searched by name.",
  },
  { date: "2026-10-19", for: "employee", text: "The Time Card shows the WEP-AV pay rate." },
  {
    date: "2026-10-19",
    for: "all",
    text: "New Privacy, Terms, Cookies and Accessibility pages, a cookie notice on the website, and better color contrast for easier reading.",
  },

  // October 16, 2026
  { date: "2026-10-16", for: "admin", text: "Shift History: see every change made to a shift from the ⋯ menu on the crew picker." },
  { date: "2026-10-16", for: "employee", text: "A Crew List button on your upcoming shifts shows who you're working with." },
  { date: "2026-10-16", for: "admin", text: "The Staff list shows 20 people a page." },

  // October 15, 2026
  {
    date: "2026-10-15",
    for: "admin",
    text: "Schedule › Tools: Import Schedule from Excel or CSV (full crews on new games, trainings without a game), and Delete Schedule can clear a whole month.",
  },
  { date: "2026-10-15", for: "all", text: "The left tabs stay on screen while the page scrolls, and text stays readable over the background image." },
  {
    date: "2026-10-15",
    for: "admin",
    text: "Auto Clock-Out: clock people out when they're too far from the office and venues (with address suggestions), or one hour after their shift ends as a backup.",
  },
  { date: "2026-10-15", for: "employee", text: "Clocking out asks for a note, filled in with the event and position." },
  {
    date: "2026-10-15",
    for: "admin",
    text: "On/off switches for employee clock-in, Slack, availability due dates and weekly hour limits, plus a custom background image.",
  },
  { date: "2026-10-15", for: "employee", text: "Release Shift lets you pick who to send it to, and hours left are no longer shown to employees." },
  { date: "2026-10-15", for: "admin", text: "Admins approving a release see the person's hours left, and Reports uses a dropdown on phones." },
  { date: "2026-10-15", for: "all", text: "The app is now called CallTime, with a CallTime website and a Request a Demo form." },
  {
    date: "2026-10-15",
    for: "admin",
    text: "Breaks (Take a Break), the PSC employee type and pay rate, a Pay Period tab, Late Clock-Ins, a weather on/off switch, monthly availability due dates, and removed people stay in reports.",
  },
  { date: "2026-10-15", for: "all", text: "Pages no longer hang when one database read gets stuck." },
];
