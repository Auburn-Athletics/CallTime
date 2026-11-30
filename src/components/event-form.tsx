import type { Event, ShowType } from "@/db/schema";
import { toInputValue } from "@/lib/time";

export function EventFields({
  event,
  showTypes,
  defaults,
  allowNone = true,
}: {
  event?: Event;
  allowNone?: boolean;
  showTypes: ShowType[];
  defaults?: { date?: string; showTypeId?: number };
}) {
  const day = defaults?.date ?? new Date().toISOString().slice(0, 10);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="sm:col-span-2">
        <span className="label">Title</span>
        <input name="title" required defaultValue={event?.title} placeholder="Football vs. Riverside" className="input" />
      </label>
      <label>
        <span className="label">Show type</span>
        <select name="showTypeId" defaultValue={event?.showTypeId ?? defaults?.showTypeId ?? ""} className="input">
          {allowNone && <option value="">None</option>}
          {showTypes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="label">Sport</span>
        <input name="sport" defaultValue={event?.sport ?? ""} placeholder="Football" className="input" />
      </label>
      <label>
        <span className="label">Opponent</span>
        <input name="opponent" maxLength={80} defaultValue={event?.opponent ?? ""} placeholder="Riverside" className="input" />
      </label>
      <label>
        <span className="label">Home or away</span>
        <select name="homeAway" defaultValue={event?.homeAway ?? ""} className="input">
          <option value="">Not set</option>
          <option value="home">Home</option>
          <option value="away">Away</option>
        </select>
      </label>
      <label>
        <span className="label">Venue</span>
        <input name="venue" defaultValue={event?.venue ?? ""} placeholder="Memorial Stadium" className="input" />
      </label>
      <label>
        <span className="label">Network or outlet</span>
        <input name="outlet" defaultValue={event?.outlet ?? ""} placeholder="SEC Network+" className="input" />
      </label>
      <label>
        <span className="label">Crew call</span>
        <input
          type="datetime-local"
          name="callTime"
          required
          defaultValue={event ? toInputValue(event.callTime) : `${day}T15:00`}
          className="input"
        />
      </label>
      <label>
        <span className="label">Air / start</span>
        <input
          type="datetime-local"
          name="startsAt"
          required
          defaultValue={event ? toInputValue(event.startsAt) : `${day}T18:00`}
          className="input"
        />
      </label>
      <label>
        <span className="label">End</span>
        <input type="datetime-local" name="endsAt" required defaultValue={event ? toInputValue(event.endsAt) : `${day}T21:00`} className="input" />
      </label>
      <label className="sm:col-span-2">
        <span className="label">Notes for the crew</span>
        <textarea name="notes" rows={3} defaultValue={event?.notes ?? ""} className="input" />
      </label>
    </div>
  );
}
