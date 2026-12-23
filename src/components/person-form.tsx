"use client";

import { useState } from "react";
import type { Person, PersonType, Position, ShowType } from "@/db/schema";
import { graduationTerms, graduationTerm } from "@/lib/people";
import { employeeTypeFor, employeeTypeList } from "@/lib/employee-types";
import { showColor } from "@/lib/show-colors";
import { RequiredNote } from "@/components/ui";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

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
  own = false,
}: {
  person?: Person;
  photoUrl?: string | null;
  joining?: boolean;
  locked?: boolean;
  /** Their own Profile: adds Show My Birthday, which only the person themselves turns on. */
  own?: boolean;
}) {
  const birthMonth = person?.birthday ? String(Number(person.birthday.slice(5, 7))) : "";
  const birthDay = person?.birthday ? String(Number(person.birthday.slice(8, 10))) : "";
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
      <RequiredNote className="sm:col-span-2" />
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
            className="peer sr-only"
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
          <span className="btn-secondary mt-1 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand">
            {preview ? "Change Photo" : "Add Photo"}
          </span>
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
          <p className="mt-1 text-xs text-slate-500">
            These decide how you&rsquo;re paid, so an administrator changes them. Ask one if they&rsquo;re wrong.
          </p>
          {type === "student" && !person?.bannerId && (
            <label className="mt-3 block">
              <span className="label">Banner ID</span>
              <input
                name="bannerId"
                required
                inputMode="numeric"
                pattern="\d{9}"
                title="9-digit Banner ID"
                placeholder="9 digits"
                className="input"
              />
            </label>
          )}
        </div>
      ) : (
        <>
          {/* A named, required radio group, so screen readers and tests find it by "Employee type" (review, 2026-11-26). */}
          <fieldset className="sm:col-span-2">
            <legend id="employee-type-label" className="label">
              Employee type
            </legend>
            <div role="radiogroup" aria-labelledby="employee-type-label" aria-required="true" className="flex flex-wrap gap-2">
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
                    required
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
        {/* Month and day only (security review, 2026-11-18): the year isn't asked for. */}
        <span className="flex gap-2">
          <select name="birthdayMonth" defaultValue={birthMonth} className="input" aria-label="Birthday month" aria-describedby="birthday-hint">
            <option value="">Month</option>
            {MONTHS.map((m, i) => (
              <option key={m} value={String(i + 1)}>
                {m}
              </option>
            ))}
          </select>
          <select name="birthdayDay" defaultValue={birthDay} className="input w-24" aria-label="Birthday day" aria-describedby="birthday-hint">
            <option value="">Day</option>
            {Array.from({ length: 31 }, (_, i) => (
              <option key={i} value={String(i + 1)}>
                {i + 1}
              </option>
            ))}
          </select>
        </span>
        <span id="birthday-hint" className="mt-1 block text-xs text-slate-500">
          Month and day only. Coworkers see it only if you turn on Show My Birthday on your profile.
        </span>
      </label>
      {own && (
        <label className="flex items-start gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="showBirthday" defaultChecked={person?.showBirthday ?? false} className="mt-0.5" />
          <span>
            <span className="font-medium">Show my birthday to coworkers</span>
            <span className="block text-xs text-slate-500">
              On your birthday, coworkers see your first name and last initial on their Dashboard and can wish you a happy birthday; administrators
              and schedulers also see it on a birthday calendar. Off unless you turn it on.
            </span>
          </span>
        </label>
      )}
    </div>
  );
}

/** What a scheduler sets: the positions someone can work and the show types they're approved for. */
export function QualificationFields({
  positions,
  showTypes,
  positionIds = [],
  showTypeIds = [],
  joinedOn,
}: {
  positions: Position[];
  showTypes: ShowType[];
  positionIds?: number[];
  showTypeIds?: number[];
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
      <JoinedOn joinedOn={joinedOn} />
    </div>
  );
}

/**
 * When someone joined the department. (The private notes that used to sit under it moved to the Notes box on
 * Staff › Employees and the profile, Jake 2026-11-20.)
 */
export function JoinedOn({ joinedOn }: { joinedOn?: string }) {
  return (
    <label className="sm:max-w-xs">
      <span className="label">Joined the department</span>
      <input type="date" name="joinedOn" defaultValue={joinedOn ?? ""} className="input" />
      <span className="mt-1 block text-xs text-slate-500">
        Set automatically to the day they sign up or are added. Change it for people who started earlier.
      </span>
    </label>
  );
}
