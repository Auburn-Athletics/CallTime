"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { removePersonCert, saveCertification, savePersonCert } from "@/app/staff/certifications/actions";
import { ConfirmButton } from "@/components/confirm-button";
import { certDate, certStatus, expiresFrom, lastsLabel, STATUS_STYLE, statusText, VALID_MONTHS, type CertStatus } from "@/lib/cert-rules";
import { XIcon } from "@/components/ui";

type Result = { error?: string; ok?: string } | null;
type CertType = { id: number; name: string; validMonths: number | null; positionIds?: number[] };
export type PersonCert = {
  id: number;
  certificationId: number;
  name: string;
  validMonths: number | null;
  earnedOn: string | null;
  expiresOn: string | null;
  note: string | null;
  proofName: string | null;
};

const long = certDate;

export function StatusPill({ status, expiresOn, day }: { status: CertStatus; expiresOn: string | null; day: string }) {
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${STATUS_STYLE[status]}`}>
      {statusText(status, expiresOn, day)}
    </span>
  );
}

/** A button that opens a pop-up; the form inside closes it when it saves. */
export function DialogButton({
  label,
  className,
  title,
  children,
}: {
  label: React.ReactNode;
  className: string;
  title: string;
  children: (close: () => void) => React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [round, setRound] = useState(0);
  const close = () => dialog.current?.close();
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => {
          setRound((r) => r + 1);
          setTimeout(() => dialog.current?.showModal());
        }}
      >
        {label}
      </button>
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog */}
      <dialog
        ref={dialog}
        aria-label={title}
        onClick={(e) => e.target === dialog.current && close()}
        className="m-auto w-[min(34rem,calc(100vw-1.5rem))] rounded-xl p-0 shadow-xl backdrop:bg-black/50"
      >
        <div className="flex max-h-[90vh] flex-col" key={round}>
          <div className="flex items-center justify-between border-b border-slate-100 px-4 sm:px-6 py-4">
            <h2 className="text-lg font-semibold">{title}</h2>
            <button type="button" onClick={close} className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
              <XIcon />
            </button>
          </div>
          {children(close)}
        </div>
      </dialog>
    </>
  );
}

export function Messages({ state }: { state: Result }) {
  return (
    <>
      {state?.error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
          {state.ok}
        </p>
      )}
    </>
  );
}

export function useClosingAction(action: (prev: Result, form: FormData) => Promise<Result>, close: () => void) {
  const [state, run, pending] = useActionState(action, null);
  useEffect(() => {
    if (state?.ok) setTimeout(close, 900);
  }, [state, close]);
  return [state, run, pending] as const;
}

/** Staff › Certifications: Add Certification, or Edit on one: its name, how long it lasts and the positions that need it. */
export function CertificationButton({ cert, positions }: { cert?: CertType; positions: { id: number; name: string }[] }) {
  return (
    <DialogButton
      label={cert ? "Edit" : "Add Certification"}
      className={cert ? "rounded-md px-2 py-1 text-sm font-medium text-brand hover:bg-slate-100" : "btn-primary"}
      title={cert ? `Edit ${cert.name}` : "Add Certification"}
    >
      {(close) => <CertificationForm cert={cert} positions={positions} close={close} />}
    </DialogButton>
  );
}

function CertificationForm({ cert, positions, close }: { cert?: CertType; positions: { id: number; name: string }[]; close: () => void }) {
  const [state, action, pending] = useClosingAction(saveCertification, close);
  const required = new Set(cert?.positionIds ?? []);
  return (
    <form action={action} className="flex min-h-0 flex-col">
      {cert && <input type="hidden" name="id" value={cert.id} />}
      <div className="space-y-4 overflow-y-auto p-4 sm:p-6">
        <label className="block text-sm">
          <span className="label">Name</span>
          <input
            name="name"
            required
            maxLength={80}
            defaultValue={cert?.name}
            className="input"
            placeholder="e.g. FAA Drone License (Part 107)"
            // eslint-disable-next-line jsx-a11y/no-autofocus -- it appears when the person asks for it (opens the box, presses Edit or sends the code), so focus moves to it
            autoFocus
          />
        </label>
        <label className="block text-sm">
          <span className="label">How long it lasts</span>
          <select name="validMonths" defaultValue={cert?.validMonths ?? ""} className="input">
            <option value="">Never expires</option>
            {VALID_MONTHS.map((m) => (
              <option key={m} value={m}>
                {lastsLabel(m)}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-slate-500">
            Used to fill in the expiration date from the day it was earned. You can still change it per person.
          </span>
        </label>
        {positions.length > 0 && (
          <fieldset>
            <legend className="label">Required For</legend>
            <p className="mb-2 text-xs text-slate-500">
              People without a current one aren&apos;t offered these positions: not in the crew picker, open shifts or swaps.
            </p>
            <ul className="grid max-h-56 gap-1 overflow-y-auto rounded-xl border border-slate-200 p-2 sm:grid-cols-2">
              {positions.map((p) => (
                <li key={p.id}>
                  <label className="flex items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-slate-50">
                    <input type="checkbox" name="positionIds" value={p.id} defaultChecked={required.has(p.id)} />
                    {p.name}
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
        <Messages state={state} />
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-4 sm:px-6 py-3">
        <button type="button" className="btn-secondary" onClick={close}>
          Cancel
        </button>
        <button className="btn-primary" disabled={pending || !!state?.ok}>
          {pending ? "Saving…" : cert ? "Save" : "Add Certification"}
        </button>
      </div>
    </form>
  );
}

/** Add or renew one person's certification. */
function PersonCertForm({
  personId,
  types,
  current,
  pick,
  close,
}: {
  personId: number;
  types: CertType[];
  current?: PersonCert;
  pick?: number;
  close: () => void;
}) {
  const [state, action, pending] = useClosingAction(savePersonCert, close);
  const [certId, setCertId] = useState<number | "">(current?.certificationId ?? pick ?? "");
  const [earned, setEarned] = useState(current?.earnedOn ?? "");
  const [expires, setExpires] = useState(current?.expiresOn ?? "");
  const [expiresTouched, setExpiresTouched] = useState(!!current?.expiresOn);
  const type = types.find((t) => t.id === certId);
  const suggested = type?.validMonths && earned ? expiresFrom(earned, type.validMonths) : "";
  return (
    <form action={action} className="flex min-h-0 flex-col">
      <input type="hidden" name="personId" value={personId} />
      <div className="space-y-4 overflow-y-auto p-4 sm:p-6">
        {current ? (
          <input type="hidden" name="certificationId" value={current.certificationId} />
        ) : (
          <label className="block text-sm">
            <span className="label">Certification</span>
            <select name="certificationId" required className="input" value={certId} onChange={(e) => setCertId(Number(e.target.value) || "")}>
              <option value="">Pick one</option>
              {types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="label">Earned on</span>
            <input
              type="date"
              name="earnedOn"
              className="input"
              value={earned}
              onChange={(e) => {
                setEarned(e.target.value);
                if (!expiresTouched) setExpires("");
              }}
            />
          </label>
          <label className="block text-sm">
            <span className="label">Expires on</span>
            <input
              type="date"
              name="expiresOn"
              className="input"
              value={expires || (expiresTouched ? "" : suggested)}
              onChange={(e) => {
                setExpires(e.target.value);
                setExpiresTouched(true);
              }}
            />
            <span className="mt-1 block text-xs text-slate-500">
              {type?.validMonths
                ? `Lasts ${lastsLabel(type.validMonths).toLowerCase()}. Filled in from the earned date.`
                : type
                  ? "Leave blank if it doesn't expire."
                  : ""}
            </span>
          </label>
        </div>
        <label className="block text-sm">
          <span className="label">Note (optional)</span>
          <input name="note" maxLength={300} defaultValue={current?.note ?? ""} className="input" placeholder="Card number, issuer…" />
        </label>
        <label className="block text-sm">
          <span className="label">Photo or PDF (optional)</span>
          <input type="file" name="proof" accept="image/*,application/pdf" className="block w-full text-sm" />
          {current?.proofName && (
            <span className="mt-2 flex items-center gap-2 text-xs text-slate-600">
              <input type="checkbox" name="removeProof" id={`remove-proof-${current.id}`} />
              <label htmlFor={`remove-proof-${current.id}`}>Remove the saved file ({current.proofName})</label>
            </span>
          )}
        </label>
        <Messages state={state} />
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-4 sm:px-6 py-3">
        <button type="button" className="btn-secondary" onClick={close}>
          Cancel
        </button>
        <button className="btn-primary" disabled={pending || !!state?.ok}>
          {pending ? "Saving…" : current ? "Save" : "Add"}
        </button>
      </div>
    </form>
  );
}

/** A person's certifications on their staff page (administrators edit; schedulers and the person see them). */
export function PersonCertifications({
  personId,
  rows,
  types,
  missing,
  day,
  editable,
  mine = false,
}: {
  personId: number;
  rows: PersonCert[];
  types: CertType[];
  missing: { id: number; name: string; positions: string[] }[];
  day: string;
  editable: boolean;
  mine?: boolean;
}) {
  const left = types.filter((t) => !rows.some((r) => r.certificationId === t.id));
  return (
    <section className="card" id="certifications">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 p-4">
        <div>
          <h2 className="font-semibold">{mine ? "My Certifications" : "Certifications"}</h2>
          {mine && <p className="text-xs text-slate-500">To add or renew one, send it to an administrator.</p>}
        </div>
        {editable && left.length > 0 && (
          <DialogButton label="Add" className="text-sm font-medium text-brand hover:underline" title="Add a Certification">
            {(close) => <PersonCertForm personId={personId} types={left} close={close} />}
          </DialogButton>
        )}
      </div>
      {rows.length === 0 && missing.length === 0 ? (
        <p className="p-4 text-sm text-slate-500">None yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100 text-sm">
          {rows.map((r) => {
            const status = certStatus(r.expiresOn, day);
            return (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium">{r.name}</p>
                  <p className="text-xs text-slate-500">
                    {r.expiresOn ? `${status === "expired" ? "Expired" : "Good through"} ${long(r.expiresOn)}` : "Doesn't expire"}
                    {r.earnedOn && ` · Earned ${long(r.earnedOn)}`}
                    {r.note && ` · ${r.note}`}
                  </p>
                  {r.proofName && (
                    <a
                      href={`/staff/certifications/proof/${r.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-medium text-brand hover:underline"
                    >
                      View {/\.pdf$/i.test(r.proofName) ? "PDF" : "photo"}
                    </a>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <StatusPill status={status} expiresOn={r.expiresOn} day={day} />
                  {editable && (
                    <>
                      <DialogButton
                        label={status === "current" ? "Edit" : "Renew"}
                        className="text-xs font-medium text-brand hover:underline"
                        title={`${r.name}`}
                      >
                        {(close) => <PersonCertForm personId={personId} types={types} current={r} close={close} />}
                      </DialogButton>
                      <form action={removePersonCert}>
                        <input type="hidden" name="id" value={r.id} />
                        <ConfirmButton
                          message={`Remove this ${r.name}?`}
                          className="text-xs text-slate-500 hover:text-red-700"
                          aria-label={`Remove ${r.name}`}
                        >
                          Remove
                        </ConfirmButton>
                      </form>
                    </>
                  )}
                </div>
              </li>
            );
          })}
          {missing.map((m) => (
            <li key={`missing-${m.id}`} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 px-4 py-3">
              <div className="min-w-0">
                <p className="font-medium">{m.name}</p>
                <p className="text-xs text-slate-500">Needed for {m.positions.join(", ")}</p>
              </div>
              <div className="flex items-center gap-2">
                <StatusPill status="missing" expiresOn={null} day={day} />
                {editable && (
                  <DialogButton label="Add" className="text-xs font-medium text-brand hover:underline" title={`Add ${m.name}`}>
                    {(close) => <PersonCertForm personId={personId} types={types} pick={m.id} close={close} />}
                  </DialogButton>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
