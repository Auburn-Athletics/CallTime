"use client";

import Link from "next/link";
import { features } from "@/lib/features";
import { useActionState, useEffect, useRef, useState } from "react";
import { approveLeave, approvePickup, declinePickup, denyLeave } from "@/app/actions";
import { approveSwap, declineSwap } from "@/app/swap-actions";
import { dismissPublishRequest } from "@/app/schedule/tools-actions";
import { Avatar } from "@/components/ui";
import { celebrate } from "./celebrate";
import { toast, useActionDone } from "./toaster";
import { useRouter } from "next/navigation";
import type { AdminRequests } from "@/lib/data";
import { formatDay, formatHours, formatShortDay, formatTime } from "@/lib/time";

type Which = "releases" | "open" | "leave" | "swaps" | "publish";

const name = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`;
const when = (local: string) => `${formatShortDay(local)} at ${formatTime(local)}`;
const shiftTimes = (s: { startsAt: string; endsAt: string }) => `${formatDay(s.startsAt)} · ${formatTime(s.startsAt)} – ${formatTime(s.endsAt)}`;
const leaveDays = (l: { startDay: string; endDay: string }) => {
  const n = Math.round((Date.parse(`${l.endDay}T00:00:00Z`) - Date.parse(`${l.startDay}T00:00:00Z`)) / 86_400_000) + 1;
  const range =
    l.startDay === l.endDay
      ? formatDay(`${l.startDay} 00:00:00`)
      : `${formatShortDay(`${l.startDay} 00:00:00`)} – ${formatShortDay(`${l.endDay} 00:00:00`)}`;
  return `${range} · ${n} ${n === 1 ? "day" : "days"}`;
};

/**
 * Shift releases, open shift requests and leave requests as buttons in the
 * header bar of an administrator's dashboard (Jake, 2026-10-15). Each shows
 * how many are waiting and opens a pop-up to approve them. Open shift
 * requests only appear when someone has asked for one.
 */
export type RequestLink = { label: string; count: number; href: string };

export function HeaderRequests({
  data,
  kinds = { shifts: true, leave: true },
  links = [],
}: {
  data: AdminRequests;
  kinds?: { shifts: boolean; leave: boolean };
  links?: RequestLink[];
}) {
  const [which, setWhich] = useState<Which | null>(null);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menu]);
  const waitingPickups = data.releases.filter((r) => r.requests.length).length;
  // An approval or decline closes the pop-up; the toast says what happened (Nov 27 list, Jake).
  const done = () => setWhich(null);
  // One Requests button with a menu instead of a pill per kind (look upgrade, Jake 2026-11-05).
  const items: { id: Which; label: string; count: number; waiting: boolean }[] = [
    ...(kinds.shifts ? [{ id: "releases" as const, label: "Shift Releases", count: data.releases.length, waiting: waitingPickups > 0 }] : []),
    ...(data.open.length > 0 ? [{ id: "open" as const, label: "Open Shift Requests", count: data.open.length, waiting: true }] : []),
    // Always listed, like Shift Releases, so an accepted swap waiting on approval is easy to find (Nov 27 list, Jake).
    ...(kinds.shifts && features().swaps
      ? [{ id: "swaps" as const, label: "Shift Swaps", count: data.swaps.length, waiting: data.swaps.length > 0 }]
      : []),
    // A scheduler's "ready to publish" request (Nov 30 list, Jake): only listed while one is waiting.
    ...(data.publish.length > 0 ? [{ id: "publish" as const, label: "Ready to Publish", count: data.publish.length, waiting: true }] : []),
    ...(kinds.leave ? [{ id: "leave" as const, label: "Leave Requests", count: data.leave.length, waiting: data.leave.length > 0 }] : []),
  ];
  const total = items.reduce((n, i) => n + i.count, 0) + links.reduce((n, l) => n + l.count, 0);
  return (
    <>
      <div ref={menuRef} className="relative">
        <HeaderButton
          label="Requests"
          count={total}
          alert={items.some((i) => i.waiting) || links.length > 0}
          onClick={() => setMenu((m) => !m)}
          expanded={menu}
        >
          <path d="M3.5 10.5 5.6 4.6A1.5 1.5 0 0 1 7 3.5h6a1.5 1.5 0 0 1 1.4 1.1l2.1 5.9V15a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 15z" />
          <path d="M3.5 10.5h4l1 2h3l1-2h4" />
        </HeaderButton>
        {menu && (
          <ul className="pop-in absolute right-0 z-40 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-1.5 text-sm text-slate-800 shadow-lg">
            {items.map((i) => (
              <li key={i.id}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left hover:bg-slate-100"
                  onClick={() => {
                    setMenu(false);
                    setWhich(i.id);
                  }}
                >
                  <span className={`tally ${i.waiting ? "tally-wait" : "tally-off"} !text-sm !font-medium`}>{i.label}</span>
                  <span className="time text-slate-600">{i.count} ›</span>
                </button>
              </li>
            ))}
            {links.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  onClick={() => setMenu(false)}
                  className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left hover:bg-slate-100"
                >
                  <span className="tally tally-wait !text-sm !font-medium">{l.label}</span>
                  <span className="time text-slate-600">{l.count} ›</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      <RequestsDialog which={which} onClose={() => setWhich(null)}>
        {which === "releases" && <Releases releases={data.releases} done={done} />}
        {which === "open" && <OpenRequests requests={data.open} done={done} />}
        {which === "leave" && <LeaveRequests leave={data.leave} done={done} />}
        {which === "swaps" && <Swaps swaps={data.swaps} done={done} />}
        {which === "publish" && <ReadyToPublish requests={data.publish} done={done} />}
      </RequestsDialog>
    </>
  );
}

/** A pill in the header bar; on phones just the icon and count. Colored opposite to what it sits on (.bar-pill in globals.css). */
function HeaderButton({
  label,
  count,
  alert,
  onClick,
  expanded,
  children,
}: {
  label: string;
  count: number;
  alert: boolean;
  onClick: () => void;
  expanded?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup={expanded === undefined ? "dialog" : "menu"}
      aria-expanded={expanded}
      title={label}
      className="bar-pill relative flex items-center gap-1.5 rounded-full px-2.5 py-2 text-sm font-semibold shadow-sm sm:px-3 sm:py-1.5"
    >
      <svg
        viewBox="0 0 20 20"
        className="h-5 w-5 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        {children}
      </svg>
      <span className="sr-only whitespace-nowrap lg:not-sr-only">{label}</span>
      <span
        className={`absolute -top-1.5 -right-1.5 min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-semibold lg:static ${
          alert ? "bg-red-600 text-white" : "bg-current/15"
        } ${count ? "" : "hidden lg:inline"}`}
      >
        {count > 99 ? "99+" : count}
      </span>
      <span className="sr-only"> waiting</span>
    </button>
  );
}

const TITLES: Record<Which, { title: string; intro: string }> = {
  releases: { title: "Shift releases", intro: "Shifts employees have released. Approve a coworker who picked one up to move it to them." },
  open: { title: "Open shift requests", intro: "Employees asking to work an open shift." },
  leave: { title: "Leave requests", intro: "Time off waiting for a decision." },
  publish: { title: "Ready to publish", intro: "Full-time staff who finished a stretch of schedule and asked you to publish it." },
  swaps: { title: "Shift swaps", intro: "Trades both employees agreed to. Approve one to switch who works each shift." },
};

function RequestsDialog({ which, onClose, children }: { which: Which | null; onClose: () => void; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [shown, setShown] = useState<Which | null>(null);
  useEffect(() => {
    if (which) {
      setShown(which);
      if (!dialog.current?.open) dialog.current?.showModal();
    } else if (dialog.current?.open) dialog.current.close();
  }, [which]);
  const copy = shown && TITLES[shown];
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog
    <dialog
      ref={dialog}
      aria-label={copy?.title}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      className="m-auto max-h-[min(44rem,calc(100dvh-2rem))] w-[min(36rem,calc(100vw-1.5rem))] rounded-xl p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/40"
    >
      {copy && (
        <div className="p-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">{copy.title}</h2>
              <p className="text-sm text-slate-500">{copy.intro}</p>
            </div>
            <button type="button" onClick={() => dialog.current?.close()} className="btn-secondary btn-sm">
              Close
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

function Message({ state }: { state: { ok?: string; error?: string } | null }) {
  if (state?.ok)
    return (
      <p className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
        {state.ok}
      </p>
    );
  if (state?.error)
    return (
      <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
        {state.error}
      </p>
    );
  return null;
}

const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">{children}</p>
);

/** Approve and Decline for one pickup request, sharing the list's message. */
function PickupButtons({
  id,
  approve,
  decline,
  pending,
}: {
  id: number;
  approve: (f: FormData) => void;
  decline: (f: FormData) => void;
  pending: boolean;
}) {
  return (
    <div className="flex shrink-0 gap-2">
      <form action={decline}>
        <input type="hidden" name="id" value={id} />
        <button className="btn-secondary btn-sm" disabled={pending}>
          Decline
        </button>
      </form>
      <form action={approve}>
        <input type="hidden" name="id" value={id} />
        <button className="btn-primary btn-sm" disabled={pending}>
          Approve
        </button>
      </form>
    </div>
  );
}

/** A green check when an approval goes through (Jake, 2026-11-02). */
function useCheckOnApprove(state: { ok?: string } | null) {
  useEffect(() => {
    if (state?.ok) celebrate("check");
  }, [state]);
}

function usePickupActions(done: () => void) {
  const [approved, approve, approving] = useActionState(approvePickup, null);
  useCheckOnApprove(approved);
  useActionDone(approved, { onOk: done });
  const [declined, decline, declining] = useActionState(declinePickup, null);
  useActionDone(declined, { onOk: done });
  // Whichever was used last decides the message.
  const [last, setLast] = useState<"approve" | "decline" | null>(null);
  return {
    state: last === "approve" ? approved : last === "decline" ? declined : null,
    approve: (f: FormData) => (setLast("approve"), approve(f)),
    decline: (f: FormData) => (setLast("decline"), decline(f)),
    pending: approving || declining,
  };
}

function Releases({ releases, done }: { releases: AdminRequests["releases"]; done: () => void }) {
  const { state, approve, decline, pending } = usePickupActions(done);
  return (
    <>
      <Message state={state} />
      {releases.length === 0 ? (
        <Empty>No released shifts right now.</Empty>
      ) : (
        <ul className="space-y-3">
          {releases.map((r) => (
            <li key={r.shiftId} className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-start gap-3">
                <Avatar person={r.by} size={40} />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-semibold">{name(r.by)}</p>
                  <p className="text-slate-700">
                    {r.positionName} ·{" "}
                    <Link href={`/events/${r.eventId}`} className="hover:underline">
                      {r.title}
                    </Link>
                  </p>
                  <p className="text-slate-600">{shiftTimes(r)}</p>
                  <p className="mt-0.5 text-xs text-violet-800">Released {when(r.releasedAt)}</p>
                  {r.note && <p className="mt-1 text-xs text-slate-600">&ldquo;{r.note}&rdquo;</p>}
                </div>
              </div>
              {r.requests.length ? (
                <ul className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                  {r.requests.map((q) => (
                    <li key={q.id} className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar person={q.person} size={36} />
                        <div className="min-w-0 text-sm">
                          <p className="font-medium">{name(q.person)}</p>
                          <p className="text-xs text-slate-500">
                            Picked up {when(q.createdAt)}
                            {q.hoursLeft !== undefined &&
                              features().hourLimits &&
                              ` · ${q.hoursLeft == null ? "No hour limit" : `${formatHours(q.hoursLeft)} hrs left that week`}`}
                          </p>
                        </div>
                      </div>
                      <PickupButtons id={q.id} approve={approve} decline={decline} pending={pending} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500">No one has picked it up yet.</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function OpenRequests({ requests, done }: { requests: AdminRequests["open"]; done: () => void }) {
  const { state, approve, decline, pending } = usePickupActions(done);
  return (
    <>
      <Message state={state} />
      {requests.length === 0 ? (
        <Empty>No open shift requests right now.</Empty>
      ) : (
        <ul className="space-y-3">
          {requests.map((q) => (
            <li key={q.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 p-4">
              <div className="flex min-w-0 items-start gap-3">
                <Avatar person={q.person} size={40} />
                <div className="min-w-0 text-sm">
                  <p className="font-semibold">{name(q.person)}</p>
                  <p className="text-slate-700">
                    {q.positionName} ·{" "}
                    <Link href={`/events/${q.eventId}`} className="hover:underline">
                      {q.title}
                    </Link>
                  </p>
                  <p className="text-slate-600">{shiftTimes(q)}</p>
                  <p className="mt-0.5 text-xs text-sky-800">
                    {q.spots} open {q.spots === 1 ? "spot" : "spots"} · Requested {when(q.createdAt)}
                  </p>
                </div>
              </div>
              <PickupButtons id={q.id} approve={approve} decline={decline} pending={pending} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Swaps({ swaps, done }: { swaps: AdminRequests["swaps"]; done: () => void }) {
  const [approved, approve, approving] = useActionState(approveSwap, null);
  useCheckOnApprove(approved);
  useActionDone(approved, { onOk: done });
  const [declined, decline, declining] = useActionState(declineSwap, null);
  useActionDone(declined, { onOk: done });
  const [last, setLast] = useState<"approve" | "decline" | null>(null);
  const side = (p: AdminRequests["swaps"][number]["requester"], s: AdminRequests["swaps"][number]["from"]) => (
    <div className="flex min-w-0 items-start gap-2.5">
      <Avatar person={p} size={36} />
      <div className="min-w-0 text-sm">
        <p className="font-semibold">{name(p)} gives up</p>
        <p className="text-slate-700">
          {s.positionName} ·{" "}
          <Link href={`/events/${s.eventId}`} className="hover:underline">
            {s.title}
          </Link>
        </p>
        <p className="text-slate-600">{shiftTimes(s)}</p>
      </div>
    </div>
  );
  return (
    <>
      <Message state={last === "approve" ? approved : last === "decline" ? declined : null} />
      {swaps.length === 0 ? (
        <Empty>No shift swaps waiting. Swaps show here once the coworker accepts.</Empty>
      ) : (
        <ul className="space-y-3">
          {swaps.map((s) => (
            <li key={s.id} className="rounded-xl border border-slate-200 p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                {side(s.requester, s.from)}
                {side(s.partner, s.to)}
              </div>
              {s.note && <p className="mt-2 text-xs text-slate-600">&ldquo;{s.note}&rdquo;</p>}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <p className="text-xs text-slate-500">
                  Asked {when(s.createdAt)}. Both agreed.
                  {s.problem && <span className="mt-1 block font-medium text-amber-800">Can&rsquo;t trade as it stands: {s.problem}</span>}
                </p>
                <div className="flex gap-2">
                  <form action={(f) => (setLast("decline"), decline(f))}>
                    <input type="hidden" name="id" value={s.id} />
                    <button className="btn-secondary btn-sm" disabled={approving || declining}>
                      Decline
                    </button>
                  </form>
                  <form action={(f) => (setLast("approve"), approve(f))}>
                    <input type="hidden" name="id" value={s.id} />
                    <button
                      className="btn-primary btn-sm"
                      disabled={approving || declining || !!s.problem}
                      title={s.problem ? `Can't approve: ${s.problem}. Decline it, or ask them to pick another trade.` : undefined}
                    >
                      Approve
                    </button>
                  </form>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function LeaveRequests({ leave, done }: { leave: AdminRequests["leave"]; done: () => void }) {
  const router = useRouter();
  // Approve and Decline close the pop-up, refresh the lists and confirm (Nov 27 list, Jake).
  const finish = (text: string) => {
    toast(text);
    router.refresh();
    done();
  };
  return leave.length === 0 ? (
    <Empty>No leave requests waiting.</Empty>
  ) : (
    <ul className="space-y-3">
      {leave.map((l) => (
        <li key={l.id} className="rounded-xl border border-slate-200 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <Avatar person={l.person} size={40} />
              <div className="min-w-0 text-sm">
                <p className="font-semibold">{name(l.person)}</p>
                <p className="text-slate-700">{leaveDays(l)}</p>
                {l.notes && <p className="mt-1 whitespace-pre-line text-slate-600">{l.notes}</p>}
                <p className="mt-0.5 text-xs text-slate-500">Requested {when(l.createdAt)}</p>
              </div>
            </div>
            <div className="flex shrink-0 gap-2">
              <form
                action={async (f) => {
                  await denyLeave(f);
                  finish(`Declined ${name(l.person)}'s leave.`);
                }}
              >
                <input type="hidden" name="id" value={l.id} />
                <button className="btn-secondary btn-sm">Decline</button>
              </form>
              <form
                action={async (f) => {
                  await approveLeave(f);
                  celebrate("check");
                  finish(`Approved ${name(l.person)}'s leave.`);
                }}
              >
                <input type="hidden" name="id" value={l.id} />
                <button className="btn-primary btn-sm">Approve</button>
              </form>
            </div>
          </div>
          {l.shifts.length ? (
            <div className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <p className="font-medium">
                Scheduled for {l.shifts.length} {l.shifts.length === 1 ? "shift" : "shifts"} during this leave
              </p>
              <ul className="text-xs">
                {l.shifts.map((s, i) => (
                  <li key={i}>
                    <Link href={`/events/${s.eventId}`} className="hover:underline">
                      {formatShortDay(s.startsAt)} {formatTime(s.startsAt)} · {s.title} · {s.positionName}
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-xs">Approving doesn&rsquo;t take them off these shifts.</p>
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-500">Not scheduled for any shifts during this leave.</p>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Schedulers asking for a stretch of schedule to be published: open it on the Schedule, or dismiss the request. */
function ReadyToPublish({ requests, done }: { requests: AdminRequests["publish"]; done: () => void }) {
  const [dismissed, dismiss, pending] = useActionState(dismissPublishRequest, null);
  useActionDone(dismissed, { onOk: done });
  const range = (r: AdminRequests["publish"][number]) =>
    r.fromDay === r.toDay
      ? formatShortDay(`${r.fromDay} 00:00:00`)
      : `${formatShortDay(`${r.fromDay} 00:00:00`)} – ${formatShortDay(`${r.toDay} 00:00:00`)}`;
  return (
    <>
      <Message state={dismissed} />
      {requests.length === 0 ? (
        <Empty>Nothing is waiting to be published.</Empty>
      ) : (
        <ul className="space-y-3">
          {requests.map((r) => (
            <li key={r.id} className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-start gap-3">
                <Avatar person={r.person} size={36} />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-semibold">{name(r.person)} is ready to publish</p>
                  <p className="text-slate-700">
                    {range(r)} · {r.shifts} unpublished {r.shifts === 1 ? "shift" : "shifts"}
                  </p>
                  {r.note && <p className="mt-1 text-xs text-slate-600">&ldquo;{r.note}&rdquo;</p>}
                  <p className="mt-1 text-xs text-slate-500">Asked {when(r.createdAt)}.</p>
                </div>
              </div>
              <div className="mt-3 flex justify-end gap-2 border-t border-slate-100 pt-3">
                <form action={dismiss}>
                  <input type="hidden" name="id" value={r.id} />
                  <button className="btn-secondary btn-sm" disabled={pending}>
                    Dismiss
                  </button>
                </form>
                <Link href={`/schedule?view=week&date=${r.fromDay}&publish=${r.fromDay}_${r.toDay}`} className="btn-primary btn-sm">
                  Review and Publish
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
