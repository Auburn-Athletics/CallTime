"use client";

import { startTransition, useActionState, useState } from "react";
import { Avatar, Tally } from "@/components/ui";
import { showColor } from "@/lib/show-colors";
import type { Role } from "@/db/schema";
import type { CustomRole } from "@/lib/role-powers";
import { savePermissions } from "./role-actions";

type Person = {
  id: number;
  firstName: string;
  lastName: string;
  photoVersion: string | null;
  role: Role;
  /** A role the department added (Admin settings › Roles), built on `role`. */
  customRoleId?: number | null;
  active: boolean;
  showTypeIds: number[];
  positionIds: number[];
};
type ShowType = { id: number; name: string; color: string };
type Position = { id: number; name: string };

const ROLES: { value: Role; label: string }[] = [
  { value: "employee", label: "Employee" },
  { value: "scheduler", label: "Full-Time Staff" },
  { value: "admin", label: "Administrator" },
];
/** The role someone picks or has: a built-in role, or "custom:<id>" for one the department added. */
const roleValue = (p: Pick<Person, "role" | "customRoleId">, roles: CustomRole[]) =>
  p.customRoleId != null && p.role !== "admin" && roles.some((r) => r.id === p.customRoleId && r.base === p.role)
    ? `custom:${p.customRoleId}`
    : p.role;
const roleLabel = (value: string, roles: CustomRole[]) =>
  value.startsWith("custom:") ? (roles.find((r) => `custom:${r.id}` === value)?.name ?? "") : (ROLES.find((r) => r.value === value)?.label ?? "");
const baseOf = (value: string, roles: CustomRole[]): Role =>
  value.startsWith("custom:") ? (roles.find((r) => `custom:${r.id}` === value)?.base ?? "employee") : (value as Role);

const BADGE: Record<Role, string> = {
  employee: "bg-slate-100 text-slate-700",
  scheduler: "bg-sky-100 text-sky-800",
  admin: "bg-amber-100 text-amber-900",
};

/** How many people Permissions lists at a time (Jake, 2026-10-15). */
const PAGE_SIZE = 20;

/** Everyone on staff with their role, 20 at a time; tap a person to change it. */
export function PermissionsList({
  meId,
  people,
  showTypes,
  positions,
  roles = [],
}: {
  meId: number;
  people: Person[];
  showTypes: ShowType[];
  positions: Position[];
  roles?: CustomRole[];
}) {
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const q = query.trim().toLowerCase();
  const matching = people.filter((p) => (!role || roleValue(p, roles) === role) && (!q || `${p.firstName} ${p.lastName}`.toLowerCase().includes(q)));
  const pages = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
  const at = Math.min(page, pages - 1);
  const shown = matching.slice(at * PAGE_SIZE, (at + 1) * PAGE_SIZE);
  const pager = matching.length > PAGE_SIZE && (
    <Pager
      first={at * PAGE_SIZE + 1}
      last={at * PAGE_SIZE + shown.length}
      total={matching.length}
      onPrev={at > 0 ? () => setPage(at - 1) : undefined}
      onNext={at < pages - 1 ? () => setPage(at + 1) : undefined}
    />
  );
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(0);
          }}
          placeholder="Search staff"
          aria-label="Search staff"
          className="input max-w-xs flex-1"
        />
        <select
          value={role}
          onChange={(e) => {
            setRole(e.target.value);
            setPage(0);
          }}
          aria-label="Filter by role"
          className="input w-auto"
        >
          <option value="">All roles</option>
          {ROLES.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}s
            </option>
          ))}
          {roles.map((r) => (
            <option key={r.id} value={`custom:${r.id}`}>
              {r.name}
            </option>
          ))}
        </select>
      </div>
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {shown.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => setOpenId(openId === p.id ? null : p.id)}
              aria-expanded={openId === p.id}
              className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-slate-50"
            >
              <Avatar person={p} size={36} />
              <span className="min-w-0 flex-1">
                <span className={`block truncate font-medium ${p.active ? "" : "text-slate-500 line-through"}`}>
                  {p.lastName}, {p.firstName}
                  {p.id === meId && <span className="ml-1 text-xs font-normal text-slate-500">(you)</span>}
                </span>
                {p.role === "scheduler" && (
                  <span className="block truncate text-xs text-slate-500">
                    {[...showTypes.filter((t) => p.showTypeIds.includes(t.id)), ...positions.filter((x) => p.positionIds.includes(x.id))]
                      .map((x) => x.name)
                      .join(" · ")}
                  </span>
                )}
              </span>
              {!p.active && (
                <Tally tone="off" pill>
                  Disabled
                </Tally>
              )}
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${BADGE[p.role]}`}>{roleLabel(roleValue(p, roles), roles)}</span>
              <svg
                viewBox="0 0 20 20"
                className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${openId === p.id ? "rotate-180" : ""}`}
                fill="currentColor"
                aria-hidden
              >
                <path d="M5 8l5 5 5-5z" />
              </svg>
            </button>
            {openId === p.id && (
              <PermissionForm key={p.id} person={p} isMe={p.id === meId} showTypes={showTypes} positions={positions} roles={roles} />
            )}
          </li>
        ))}
        {!shown.length && <li className="p-4 text-center text-sm text-slate-500">No one matches.</li>}
      </ul>
      {pager}
    </div>
  );
}

/** "21–40 of 87" with arrows to the previous and next 20. */
export function Pager({
  first,
  last,
  total,
  onPrev,
  onNext,
}: {
  first: number;
  last: number;
  total: number;
  onPrev?: () => void;
  onNext?: () => void;
}) {
  const arrow = (dir: "prev" | "next", onClick?: () => void) => (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      aria-label={dir === "prev" ? "Previous page" : "Next page"}
      className="btn-secondary px-3 disabled:opacity-40"
    >
      <svg
        viewBox="0 0 20 20"
        className="h-5 w-5"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d={dir === "prev" ? "M12 5l-5 5 5 5" : "M8 5l5 5-5 5"} />
      </svg>
    </button>
  );
  return (
    <div className="mt-3 flex items-center justify-end gap-2 text-sm text-slate-600">
      <span aria-live="polite">
        {first}–{last} of {total}
      </span>
      {arrow("prev", onPrev)}
      {arrow("next", onNext)}
    </div>
  );
}

/**
 * One person's role, the show types and positions they schedule (schedulers),
 * and whether their account is on. Also on each staff profile, where the
 * account switch lives in Admin actions instead (`withAccount` false).
 */
export function PermissionForm({
  person,
  isMe,
  showTypes,
  positions,
  withAccount = true,
  roles = [],
}: {
  person: Person;
  isMe: boolean;
  showTypes: ShowType[];
  positions: Position[];
  withAccount?: boolean;
  roles?: CustomRole[];
}) {
  const [state, action, saving] = useActionState(savePermissions, null);
  const [picked, setPicked] = useState(roleValue(person, roles));
  const role = baseOf(picked, roles);
  const choices = [
    ...ROLES.map((r) => ({ value: r.value as string, label: r.label })),
    ...roles.map((r) => ({ value: `custom:${r.id}`, label: r.name })),
  ];
  return (
    <form
      // Submitted by hand so React doesn't reset the form afterwards, which would put the role and checkboxes back.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className={withAccount ? "space-y-4 border-t border-slate-100 bg-slate-50/60 px-3 py-4 sm:px-16" : "space-y-4 p-4"}
    >
      <input type="hidden" name="personId" value={person.id} />
      <fieldset>
        <legend className="label">Role</legend>
        <div className="flex flex-wrap gap-2">
          {choices.map((r) => (
            <label
              key={r.value}
              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${picked === r.value ? "border-brand bg-white font-medium" : "border-slate-200 bg-white"}`}
            >
              <input type="radio" name="role" value={r.value} checked={picked === r.value} onChange={() => setPicked(r.value)} />
              {r.label}
            </label>
          ))}
        </div>
      </fieldset>

      {role === "scheduler" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <fieldset>
            <legend className="label">Schedules these show types (all positions)</legend>
            <div className="space-y-1">
              {showTypes.map((t) => (
                <label key={t.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="showTypeIds" value={t.id} defaultChecked={person.showTypeIds.includes(t.id)} />
                  <span className={`h-2.5 w-2.5 rounded-full ${showColor(t.color).dot}`} aria-hidden />
                  {t.name}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="label">And these positions (any show type)</legend>
            {/* Two columns, in order down the first column, then the second. */}
            <div className="columns-2 gap-4">
              {positions.map((x) => (
                <label key={x.id} className="mb-1 flex break-inside-avoid items-center gap-2 text-sm">
                  <input type="checkbox" name="positionIds" value={x.id} defaultChecked={person.positionIds.includes(x.id)} />
                  {x.name}
                </label>
              ))}
            </div>
          </fieldset>
          <p className="text-xs text-slate-500 sm:col-span-2">
            They can add games and pick crew for anything checked here.{" "}
            {picked.startsWith("custom:")
              ? "Their role also lets them do the administrator jobs picked for it in Roles."
              : "Only administrators publish, approve time and approve leave."}
          </p>
        </div>
      )}

      {withAccount ? (
        <>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="active" defaultChecked={person.active} disabled={isMe} />
            Account enabled {isMe && <span className="text-xs text-slate-500">(you can&rsquo;t disable yourself)</span>}
          </label>
          {isMe && <input type="hidden" name="active" value="on" />}
        </>
      ) : (
        person.active && <input type="hidden" name="active" value="on" />
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </button>
        {state?.error && (
          <p className="text-sm text-red-700" role="alert">
            {state.error}
          </p>
        )}
        {state?.ok && (
          <p className="text-sm text-emerald-700" role="status">
            {state.ok}
          </p>
        )}
      </div>
    </form>
  );
}
