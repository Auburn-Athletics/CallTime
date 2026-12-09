import { LegalPage } from "@/components/legal";
import { supportContact } from "@/lib/contact";

export const metadata = { title: "Accessibility" };

export default async function AccessibilityPage() {
  const contact = await supportContact();
  return (
    <LegalPage title="Accessibility" contact={contact}>
      <p>
        We want everyone on a crew to be able to use CallTime, including people who use a screen reader, a keyboard instead of a mouse, zoom, or their
        phone&rsquo;s accessibility settings. Our goal is to meet the Web Content Accessibility Guidelines (WCAG) 2.1, level AA.
      </p>

      <h2>Where we are</h2>
      <p>
        CallTime <strong>partially conforms</strong> to WCAG 2.1 AA: some parts don&rsquo;t fully meet it yet (see Known limits below). A full manual
        audit, including testing with screen readers, has not been done yet; it is planned, and this page will be updated with what it finds.
      </p>

      <h2>What we do</h2>
      <ul>
        <li>
          Every change is checked automatically before it goes live: the main screens (sign-in, dashboard, schedule, time clock, leave, availability,
          staff, payroll, reports, settings, profile and the employee home on a phone) are opened in a real browser and scanned with axe for WCAG 2.0
          and 2.1 A and AA problems. A serious or critical problem stops the release. Automated checks find only some problems, so they don&rsquo;t
          replace testing by people.
        </li>
        <li>Text and buttons are colored to meet WCAG contrast levels, and colors a department picks are adjusted automatically when needed.</li>
        <li>Form fields have labels, buttons say what they do, and pictures have text descriptions.</li>
        <li>
          CallTime works with a keyboard, has a &ldquo;Skip to main content&rdquo; link, shows a visible outline on whatever has focus, and pop-up
          boxes keep focus inside them, close with the Escape key and return focus where it was.
        </li>
        <li>Pages work at phone size and when zoomed in.</li>
      </ul>

      <h2>Known limits</h2>
      <ul>
        <li>Dense grids, like the schedule and the availability calendar, can be slow to move through with a keyboard and screen reader.</li>
        <li>Only the main screens are scanned automatically. Less-used screens (some reports and administrator settings) may still have problems.</li>
        <li>Sortable table headings reorder the rows on the page; the new order isn&rsquo;t announced beyond the heading&rsquo;s sort state.</li>
        <li>
          Logos and background pictures a department uploads are its own. We adjust text over a background picture to keep it readable, but busy
          photos can still make some text harder to read; fading the background in Admin settings helps.
        </li>
        <li>A department color that is very light can make some focus outlines and highlights harder to see.</li>
        <li>Spreadsheets and PDFs CallTime downloads are simple tables and may not include every accessibility feature.</li>
      </ul>

      <h2>Tell us about a problem</h2>
      <p>
        If something in CallTime is hard to use, email {contact.name} at <a href={`mailto:${contact.email}`}>{contact.email}</a> with the page and
        what happened, or use Leave Feedback in your account menu. We aim to reply within 5 working days and, while we fix it, help you get what you
        need another way (for example, a scheduler can enter your availability or clock times for you). Auburn University students and employees can
        also contact the university&rsquo;s Office of Accessibility.
      </p>
    </LegalPage>
  );
}
