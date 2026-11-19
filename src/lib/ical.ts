import { instantOf } from "@/lib/time";

// Calendar feeds (iCalendar, RFC 5545) that Apple, Google and Outlook
// Calendar subscribe to. Times are sent in UTC, worked out from the
// department's time zone, so every calendar app shows them right.

export type CalendarShift = {
  id: number;
  title: string;
  positionName: string;
  startsAt: string;
  endsAt: string;
  venue: string | null;
  notes: string | null;
  released?: boolean;
};

const stamp = (ms: number) =>
  new Date(ms)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");

/** Escapes text for a property value (RFC 5545 3.3.11): backslash, semicolon and comma get a backslash; any line break becomes \n. */
const text = (v: string) =>
  v
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");

/** Lines longer than 75 bytes continue on the next line, starting with a space. */
function fold(line: string) {
  const out: string[] = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const size = Buffer.byteLength(ch);
    if (bytes + size > (out.length ? 74 : 75)) {
      out.push(current);
      current = "";
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join("\r\n ");
}

export function buildCalendar(name: string, shifts: CalendarShift[], opts: { host: string; now?: number; timeZone?: string }) {
  const now = stamp(opts.now ?? Date.now());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CallTime//Shifts//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${text(name)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];
  for (const s of shifts) {
    const details = [s.released && "You released this shift. It stays yours until someone picks it up.", s.notes].filter(Boolean).join("\n\n");
    lines.push(
      "BEGIN:VEVENT",
      `UID:shift-${s.id}@${opts.host}`,
      `DTSTAMP:${now}`,
      `DTSTART:${stamp(instantOf(s.startsAt, opts.timeZone))}`,
      `DTEND:${stamp(instantOf(s.endsAt, opts.timeZone))}`,
      `SUMMARY:${text(`${s.title} · ${s.positionName}`)}`,
      ...(s.venue ? [`LOCATION:${text(s.venue)}`] : []),
      ...(details ? [`DESCRIPTION:${text(details)}`] : []),
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
