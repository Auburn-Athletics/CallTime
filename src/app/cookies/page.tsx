import { LegalPage } from "@/components/legal";

export const metadata = { title: "Cookies" };

// CallTime only stores what it needs to work, so it needs no cookie banner. If an analytics,
// advertising or other non-essential cookie or tracker is ever added, it needs a consent prompt first.
export default function CookiesPage() {
  return (
    <LegalPage title="Cookies">
      <p>
        CallTime uses two cookies and a small amount of storage in your browser, all needed for it to work. It uses no advertising, analytics or
        tracking cookies, and nothing from other companies that follows you around the web. Because everything below is needed to run CallTime,
        there&rsquo;s nothing to accept or turn off.
      </p>

      <h2>What CallTime stores</h2>
      <table className="w-full text-sm">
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
            <td>dashboard (cookie)</td>
            <td>Remembers which Dashboard panels you showed, hid or moved. Only set if you change them.</td>
            <td>1 year</td>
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
