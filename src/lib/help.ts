/**
 * The Help page's answers (Jake, 2026-11-13), in plain words, grouped by tab. `for` is the least permission that
 * sees a topic: "employee" is everyone. Keep these in step with the screens: when a change goes in
 * src/lib/changelog.ts and alters how something here works, update the answer too.
 */
export type HelpAudience = "employee" | "scheduler" | "admin";
export type HelpTopic = { id: string; title: string; for: HelpAudience; items: { q: string; a: string }[] };

export const HELP: HelpTopic[] = [
  {
    id: "getting-started",
    title: "Getting Started",
    for: "employee",
    items: [
      {
        q: "How do I sign in?",
        a: "Enter your email on the sign-in page. CallTime emails you a code, or you can sign in with your password if you set one. On a phone you can turn on Face ID or fingerprint sign-in under Profile.",
      },
      {
        q: "How do I put CallTime on my phone's home screen?",
        a: "Open CallTime in Safari (iPhone) or Chrome (Android), tap Share or the ⋮ menu, then Add to Home Screen. It then opens like an app. iPhones need iOS 16.4 or later for push notifications.",
      },
      {
        q: "How do I get notified about new shifts?",
        a: "Every published shift is emailed to you. For push notifications, open Profile › Notifications on your phone and turn them on. You choose which messages come by email and which by push.",
      },
      {
        q: "What do the colored lights mean?",
        a: "Red means live or on the clock, green means filled or ready, and amber means waiting on someone.",
      },
    ],
  },
  {
    id: "shifts",
    title: "Your Shifts",
    for: "employee",
    items: [
      {
        q: "Where do I see my schedule?",
        a: "Your next shift is the pass at the top of the Dashboard. My Schedule lists every published shift and your past ones. The calendar link at the bottom of My Schedule adds your shifts to your phone's calendar.",
      },
      {
        q: "I can't work a shift. What do I do?",
        a: "Under the shift, tap Release Shift and give a reason. It stays yours until a coworker picks it up and an administrator approves, so keep it until you hear back. Close to call time (6 hours, unless your department changed it) shifts can't be released; talk to your supervisor instead. Crew List, Matchup Preview and Shift Details are under More.",
      },
      {
        q: "How do I swap a shift with someone?",
        a: "Under the shift, tap Swap Shift and pick the coworker and the shift of theirs you'd take. They accept, then an administrator approves it.",
      },
      {
        q: "I'm running late. What do I do?",
        a: "From 3 hours before your shift, tap Running Late on your Dashboard and pick how late you'll be. The producers see it on the Game Day Board. If your department set a game day contact, Call puts you straight through.",
      },
      {
        q: "How many hours am I scheduled this week?",
        a: "Your Dashboard shows your hours this week and your weekly limit. Open shifts that would put you over it aren't offered to you.",
      },
      {
        q: "How do I get a record of my work for a résumé?",
        a: "On Profile, tap Download My Work History. It's a one-page PDF with a link an employer can open to confirm it. Semester Wrap (Profile, and your Dashboard near the end of a semester) shows your semester as cards you can share.",
      },
      {
        q: "Can I pick up extra shifts?",
        a: "Open shifts you're qualified and free for show on the Dashboard. Ask for one and an administrator approves it.",
      },
    ],
  },
  {
    id: "clock",
    title: "Clocking In and Out",
    for: "employee",
    items: [
      {
        q: "When can I clock in?",
        a: "Clock In opens a few minutes before your shift (your department sets how many). The button counts down until then.",
      },
      {
        q: "How do breaks work?",
        a: "Tap Take a Break to pause your time, and Clock Back In when you're back. Break time comes out of your hours.",
      },
      {
        q: "I forgot to clock in or out.",
        a: "Tell an administrator. They can add or fix your time under Time Clock › Add Clock Time. Clock-ins more than a few minutes after the shift starts are counted as late.",
      },
      {
        q: "Can I stop notifications at night?",
        a: "Turn on Quiet Hours under Profile › Notifications. Push waits overnight except shift reminders, and anything else is emailed to you instead.",
      },
      {
        q: "What if I have no signal at the venue?",
        a: "CallTime saves your call sheet for the next two weeks on your phone, so you can still see your shifts, call times and crew offline.",
      },
    ],
  },
  {
    id: "availability",
    title: "Availability and Leave",
    for: "employee",
    items: [
      {
        q: "How do I mark when I can't work?",
        a: "Open Availability, pick a day and add the times you can't work. For classes, tap Import Classes and pick the calendar file from Outlook, Google Calendar or Canvas, or pick the weekdays under Repeat on. It repeats until the end of the semester unless you change the Repeat until date. To use the same times every week of a month, fill in one week and tap Copy This Week. The top of the page says when the month is due and whether yours is in.",
      },
      {
        q: "How do I ask for a day off?",
        a: "Open the Leave tab and tap Request Leave. You'll be notified when it's approved. Approved days off keep you off new shifts, but don't take you off shifts you already have.",
      },
    ],
  },
  {
    id: "schedule",
    title: "Building the Schedule",
    for: "scheduler",
    items: [
      {
        q: "How do I add a game?",
        a: "On Schedule, tap + Add Game or a day's +. Pick the show type and it fills in the positions that show type needs. Tools › Import Schedule adds a whole season from a spreadsheet, or with a Season Template from just dates, opponents and start times (or the sport’s .ics calendar).",
      },
      {
        q: "How do I pick a crew?",
        a: "Tap a shift to open the crew picker. It only lists people who are approved for that show type and position and free at call time, with their hours so far.",
      },
      {
        q: "Can I reuse the crew from another game?",
        a: "On the game's page, tap Use Crew From… and pick an earlier game of the same sport. Its crew fills the empty spots, as far as each person is free and qualified. Check it, then publish.",
      },
      {
        q: "What's the difference between Update and Publish?",
        a: "Update saves the crew. Publish also tells them, by email and push. Crew only see published shifts. Full-Time Staff publish what Admin settings › Scheduling allows (to start, trainings and Office Hours); an administrator publishes the rest.",
      },
      {
        q: "How do I check the week before publishing?",
        a: "Check Schedule (under Tools on a phone) finds open spots and people booked twice before you publish. It starts with everything unpublished, from today through the last unpublished game; tap Dates on Screen to check just the week you're looking at.",
      },
      {
        q: "Can I copy last week?",
        a: "Yes: Tools › Copy and Paste Schedule copies games and crews from one range of dates to another.",
      },
    ],
  },
  {
    id: "game-day",
    title: "Game Day",
    for: "admin",
    items: [
      {
        q: "How do I see who's here?",
        a: "Time Clock › Game Day Board shows today's games live: who's in, who's due, and who's missing, with each person's phone number a tap away. Full Screen puts it on a control room monitor.",
      },
      {
        q: "Someone didn't show up. What do I do?",
        a: "On the Game Day Board or the Time Clock, tap No-show next to their name once their shift has started. Use Excused if they had a good reason. Either way the shift isn't paid, and Undo takes the mark back.",
      },
      {
        q: "Where's the record of late arrivals and no-shows?",
        a: "Reports › Attendance lists each person's late clock-ins, no-shows and excused absences for the dates you pick. Each person's Staff page shows their season.",
      },
    ],
  },
  {
    id: "time-pay",
    title: "Time Sheets and Payroll",
    for: "admin",
    items: [
      {
        q: "How do I approve hours?",
        a: "Requests › Time Sheets to Approve, or the number on the Time Clock tab, opens Manage Time Sheets with the ones waiting. Approve them before you run payroll; editing a time asks for approval again.",
      },
      {
        q: "How is pay worked out?",
        a: "Each show type has a rate type: hourly, or a flat rate per game. CallTime picks the right rate for every shift. Payroll › Pay Rates sets what each show type pays, and lists every other rate with a link to where it's changed.",
      },
      {
        q: "How do I get hours into Kronos?",
        a: "Payroll opens on Pay Period. Clear the Fix Before Payroll list first, then download it as Excel or CSV: it has each person's units by pay code with their Kronos ID.",
      },
    ],
  },
  {
    id: "staff",
    title: "Staff",
    for: "admin",
    items: [
      {
        q: "How do I add new people?",
        a: "Staff › Add, or send new hires the sign-up link from Staff › Sign-up link. You approve each new profile and pick their show types and positions.",
      },
      {
        q: "How do I bring in our whole roster?",
        a: "Staff › Import reads a spreadsheet. After that you can bulk edit positions and employee types.",
      },
    ],
  },
  {
    id: "admin",
    title: "Admin Settings",
    for: "admin",
    items: [
      {
        q: "Where do I find a setting?",
        a: "Type in the search box at the top of Admin settings to jump to any setting. The Setup checklist shows what's left to get your department going.",
      },
      {
        q: "How do I back up our data?",
        a: "Admin settings › Your Data › Export All Data downloads everything as one spreadsheet.",
      },
    ],
  },
];

const RANK: Record<HelpAudience, number> = { employee: 0, scheduler: 1, admin: 2 };

/** The topics someone with this permission sees. */
export const helpFor = (role: HelpAudience) => HELP.filter((t) => RANK[t.for] <= RANK[role]);
