"use client";

import { useActionState, useState } from "react";
import { POWERS, powersLabel, type CustomRole, type Power } from "@/lib/role-powers";
import { addRole, deleteRole, saveRole } from "./role-actions";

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

const BUILT_IN = [
  { name: "Employee", detail: "Updates their profile, views their schedule, and sets their availability." },
  {
    name: "Full-Time Staff",
    detail:
      "Everything an employee can, plus adding games and picking crew for the show types and positions you pick, and approving releases, pickups and swaps there. Clocks in for Office Hours and training.",
  },
  {
    name: "Administrator",
    detail:
      "Full rights to everything: publishing, the time clock and timesheets, leave approval, positions and show types, payroll, reports, staff, and accounts.",
  },
];

/** The fields for a role: its name, what it starts from, and (on Scheduler) the administrator jobs it may do. */
function RoleFields({ role }: { role?: CustomRole }) {
  const [base, setBase] = useState<"employee" | "scheduler">(role?.base ?? "scheduler");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="block min-w-0 flex-1 text-sm sm:max-w-xs">
          <span className="label">Name</span>
          <input name="name" defaultValue={role?.name ?? ""} maxLength={40} required className="input w-full" placeholder="Crew Chief" />
        </label>
        <label className="block text-sm">
          <span className="label">Starts From</span>
          <select name="base" value={base} onChange={(e) => setBase(e.target.value as "employee" | "scheduler")} className="input w-auto">
            <option value="employee">Employee</option>
            <option value="scheduler">Full-Time Staff</option>
          </select>
        </label>
      </div>
      {base === "scheduler" ? (
        <fieldset>
          <legend className="label">Also Lets Them</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {POWERS.map((p) => (
              <label key={p.id} className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-2.5 text-sm">
                <input type="checkbox" name="powers" value={p.id} defaultChecked={role?.powers.includes(p.id as Power)} className="mt-0.5" />
                <span>
                  <span className="block font-medium">{p.label}</span>
                  <span className="block text-xs text-slate-500">{p.detail}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <p className="text-xs text-slate-500">A new name for an employee. It works just like Employee.</p>
      )}
    </div>
  );
}

function RoleRow({ role, count }: { role: CustomRole; count: number }) {
  const [editing, setEditing] = useState(false);
  const [state, action, saving] = useActionState(saveRole, null);
  const [deleted, remove, deleting] = useActionState(deleteRole, null);
  return (
    <li className="rounded-lg bg-slate-50 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">{role.name}</p>
          <p className="text-sm text-slate-600">
            Starts from {role.base === "scheduler" ? "Full-Time Staff" : "Employee"}
            {role.base === "scheduler" && <>. {powersLabel(role.powers)}</>}. {count === 1 ? "1 person" : `${count} people`}.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" onClick={() => setEditing(!editing)} aria-expanded={editing}>
            {editing ? "Close" : "Edit"}
          </button>
          <form action={remove}>
            <input type="hidden" name="id" value={role.id} />
            <button
              className="btn-secondary text-red-700"
              disabled={deleting}
              onClick={(e) => {
                const who = count
                  ? ` ${count === 1 ? "The 1 person" : `The ${count} people`} who have it become ${role.base === "scheduler" ? "Full-Time Staff" : "Employees"}.`
                  : "";
                if (!confirm(`Delete the ${role.name} role?${who}`)) e.preventDefault();
              }}
            >
              {deleting ? "Deleting…" : "Delete"}
            </button>
          </form>
        </div>
      </div>
      {editing && (
        <form action={action} className="mt-3 space-y-3 border-t border-slate-200 pt-3">
          <input type="hidden" name="id" value={role.id} />
          <RoleFields role={role} />
          <button className="btn-primary" disabled={saving}>
            {saving ? "Saving…" : "Save Role"}
          </button>
        </form>
      )}
      <div className="mt-2">
        <Message state={deleted ?? state} />
      </div>
    </li>
  );
}

/** Admin settings › Scheduling › Roles (Jake, 2026-10-21): the built-in roles, the department's own, and Add Role. */
export function RolesCard({ roles, counts }: { roles: CustomRole[]; counts: Record<number, number> }) {
  const [adding, setAdding] = useState(false);
  const [state, action, saving] = useActionState(addRole, null);
  return (
    <div className="space-y-4">
      <dl className="grid gap-2 text-sm sm:grid-cols-3">
        {BUILT_IN.map((r) => (
          <div key={r.name} className="rounded-lg bg-slate-50 p-3">
            <dt className="font-semibold">{r.name}</dt>
            <dd className="text-slate-600">{r.detail}</dd>
          </div>
        ))}
      </dl>
      {roles.length > 0 && (
        <ul className="space-y-2">
          {roles.map((r) => (
            <RoleRow key={r.id} role={r} count={counts[r.id] ?? 0} />
          ))}
        </ul>
      )}
      {adding ? (
        <form
          key={state?.ok ?? "add"}
          action={async (form) => {
            await action(form);
          }}
          className="space-y-3 rounded-lg border border-slate-200 p-3"
        >
          <h3 className="font-semibold">Add Role</h3>
          <RoleFields />
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" disabled={saving}>
              {saving ? "Adding…" : "Add Role"}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn-primary" onClick={() => setAdding(true)}>
          Add Role
        </button>
      )}
      <Message state={state} />
    </div>
  );
}
