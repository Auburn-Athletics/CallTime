"use client";

import { useState } from "react";
import { giveAchievement, removeEarned, saveAchievement } from "@/app/staff/achievements/actions";
import { ConfirmButton } from "@/components/confirm-button";
import { DialogButton, Messages, useClosingAction } from "@/components/certifications";
import { BADGES, PERIODS, RULES } from "@/lib/achievement-rules";
import type { AchievementRule } from "@/db/schema";
import { formatDay } from "@/lib/time";

type Pick = { id: number; name: string };
type Def = {
  id: number;
  name: string;
  description: string | null;
  badge: string;
  rule: AchievementRule;
  count: number | null;
  period: string | null;
  showTypeIds: number[];
  positionId: number | null;
  active: boolean;
};
export type Earned = {
  id: number;
  name: string;
  description: string | null;
  badge: string;
  detail: string | null;
  note: string | null;
  awardedAt: string;
  awardedBy: string | null;
};

/** Staff › Achievements: Add Achievement, or Edit on one (Jake, 2026-10-26). */
export function AchievementButton({ achievement, showTypes, positions }: { achievement?: Def; showTypes: Pick[]; positions: Pick[] }) {
  return (
    <DialogButton
      label={achievement ? "Edit" : "Add Achievement"}
      className={achievement ? "rounded-md px-2 py-1 text-sm font-medium text-brand hover:bg-slate-100" : "btn-primary"}
      title={achievement ? `Edit ${achievement.name}` : "Add Achievement"}
    >
      {(close) => <AchievementForm achievement={achievement} showTypes={showTypes} positions={positions} close={close} />}
    </DialogButton>
  );
}

function AchievementForm({
  achievement: a,
  showTypes,
  positions,
  close,
}: {
  achievement?: Def;
  showTypes: Pick[];
  positions: Pick[];
  close: () => void;
}) {
  const [state, action, pending] = useClosingAction(saveAchievement, close);
  const [rule, setRule] = useState<AchievementRule>(a?.rule ?? "shifts");
  const [badge, setBadge] = useState(a?.badge ?? "🏆");
  return (
    <form action={action} className="flex min-h-0 flex-col">
      {a && <input type="hidden" name="id" value={a.id} />}
      <input type="hidden" name="badge" value={badge} />
      <div className="space-y-4 overflow-y-auto p-4 sm:p-6 text-sm">
        <label className="block">
          <span className="label">Name</span>
          {/* eslint-disable-next-line jsx-a11y/no-autofocus -- it appears when the person asks for it (opens the box, presses Edit or sends the code), so focus moves to it */}
          <input name="name" required maxLength={60} defaultValue={a?.name} className="input" placeholder="e.g. Season Regular" autoFocus />
        </label>
        <label className="block">
          <span className="label">What it says (optional)</span>
          <input
            name="description"
            maxLength={200}
            defaultValue={a?.description ?? ""}
            className="input"
            placeholder="e.g. Worked 20 shifts this school year."
          />
        </label>
        <fieldset>
          <legend className="label">Badge</legend>
          <div className="flex flex-wrap gap-2">
            {BADGES.map((b) => (
              <button
                key={b}
                type="button"
                aria-label={`Badge ${b}`}
                aria-pressed={badge === b}
                onClick={() => setBadge(b)}
                className={`grid h-10 w-10 place-items-center rounded-lg border text-xl ${badge === b ? "border-brand bg-brand-light ring-2 ring-brand" : "border-slate-200 hover:bg-slate-50"}`}
              >
                {b}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="block">
          <span className="label">How it&apos;s earned</span>
          <select name="rule" value={rule} onChange={(e) => setRule(e.target.value as AchievementRule)} className="input">
            {RULES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-slate-500">{RULES.find((r) => r.id === rule)?.hint}</span>
        </label>
        {(rule === "shifts" || rule === "availability" || rule === "birthday_wishes") && (
          <label className="block">
            <span className="label">
              {rule === "shifts" ? "How many shifts" : rule === "birthday_wishes" ? "How many birthday wishes" : "How many months in a row"}
            </span>
            <input
              name="count"
              type="number"
              min={1}
              max={500}
              defaultValue={a?.count ?? (rule === "shifts" ? 20 : rule === "birthday_wishes" ? 5 : 3)}
              className="input w-28"
              required
            />
          </label>
        )}
        {rule === "shifts" && (
          <label className="block">
            <span className="label">Counted over</span>
            <select name="period" defaultValue={a?.period ?? "school_year"} className="input">
              {PERIODS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-slate-500">A yearly one can be earned again each year.</span>
          </label>
        )}
        {(rule === "shifts" || rule === "first_position") && (
          <fieldset>
            <legend className="label">Show Types</legend>
            <p className="mb-2 text-xs text-slate-500">
              Only shifts on the ones you check count. Leave them all unchecked to count every show type, or check all but trainings and Office Hours
              to leave those out.
            </p>
            <ul className="grid max-h-56 gap-1 overflow-y-auto rounded-xl border border-slate-200 p-2 sm:grid-cols-2">
              {showTypes.map((t) => (
                <li key={t.id}>
                  <label className="flex items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-slate-50">
                    <input type="checkbox" name="showTypeIds" value={t.id} defaultChecked={a?.showTypeIds.includes(t.id)} />
                    {t.name}
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
        {rule === "shifts" && (
          <label className="block">
            <span className="label">Position</span>
            <select name="positionId" defaultValue={a?.positionId ?? ""} className="input">
              <option value="">Any position</option>
              {positions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex items-start gap-3">
          <input type="checkbox" name="active" value="on" defaultChecked={a?.active ?? true} className="mt-0.5" />
          <span>
            <span className="font-medium">On</span>
            <span className="block text-slate-500">
              Turned off, it stops unlocking on its own and can&apos;t be given. People keep the ones they have.
            </span>
          </span>
        </label>
        <Messages state={state} />
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-100 px-4 sm:px-6 py-3">
        <button type="button" className="btn-secondary" onClick={close}>
          Cancel
        </button>
        <button className="btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}

/** Give Achievement: pick the achievement (unless it's fixed), who gets it (unless it's one person's page), and a note they'll see. */
export function GiveAchievementButton({
  achievements,
  people,
  personId,
  label = "Give Achievement",
  className = "btn-secondary",
}: {
  achievements: Pick[];
  people?: Pick[];
  personId?: number;
  label?: string;
  className?: string;
}) {
  return (
    <DialogButton label={label} className={className} title="Give Achievement">
      {(close) => <GiveForm achievements={achievements} people={people} personId={personId} close={close} />}
    </DialogButton>
  );
}

function GiveForm({ achievements, people, personId, close }: { achievements: Pick[]; people?: Pick[]; personId?: number; close: () => void }) {
  const [state, action, pending] = useClosingAction(giveAchievement, close);
  const [find, setFind] = useState("");
  const shown = (people ?? []).filter((p) => p.name.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <form action={action} className="flex min-h-0 flex-col">
      {personId && <input type="hidden" name="personIds" value={personId} />}
      <div className="space-y-4 overflow-y-auto p-4 sm:p-6 text-sm">
        {achievements.length ? (
          <label className="block">
            <span className="label">Achievement</span>
            <select name="achievementId" className="input" required>
              {achievements.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="text-slate-500">Add an achievement first in Staff › Achievements.</p>
        )}
        {!personId && (
          <fieldset>
            <legend className="label">Who gets it</legend>
            <input
              className="input mb-2"
              placeholder="Search names"
              value={find}
              onChange={(e) => setFind(e.target.value)}
              aria-label="Search names"
            />
            <div className="max-h-56 space-y-2 overflow-y-auto rounded-lg border border-slate-200 p-3">
              {(people ?? []).map((p) => (
                <label key={p.id} className={`flex items-center gap-2 ${shown.includes(p) ? "" : "hidden"}`}>
                  <input type="checkbox" name="personIds" value={p.id} />
                  {p.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <label className="block">
          <span className="label">Note (optional, they&apos;ll see it)</span>
          <input name="note" maxLength={300} className="input" placeholder="e.g. Thanks for covering three games in one weekend." />
        </label>
        <p className="text-xs text-slate-500">They get an email or push notification about it, unless they turned that alert off.</p>
        <Messages state={state} />
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-100 px-4 sm:px-6 py-3">
        <button type="button" className="btn-secondary" onClick={close}>
          Cancel
        </button>
        <button className="btn-primary" disabled={pending || !achievements.length}>
          {pending ? "Giving…" : "Give"}
        </button>
      </div>
    </form>
  );
}

/** A person's badges. Administrators can take one back. */
export function Badges({ rows, removable = false }: { rows: Earned[]; removable?: boolean }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {rows.map((r, i) => (
        <li key={r.id} className="flex items-start gap-3 rounded-xl border border-slate-200 p-3">
          {/* Badges pop in one after another (Jake, 2026-11-02). */}
          <span
            className="pop-in grid h-11 w-11 shrink-0 place-items-center rounded-full bg-amber-50 text-2xl ring-1 ring-amber-200"
            style={{ animationDelay: `${Math.min(i, 8) * 70}ms` }}
            aria-hidden
          >
            {r.badge}
          </span>
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold">{r.name}</p>
            {(r.detail || r.description) && <p className="text-slate-600">{r.detail ?? r.description}</p>}
            {r.note && <p className="mt-0.5 text-slate-600 italic">&ldquo;{r.note}&rdquo;</p>}
            <p className="mt-0.5 text-xs text-slate-500">
              {formatDay(r.awardedAt)}
              {r.awardedBy ? ` · from ${r.awardedBy}` : ""}
            </p>
          </div>
          {removable && (
            <form action={removeEarned}>
              <input type="hidden" name="id" value={r.id} />
              <ConfirmButton
                message={`Take ${r.name} back?`}
                className="rounded-md px-1 py-0.5 text-xs font-medium text-red-700 hover:bg-red-50"
                aria-label={`Remove ${r.name}`}
              >
                Remove
              </ConfirmButton>
            </form>
          )}
        </li>
      ))}
    </ul>
  );
}
