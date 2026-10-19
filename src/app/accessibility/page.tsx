import { LegalPage } from "@/components/legal";
import { OPERATOR } from "@/lib/legal";

export const metadata = { title: "Accessibility" };

export default function AccessibilityPage() {
  return (
    <LegalPage title="Accessibility">
      <p>
        We want everyone on a crew to be able to use CallTime, including people who use a screen reader, a keyboard instead of a mouse, zoom, or their
        phone&rsquo;s accessibility settings. Our goal is to meet the Web Content Accessibility Guidelines (WCAG) 2.1, level AA.
      </p>

      <h2>What we do</h2>
      <ul>
        <li>Text and buttons are colored to meet WCAG contrast levels, and colors a department picks are adjusted automatically when needed.</li>
        <li>Every form field has a label, every button says what it does, and pictures have text descriptions.</li>
        <li>CallTime works with a keyboard, has a &ldquo;Skip to main content&rdquo; link, and pop-up boxes close with the Escape key.</li>
        <li>Pages work at phone size and when zoomed in, and we check screens with automated accessibility tests.</li>
      </ul>

      <h2>Known limits</h2>
      <ul>
        <li>
          Logos and background pictures a department uploads are its own. We adjust text over a background picture to keep it readable, but busy
          photos can still make some text harder to read; fading the background in Admin settings helps.
        </li>
        <li>Spreadsheets and PDFs CallTime downloads are simple tables and may not include every accessibility feature.</li>
      </ul>

      <h2>Tell us about a problem</h2>
      <p>
        If something in CallTime is hard to use, email {OPERATOR.name} at <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a> with the page and
        what happened, or use Leave Feedback in your account menu. We&rsquo;ll get back to you and, while we fix it, help you get what you need
        another way.
      </p>
    </LegalPage>
  );
}
