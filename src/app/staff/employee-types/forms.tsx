"use client";

import { useActionState, useState } from "react";
import type { PersonType } from "@/db/schema";
import { WORKS_LIKE } from "@/lib/employee-types";
import { addEmployeeType, deleteEmployeeType, saveEmployeeType } from "./actions";

function Message({ state }: { state: { error?: string; ok?: string } | null }) {
  if (state?.error)
    return (
      <p className="text-sm text-red-700" role="alert">
        {state.error}
      </p>
    );
  if (state?.ok)
    return (
      <p className="text-sm text-emerald-700" role="status">
        {state.ok}
      </p>
    );
  return null;
}

function WorksLikeSelect({ value, onChange, label }: { value: PersonType; onChange: (v: PersonType) => void; label: string }) {
  return (
    <select name="worksLike" value={value} onChange={(e) => onChange(e.target.value as PersonType)} className="input w-auto" aria-label={label}>
      {WORKS_LIKE.map((w) => (
        <option key={w.type} value={w.type}>
          {w.label}
        </option>
      ))}
    </select>
  );
}

const detail = (t: PersonType) => WORKS_LIKE.find((w) => w.type === t)?.detail ?? "";

type Own = { paid: boolean | null; hourLimit: string; kronosId: string };

/** Paid, Weekly Hour Limit and Kronos ID of its own (Jake, 2026-11-01): "Same as Works Like" by default. */
function OwnRules({ own, like, name }: { own?: Own; like: PersonType; name: string }) {
  const likeLabel = WORKS_LIKE.find((w) => w.type === like)?.label ?? "";
  const same = `Same as ${likeLabel}`;
  const paid = own?.paid == null ? "" : own.paid ? "yes" : "no";
  return (
    <div className="mt-2 flex flex-wrap items-end gap-2">
      <label className="block text-sm">
        <span className="label">Paid</span>
        <select key={paid} name="paid" defaultValue={paid} className="input w-auto" aria-label={`Whether ${name} is paid`}>
          <option value="">
            {same} ({like === "full_time" ? "not paid" : "paid"})
          </option>
          <option value="yes">Paid for shifts</option>
          <option value="no">Not paid for shifts ($0)</option>
        </select>
      </label>
      <label className="block text-sm">
        <span className="label">Weekly Hour Limit</span>
        <select
          key={own?.hourLimit ?? ""}
          name="hourLimit"
          defaultValue={own?.hourLimit ?? ""}
          className="input w-auto"
          aria-label={`${name} weekly hour limit`}
        >
          <option value="">{same}</option>
          <option value="none">No limit</option>
          {Array.from({ length: 60 }, (_, i) => i + 1).map((h) => (
            <option key={h} value={h}>
              {h} hours
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        <span className="label">Kronos ID</span>
        <select
          key={own?.kronosId ?? ""}
          name="kronosId"
          defaultValue={own?.kronosId ?? ""}
          className="input w-auto"
          aria-label={`${name} Kronos ID`}
        >
          <option value="">
            {same} ({like === "student" ? "Banner ID" : "Employee ID"})
          </option>
          <option value="banner">Banner ID</option>
          <option value="employee">Employee ID</option>
        </select>
      </label>
    </div>
  );
}

/** One employee type: rename it or change what it works like. Delete once nobody has it. */
export function EmployeeTypeRow({ id, name, worksLike, count, own }: { id: number; name: string; worksLike: PersonType; count: number; own: Own }) {
  const [state, action, saving] = useActionState(saveEmployeeType, null);
  const [deleted, remove, deleting] = useActionState(deleteEmployeeType, null);
  const [like, setLike] = useState(worksLike);
  return (
    <li className="py-3">
      <form action={action} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="id" value={id} />
        <label className="block min-w-0 flex-1 text-sm sm:max-w-xs">
          <span className="label">Name</span>
          <input name="name" defaultValue={name} maxLength={40} required className="input w-full" />
        </label>
        <label className="block text-sm">
          <span className="label">Works Like</span>
          <WorksLikeSelect value={like} onChange={setLike} label={`What ${name} works like`} />
        </label>
        <button className="btn-secondary" disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </button>
        {count === 0 && (
          <button
            formAction={remove}
            className="btn-secondary text-red-700"
            disabled={deleting}
            onClick={(e) => {
              if (!confirm(`Delete the ${name} employee type? This can't be undone.`)) e.preventDefault();
            }}
          >
            {deleting ? "Deleting…" : "Delete"}
          </button>
        )}
        <div className="basis-full">
          <OwnRules own={own} like={like} name={name} />
        </div>
      </form>
      <p className="mt-1 text-xs text-slate-500">
        {count === 1 ? "1 person" : `${count} people`}. {detail(like)}
        {like !== worksLike && count > 0 && ` Saving changes this for ${count === 1 ? "them" : `all ${count}`}.`}
      </p>
      <Message state={deleted ?? state} />
    </li>
  );
}

/** Add Employee Type: a name and what it works like. */
export function AddEmployeeType() {
  const [state, action, saving] = useActionState(addEmployeeType, null);
  const [like, setLike] = useState<PersonType>("student");
  return (
    <div className="space-y-2">
      <h3 className="font-semibold">Add Employee Type</h3>
      <form key={state?.ok ?? "add"} action={action} className="flex flex-wrap items-end gap-2">
        <label className="block min-w-0 flex-1 text-sm sm:max-w-xs">
          <span className="label">Name</span>
          <input name="name" maxLength={40} required className="input w-full" placeholder="Graduate Assistant" />
        </label>
        <label className="block text-sm">
          <span className="label">Works Like</span>
          <WorksLikeSelect value={like} onChange={setLike} label="What the new employee type works like" />
        </label>
        <button className="btn-primary" disabled={saving}>
          {saving ? "Adding…" : "Add Employee Type"}
        </button>
        <div className="basis-full">
          <OwnRules like={like} name="the new employee type" />
        </div>
      </form>
      <p className="text-xs text-slate-500">{detail(like)}</p>
      <Message state={state} />
    </div>
  );
}
