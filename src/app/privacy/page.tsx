import { LegalPage } from "@/components/legal";
import { supportContact } from "@/lib/contact";
import { OPERATOR } from "@/lib/legal";

export const metadata = { title: "Privacy Policy" };

// Written 2026-10-19 from what the code actually collects and where it goes. When a feature starts
// collecting something new or sending it somewhere new, update this page and POLICIES_UPDATED.
export default async function PrivacyPage() {
  const contact = await supportContact();
  return (
    <LegalPage title="Privacy Policy" contact={contact}>
      <p>
        CallTime is crew scheduling software for sports production departments. It is made and run by {OPERATOR.name} (&ldquo;we&rdquo;). This policy
        explains what CallTime collects, why, who it is shared with, and the choices you have. It covers the CallTime app, its sign-in and sign-up
        pages, and the CallTime website with its Request a Demo form.
      </p>

      <h2>Who is responsible for your information</h2>
      <p>
        Each department that uses CallTime (for example, a university&rsquo;s sports production office) decides who gets an account and what is
        entered about its staff. We run CallTime for that department and use staff information only to provide CallTime to it. If you work for a
        department, questions about how it uses your information can also go to your department&rsquo;s administrators.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>Your profile:</strong> name, email, phone number, employee type, and a profile picture so crews can recognize each other. Students
          also give a Banner ID (for payroll) and an expected graduation term. A birthday is optional, and only its month and day are asked for and
          kept, never the year. Only administrators and people your department gives the Payroll role see your Banner ID and everyone&rsquo;s pay. If
          your department turns on What I&rsquo;ve Earned, you (and only you) can see your own approved pay there.
        </li>
        <li>
          <strong>Work information your department adds:</strong> the positions and show types you&rsquo;re approved for, pay rates, weekly hour
          limits, notes administrators and schedulers keep about your work (only they see these), your role, and when you joined.
        </li>
        <li>
          <strong>Position checklists:</strong> if your department uses them, what you tick off (and any notes you type) on a shift&rsquo;s checklist.
          Only you can see it, and it&rsquo;s deleted 90 days after the game.
        </li>
        <li>
          <strong>Production books:</strong> if your department uses them, an administrator or scheduler uploads a game&rsquo;s production book. Only
          the camera list, replay operators (names as typed in the book), the Away Team and the TD and Engineering sheets are kept, to show crew their
          part of the game. The file itself isn&rsquo;t kept.
        </li>
        <li>
          <strong>Class schedules you import:</strong> if you use Import Classes on Availability, only the days and times of your weekly classes are
          saved, each marked just &ldquo;Class&rdquo;. Course names and anything else in the calendar file are not kept.
        </li>
        <li>
          <strong>Certifications, if your department tracks them:</strong> which certifications or licenses you hold (like a drone license), when you
          earned them and when they expire, a note, and any photo or PDF of the card your administrators add. Administrators, schedulers and you can
          see them.
        </li>
        <li>
          <strong>Scheduling and time:</strong> your shifts, whether you&rsquo;ve seen them, availability, leave requests and their reasons, shift
          releases and pickups, and clock-in, break and clock-out times with any notes. CallTime keeps a history of changes to shifts and an activity
          log of who changed what, so mistakes can be traced and fixed. An administrator can also import the shifts you worked before CallTime (dates,
          times, hours, positions and shift names) from the scheduling app your department used before, so your work history is complete.
        </li>
        <li>
          <strong>Location, only if your department turns on Auto Clock-Out and you agree:</strong> the first time you&rsquo;re on the clock, CallTime
          explains what it sends and asks you; nothing is sent unless you choose Allow (and your phone also asks its own permission). Then, while
          you&rsquo;re clocked in and CallTime is open on your phone, your phone sends its location about once a minute, and CallTime works out how
          far you are from your department&rsquo;s work places to clock you out if you leave. The location itself is not saved; if you are clocked
          out, your time sheet notes how far away you were. CallTime records when you agreed. You can turn it off any time on your Profile.
        </li>
        <li>
          <strong>Notification settings:</strong> which emails and push notifications you want, and, if you turn on push notifications, the address
          your browser gives us to deliver them.
        </li>
        <li>
          <strong>Accessibility settings:</strong> the text size, high contrast, dark mode, reduced motion and timer choices you make in Profile ›
          Accessibility Settings, saved with your profile so they follow you to other devices.
        </li>
        <li>
          <strong>Sign-in:</strong> a one-time 6-digit code we email you the first time (or when you forget your password); your password, which we
          keep only in scrambled form (a salted scrypt hash) that can&rsquo;t be turned back into the password; and, if you turn on Face ID or
          fingerprint sign-in, a passkey&rsquo;s public key and the kind of device it&rsquo;s on. Your face and fingerprint never leave your device;
          CallTime never sees them. If you turn on 2-step sign-in, we keep the setup key your authenticator app shares with CallTime (encrypted) and
          your backup codes in scrambled form only. A cookie keeps you signed in (see <a href="/cookies">Cookies</a>).
        </li>
        <li>
          <strong>Feedback you send:</strong> the message and any pictures you attach to Leave Feedback or Request a Feature. It goes to CallTime, and
          to your department&apos;s administrator too if they asked for a copy. The words (not the pictures) are also saved so they can be listed in
          CallTime&apos;s weekly summary of changes and requests.
        </li>
        <li>
          <strong>Request a Demo form:</strong> your name, email, school or company, and, if you choose, a phone number and message. To stop spam, the
          address your request came from is saved for up to a day and then discarded.
        </li>
        <li>
          <strong>Errors and misuse limits:</strong> when something goes wrong, CallTime saves the error, the page it happened on, and who was signed
          in, for 30 days, so it can be fixed. To stop guessing and spam, the internet address that signs in, signs up or reports an error is counted
          for up to an hour, and the counts are deleted within two days.
        </li>
      </ul>
      <p>
        CallTime does not use advertising, analytics or tracking tools, does not track you across other websites, and does not build profiles of you
        for marketing.
      </p>

      <h2>How we use it</h2>
      <ul>
        <li>To build and publish schedules, run the time clock, and work out hours and pay for your department&rsquo;s payroll.</li>
        <li>To send the emails and push notifications you&rsquo;ve chosen, such as new shifts and reminders before call time.</li>
        <li>To keep CallTime secure, fix problems, and answer feedback and demo requests.</li>
      </ul>

      <h2>Who we share it with</h2>
      <p>We never sell your information or share it for advertising. It is shared only:</p>
      <ul>
        <li>
          <strong>Inside your department:</strong> administrators and full-time staff see what they need to staff games. Your Banner ID and pay are
          seen only by administrators and people with the Payroll role, and by you: if your department turns on What I&rsquo;ve Earned, students see
          their own pay there once a pay period is closed and its time sheets are confirmed. Coworkers on your shifts see your name, photo, position
          and shift times on crew lists and the schedule. To help with questions, an administrator can see a read-only copy of your Dashboard as it
          looks to you (See What They See); they can&rsquo;t do anything as you, and each look is logged.
        </li>
        <li>
          <strong>Birthdays, only if you turn on Show My Birthday on your Profile:</strong> it is off unless you turn it on. When it&rsquo;s on,
          coworkers see your first name and last initial on their Dashboard on your birthday and can wish you a happy birthday, and administrators and
          schedulers also see your name on a birthday calendar. Your birthday is never shown with a year, because none is kept.
        </li>
        <li>
          <strong>With the services that run CallTime:</strong> hosting (Vercel), the database (Supabase), email delivery (your department&rsquo;s
          email account, or Resend), and push notification services run by the makers of your browser (such as Apple, Google or Mozilla). They handle
          information only to provide their service.
        </li>
        <li>
          <strong>For features your department turns on:</strong> work place addresses an administrator enters are looked up with the U.S. Census
          Bureau and OpenStreetMap (Nominatim and Photon) to find them on a map; Game Day Weather asks the National Weather Service for the forecast
          at a venue; Matchup Preview asks ESPN and NCAA.com (through ncaa-api.henrygd.me) for team records and stats, with only the school, sport and
          game date, and team logos in it load from ESPN&rsquo;s image server; and Slack messages from channels your department connects are shown on
          the Dashboard. No staff information is sent to these services.
        </li>
        <li>
          <strong>Sign in with Microsoft, when your department turns it on:</strong> you sign in on Microsoft&rsquo;s own page with your school
          account, and Microsoft tells CallTime the email on that account. CallTime only uses it to find your CallTime account, and sends Microsoft
          nothing about you.
        </li>
        <li>When the law requires it, or to protect the safety of people or CallTime.</li>
      </ul>

      <h2>Student employees</h2>
      <p>
        Information about student employees may be part of their education records under the Family Educational Rights and Privacy Act (FERPA). We use
        it only to provide CallTime to the student&rsquo;s department and do not share it except as this policy describes.
      </p>

      <h2>How long we keep it</h2>
      <p>
        We keep information while your department uses CallTime. When someone leaves, administrators can deactivate or delete them. Deleting someone
        erases their email, phone number, birthday, graduation term, notes, photo, password, passkeys, sign-in codes, 2-step sign-in keys, push
        notification devices, notification settings, availability, leave notes, certification card files, checklist ticks and messages. What stays is
        their first and last name, Banner ID and employee ID, with their past shifts, clock-ins, time sheets and pay, because those are payroll
        records departments are often required to keep and past pay periods have to match what was paid. Demo requests are kept only as emails to us,
        feedback as emails plus the saved words of the message, and errors for 30 days. When a department stops using CallTime, we delete its
        information when it asks us to, unless the law requires us to keep it.
      </p>

      <h2>Your choices and rights</h2>
      <ul>
        <li>You can see and update your profile, photo and notification settings any time from your account menu.</li>
        <li>
          You can turn off push notifications; you can say no to location checks, or turn them off on your Profile or in your phone&rsquo;s settings;
          and you can turn Show My Birthday on or off on your Profile.
        </li>
        <li>
          You can ask for a copy of your information, ask us to correct it, or ask us to delete it, by emailing us or asking your department. Some
          records, such as hours already paid, may need to be kept for payroll and legal reasons. We won&rsquo;t treat you differently for asking.
        </li>
      </ul>

      <h2>Security</h2>
      <p>
        CallTime is served over an encrypted connection, stores passwords only as salted hashes, keeps the keys for connected services (like Slack)
        encrypted, supports Face ID and fingerprint sign-in that never sends your face or fingerprint to us, and limits what each role can see and
        change. Your personal My schedule link and calendar feed show your schedule to anyone who has the link, so keep them to yourself. The check
        link on a Work History PDF you download shows anyone who has it your name, your department, your games, shifts, hours, positions and
        certifications (never pay or contact details), so share it only with people you want to confirm your record. No system is perfectly secure. If
        a breach affects your information, we will tell you and your department as the law requires.
      </p>

      <h2>Children</h2>
      <p>
        CallTime is meant for department staff and is not directed to children under 13. We don&rsquo;t knowingly collect information from them. If
        you believe a child&rsquo;s information was entered, email us and we will delete it.
      </p>

      <h2>Changes to this policy</h2>
      <p>
        If we change this policy, we&rsquo;ll update the date at the top. If a change is significant, we&rsquo;ll let departments know before it takes
        effect.
      </p>
    </LegalPage>
  );
}
