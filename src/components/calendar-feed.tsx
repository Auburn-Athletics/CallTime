import { resetCalendarLink } from "@/app/actions";
import { ConfirmButton } from "@/components/confirm-button";
import { CopyButton } from "@/components/copy-button";

/**
 * Subscribe buttons for a synced calendar feed (Jake, 2026-11-20): Apple and Outlook open webcal:// links,
 * Google takes the feed as a "cid". `feedUrl` is the full https address (src/lib/calendar-feed.ts).
 */
export function SubscribeButtons({ feedUrl }: { feedUrl: string }) {
  const webcal = feedUrl.replace(/^https?:\/\//, "webcal://");
  return (
    <div className="flex flex-wrap gap-2">
      <a href={webcal} className="btn-secondary">
        Apple or Outlook Calendar
      </a>
      <a href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`} target="_blank" rel="noreferrer" className="btn-secondary">
        Google Calendar
      </a>
      <CopyButton text={feedUrl} className="btn-secondary" />
    </div>
  );
}

/**
 * The synced calendar link with its subscribe buttons and a reset. `person` is set when an administrator looks
 * at someone else (Staff page); left out, it's the signed-in person's own (Profile).
 */
export function CalendarFeedCard({ feedUrl, person }: { feedUrl: string; person?: { id: number; firstName: string } }) {
  const whose = person ? `${person.firstName}'s` : "your";
  return (
    <div>
      <p className="mb-3 text-sm text-slate-600">
        {person
          ? `${person.firstName}'s published shifts in Apple, Google or Outlook Calendar. Once subscribed, new, changed and removed shifts update on their own.`
          : "Subscribe once and your published shifts show up in your phone's calendar. New, changed and removed shifts update on their own."}
      </p>
      <SubscribeButtons feedUrl={feedUrl} />
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-medium text-brand">Show link and help</summary>
        <code className="mt-2 block rounded-lg bg-slate-100 px-3 py-2 text-xs break-all select-all">{feedUrl}</code>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-600">
          <li>Calendar apps check for changes on their own. Apple is usually quickest; Google and Outlook can take up to a day.</li>
          <li>Google Calendar: add it once on a computer, and it shows on your phone too.</li>
          <li>Outlook: Add calendar › Subscribe from web, then paste the link.</li>
          <li>Keep it private: anyone with the link can see {whose} schedule. It keeps working until it&apos;s reset.</li>
        </ul>
        <form action={resetCalendarLink} className="mt-3">
          {person && <input type="hidden" name="id" value={person.id} />}
          <ConfirmButton
            message={`Make a new calendar link? The old one stops working right away, so ${person ? `${person.firstName} needs` : "you need"} to subscribe again with the new one.`}
            className="font-medium text-red-700 hover:underline"
          >
            Reset Calendar Link
          </ConfirmButton>
          <span className="ml-2 text-xs text-slate-500">If it was shared with someone else.</span>
        </form>
      </details>
    </div>
  );
}
