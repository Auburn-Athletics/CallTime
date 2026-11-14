"use client";

import { useState } from "react";
import type { Person, PersonType, Position, ShowType } from "@/db/schema";
import { graduationTerms, graduationTerm } from "@/lib/people";
import { employeeTypeFor, employeeTypeList } from "@/lib/employee-types";
import { showColor } from "@/lib/show-colors";

/** The profile a new hire fills in: name, contact, IDs, employment type, photo. */
/**
 * `joining` is the new-hire link (Join): every field is required there, the
 * picture and phone number too (Jake, 2026-10-14).
 */
/**
 * `locked` (own Profile, not an administrator): employee type and Banner ID feed Pay Period and
 * Kronos, so only an administrator changes them (walkthrough, 2026-11-13). They show read-only.
 */
export function ProfileFields({
  person,
  photoUrl,
  joining = false,
  locked = false,
}: {
  person?: Person;
  photoUrl?: string | null;
  joining?: boolean;
  locked?: boolean;
}) {
  // Staff › Employee Types: the department's own names, each working like a built-in kind.
  const types = employeeTypeList();
  const [typeId, setTypeId] = useState<number | undefined>(
    (person?.employeeTypeId != null && types.some((t) => t.id === person.employeeTypeId) ? person.employeeTypeId : undefined) ??
      employeeTypeFor(person?.type ?? "student")?.id ??
      types[0]?.id,
  );
  const type: PersonType = types.find((t) => t.id === typeId)?.worksLike ?? person?.type ?? "student";
  const [preview, setPreview] = useState<string | null>(photoUrl ?? null);
  const grad = person?.graduationDate?.slice(0, 7) ?? "";

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="flex items-center gap-4 sm:col-span-2">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" className="h-20 w-20 rounded-full object-cover" />
        ) : (
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-slate-100 text-xs text-slate-500">No photo</span>
        )}
        <label className="flex-1">
          <span className="label">Profile picture</span>
          <input
            type="file"
            name="photo"
            required={joining}
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-light file:px-3 file:py-2 file:text-sm file:font-medium file:text-brand"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              if (file && file.size > 4 * 1024 * 1024) {
                e.currentTarget.setCustomValidity("Please choose a picture under 4 MB");
                e.currentTarget.reportValidity();
                return;
              }
              e.currentTarget.setCustomValidity("");
              setPreview(file ? URL.createObjectURL(file) : (photoUrl ?? null));
            }}
          />
          <span className="mt-1 block text-xs text-slate-500">JPEG, PNG, or WebP, up to 4 MB.</span>
        </label>
      </div>
      <label>
        <span className="label">First name</span>
        <input name="firstName" required autoComplete="given-name" defaultValue={person?.firstName} className="input" />
      </label>
      <label>
        <span className="label">Last name</span>
        <input name="lastName" required autoComplete="family-name" defaultValue={person?.lastName} className="input" />
      </label>
      <label>
        <span className="label">Preferred email</span>
        <input type="email" name="email" required autoComplete="email" defaultValue={person?.email ?? ""} className="input" />
      </label>
      <label>
        <span className="label">Phone number</span>
        <input
          type="tel"
          name="phone"
          required={joining}
          minLength={10}
          autoComplete="tel"
          defaultValue={person?.phone ?? ""}
          placeholder="(334) 555-0123"
          className="input"
        />
      </label>
      {locked ? (
        <div className="sm:col-span-2">
          <p className="label">Employee type{type === "student" ? " and Banner ID" : ""}</p>
          <p className="text-sm text-slate-800">
            {types.find((t) => t.id === typeId)?.name ?? "Not set"}
            {type === "student" && person?.bannerId && <span className="text-slate-500"> · Banner ID {person.bannerId}</span>}
          </p>
          <p className="mt-1 text-xs text-slate-500">These decide how you&rsquo;re paid, so an administrator changes them. Ask one if they&rsquo;re wrong.</p>
          {type === "student" && !person?.bannerId && (
            <label className="mt-3 block">
              <span className="label">Banner ID</span>
              <input name="bannerId" required inputMode="numeric" pattern="\d{9}" title="9-digit Banner ID" placeholder="9 digits" className="input" />
            </label>
          )}
        </div>
      ) : (
        <>
          <fieldset className="sm:col-span-2">
            <legend className="label">Employee type</legend>
            <div className="flex flex-wrap gap-2">
              <input type="hidden" name="type" value={type} />
              {types.map((t) => (
                <label
                  key={t.id}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-light has-[:checked]:font-medium"
                >
                  <input
                    type="radio"
                    name="employeeTypeId"
                    value={t.id}
                    checked={typeId === t.id}
                    onChange={() => setTypeId(t.id)}
                    className="accent-brand"
                  />
                  {t.name}
                </label>
              ))}
            </div>
          </fieldset>
          {/* Banner ID is for students only (Jake, 2026-10-14). */}
          {type === "student" && (
            <label>
              <span className="label">Banner ID</span>
              <input
                name="bannerId"
                required
                inputMode="numeric"
                pattern="\d{9}"
                title="9-digit Banner ID"
                defaultValue={person?.bannerId ?? ""}
                placeholder="9 digits"
                className="input"
              />
            </label>
          )}
        </>
      )}
      {type === "student" && (
        <label>
          <span className="label">Expected graduation</span>
          <select name="graduationMonth" required defaultValue={grad} className="input">
            <option value="" disabled>
              Pick a term
            </option>
            {/* Someone already saved with a term outside the list keeps it. */}
            {grad && !graduationTerms().some((t) => t.value === grad) && <option value={grad}>{graduationTerm(grad)}</option>}
            {graduationTerms().map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        <span className="label">
          Birthday <span className="font-normal text-slate-500">(optional)</span>
        </span>
        <input type="date" name="birthday" defaultValue={person?.birthday ?? ""} className="input" aria-describedby="birthday-hint" />
        <span id="birthday-hint" className="mt-1 block text-xs text-slate-500">
          Only used to show your first name on the crew&rsquo;s birthday calendar.
        </span>
      </label>
    </div>
  );
}

/** What a scheduler sets: the positions someone can work and the show types they're approved for. */
export function QualificationFields({
  positions,
  showTypes,
  positionIds = [],
  showTypeIds = [],
  notes,
  joinedOn,
}: {
  positions: Position[];
  showTypes: ShowType[];
  positionIds?: number[];
  showTypeIds?: number[];
  notes?: string | null;
  joinedOn?: string;
}) {
  // At least one position is required; while none is checked, the browser asks for one.
  const [picked, setPicked] = useState(positionIds.length);
  const chip =
    "inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-light";
  return (
    <div className="grid gap-4">
      <fieldset>
        <legend className="label">
          Positions they can work <span className="font-normal text-slate-500">(at least one)</span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {positions.map((p) => (
            <label key={p.id} className={chip}>
              <input
                type="checkbox"
                name="positionIds"
                value={p.id}
                defaultChecked={positionIds.includes(p.id)}
                required={picked === 0}
                onChange={(e) => setPicked((n) => n + (e.target.checked ? 1 : -1))}
                className="accent-brand"
              />
              {p.name}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="label">Show Types they&apos;re approved to work</legend>
        <p className="mb-2 text-xs text-slate-500">
          Each position starts on every show type checked here. Change show levels per position on their profile.
        </p>
        <div className="flex flex-wrap gap-2">
          {showTypes.map((t) => (
            <label key={t.id} className={chip}>
              <input type="checkbox" name="showTypeIds" value={t.id} defaultChecked={showTypeIds.includes(t.id)} className="accent-brand" />
              <span className={`h-2 w-2 rounded-full ${showColor(t.color).dot}`} />
              {t.name}
            </label>
          ))}
        </div>
      </fieldset>
      <input type="hidden" name="qualifications" value="1" />
      <JoinedAndNotes notes={notes} joinedOn={joinedOn} />
    </div>
  );
}

/** When someone joined the department, and the scheduler's private notes. */
export function JoinedAndNotes({ notes, joinedOn }: { notes?: string | null; joinedOn?: string }) {
  return (
    <>
      <label className="sm:max-w-xs">
        <span className="label">Joined the department</span>
        <input type="date" name="joinedOn" defaultValue={joinedOn ?? ""} className="input" />
        <span className="mt-1 block text-xs text-slate-500">
          Set automatically to the day they sign up or are added. Change it for people who started earlier.
        </span>
      </label>
      <label>
        <span className="label">Scheduler notes</span>
        <textarea name="notes" rows={2} defaultValue={notes ?? ""} className="input" />
      </label>
    </>
  );
}
