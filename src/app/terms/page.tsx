import { LegalPage } from "@/components/legal";
import { OPERATOR } from "@/lib/legal";

export const metadata = { title: "Terms of Use" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Use">
      <p>
        These terms apply to anyone who uses CallTime, its sign-in and sign-up pages, or the CallTime website. CallTime is made and run by{" "}
        {OPERATOR.name} (&ldquo;we&rdquo;). By using CallTime you agree to these terms and to our <a href="/privacy">Privacy Policy</a>. If a
        department has a separate written agreement with us, that agreement wins where the two differ.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>Your department decides who gets an account and what role each person has. Accounts are for one person and can&rsquo;t be shared.</li>
        <li>
          Keep your email account, sign-in codes, and your personal My schedule link private. Tell your administrator right away if you think someone
          else has used your account.
        </li>
        <li>Keep your profile accurate. You&rsquo;re responsible for what you enter, including clock-in and clock-out times and notes.</li>
      </ul>

      <h2>Acceptable use</h2>
      <p>Don&rsquo;t use CallTime to:</p>
      <ul>
        <li>clock in or out for someone else, or enter time you didn&rsquo;t work, unless you&rsquo;re an administrator correcting a record;</li>
        <li>look at or change information your role isn&rsquo;t meant to reach, or try to get around sign-in or security;</li>
        <li>
          upload anything unlawful, harassing, or that you don&rsquo;t have the right to share, including photos of other people without their OK;
        </li>
        <li>overload, scrape, copy or resell CallTime, or send spam through it.</li>
      </ul>
      <p>We or your department may suspend an account that breaks these rules.</p>

      <h2>Your content</h2>
      <p>
        You and your department keep ownership of the information and pictures you put into CallTime. You let us store, copy and show them only as
        needed to run CallTime for your department. Department logos and background pictures must be ones the department has the right to use.
      </p>

      <h2>Hours and pay are for your department to confirm</h2>
      <p>
        CallTime works out hours, pay and payroll units from the rates, show types and time records your department enters. These figures help your
        department prepare payroll but are not the official record of what anyone is owed. Your department is responsible for checking and approving
        time sheets and for paying staff correctly under the law and its own policies. If something looks wrong, tell your administrator.
      </p>

      <h2>Payments and refunds</h2>
      <p>
        CallTime does not take payments on this website or in the app, and staff never pay to use it. If a department buys a paid plan, the price,
        billing and any refunds are set out in its written agreement with us.
      </p>

      <h2>The demo site</h2>
      <p>
        The demo site uses made-up people and data, sends no email, and starts over every night. Don&rsquo;t enter real personal information there.
      </p>

      <h2>Changes and availability</h2>
      <p>
        We keep improving CallTime and may change or remove features. We try to keep CallTime running at all times but can&rsquo;t promise it will
        always be available or free of errors, so departments should keep their own copies of records they must keep, such as payroll exports.
      </p>

      <h2>Disclaimer and limit of liability</h2>
      <p>
        To the extent the law allows, CallTime is provided &ldquo;as is&rdquo; without warranties of any kind, and we are not liable for indirect or
        consequential losses, or lost data or profits, from using or being unable to use CallTime. Nothing in these terms limits rights you have that
        can&rsquo;t be limited by law.
      </p>

      <h2>Ending use</h2>
      <p>
        You can stop using CallTime at any time. Your department can deactivate your account when you leave. Records your department needs to keep
        stay as described in our <a href="/privacy">Privacy Policy</a>.
      </p>

      <h2>Governing law</h2>
      <p>These terms are governed by the laws of the State of Alabama and applicable U.S. federal law.</p>

      <h2>Changes to these terms</h2>
      <p>If we change these terms, we&rsquo;ll update the date at the top. Using CallTime after a change means you accept the updated terms.</p>
    </LegalPage>
  );
}
