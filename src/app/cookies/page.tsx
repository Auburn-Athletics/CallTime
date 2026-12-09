import { LegalPage } from "@/components/legal";
import { supportContact } from "@/lib/contact";

export const metadata = { title: "Cookies" };

// CallTime only stores what it needs to work, so it needs no cookie banner. If an analytics,
// advertising or other non-essential cookie or tracker is ever added, it needs a consent prompt first.
export default async function CookiesPage() {
  const contact = await supportContact();
  return (
    <LegalPage title="Cookies" contact={contact}>
      <p>
        CallTime uses a few cookies and a small amount of storage in your browser, all needed for it to work. It uses no advertising, analytics or
        tracking cookies, and nothing from other companies that follows you around the web. Because everything below is needed to run CallTime,
        there&rsquo;s nothing to accept or turn off.
      </p>

      <h2>What CallTime stores</h2>
      {/* Long cookie names wrap on a phone instead of pushing the page sideways (walkthrough, Dec 7). */}
      <table data-nosort className="w-full text-sm [overflow-wrap:anywhere]">
        <thead>
          <tr>
            <th>Name</th>
            <th>What it&rsquo;s for</th>
            <th>How long</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>crew_session (cookie)</td>
            <td>Keeps you signed in. It holds a signed code for your account, not your details.</td>
            <td>30 days, or until you sign out</td>
          </tr>
          <tr>
            <td>crew_fresh_code (cookie)</td>
            <td>Right after you sign in with an emailed code, lets you set a new password without typing the old one.</td>
            <td>30 minutes</td>
          </tr>
          <tr>
            <td>crew_passkey_challenge (cookie)</td>
            <td>While you sign in with Face ID or turn it on, holds the one-time puzzle your device answers.</td>
            <td>5 minutes</td>
          </tr>
          <tr>
            <td>crew_two_step (cookie)</td>
            <td>
              If you turned on 2-step sign-in: after your password or emailed code is right, remembers that while you type your app&rsquo;s code.
            </td>
            <td>10 minutes</td>
          </tr>
          <tr>
            <td>crew_ms_signin (cookie)</td>
            <td>While you sign in with Microsoft, checks that the answer coming back is for the sign-in you started.</td>
            <td>10 minutes</td>
          </tr>
          <tr>
            <td>crew_link (cookie)</td>
            <td>After you open your My Schedule link, lets your crew&rsquo;s profile pictures show on it. It holds that link&rsquo;s code.</td>
            <td>30 days</td>
          </tr>
          <tr>
            <td>dashboard (cookie)</td>
            <td>Remembers which Dashboard panels you showed, hid or moved. Only set if you change them.</td>
            <td>1 year</td>
          </tr>
          <tr>
            <td>calltime-theme (browser storage)</td>
            <td>
              Remembers whether you picked Light or Dark in Profile › Accessibility Settings. When you are signed in, your saved choice is copied
              here.
            </td>
            <td>Until you clear your browser data</td>
          </tr>
          <tr>
            <td>calltime-tips-seen (browser storage)</td>
            <td>Remembers which tabs&rsquo; first-time tips you closed, so they don&rsquo;t show again.</td>
            <td>Until you clear your browser data</td>
          </tr>
          <tr>
            <td>bgTone (browser storage)</td>
            <td>Remembers whether your department&rsquo;s background picture is light or dark, so text shows in a readable color.</td>
            <td>Until you clear your browser data</td>
          </tr>
          <tr>
            <td>Push notifications (browser)</td>
            <td>If you turn on push notifications, your browser keeps the subscription that lets CallTime send them.</td>
            <td>Until you turn them off</td>
          </tr>
        </tbody>
      </table>

      <h2>The CallTime website</h2>
      <p>
        The CallTime website sets no cookies, and its fonts are served from CallTime itself, so visiting it doesn&rsquo;t contact any other company.
      </p>

      <h2>Your choices</h2>
      <p>
        You can delete cookies and site data in your browser&rsquo;s settings. If you delete the sign-in cookie, you&rsquo;ll just need to sign in
        again.
      </p>
    </LegalPage>
  );
}
