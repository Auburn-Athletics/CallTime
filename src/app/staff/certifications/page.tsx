import Link from "next/link";
import { CertificationButton, StatusPill } from "@/components/certifications";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/ui";
import { certDate, lastsLabel } from "@/lib/cert-rules";
import { certTracker, listCertifications } from "@/lib/certifications";
import { listPositions } from "@/lib/data";
import { requirePage } from "@/lib/permissions";
import { today } from "@/lib/time";
import { StaffTabs } from "../tabs";
import { deleteCertification } from "./actions";

export const metadata = { title: "Certifications" };

/**
 * Staff › Certifications (Jake, 2026-10-21): the licenses and trainings the department tracks,
 * the positions that need each one, and who has one expired, expiring or missing.
 */
export default async function CertificationsPage() {
  await requirePage("admin");
  const day = today();
  const [certs, positions, tracker] = await Promise.all([listCertifications(), listPositions(), certTracker(day)]);
  const posName = new Map(positions.map((p) => [p.id, p.name]));
  const picks = positions.map((p) => ({ id: p.id, name: p.name }));

  return (
    <>
      <PageHeader sticky title="Staff" actions={<CertificationButton positions={picks} />} />
      <StaffTabs />

      <div className="grid max-w-5xl gap-6 lg:grid-cols-5">
        <section className="min-w-0 lg:col-span-3">
          <h2 className="mb-2 font-semibold">Needs Attention</h2>
          {tracker.length === 0 ? (
            <p className="card px-4 py-6 text-center text-sm text-slate-500">
              {certs.length ? "Everyone's certifications are current for the next 60 days." : "Add a certification to start tracking it."}
            </p>
          ) : (
            <div className="card overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-100 text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-2 font-medium">Person</th>
                    <th className="px-4 py-2 font-medium">Certification</th>
                    <th className="px-4 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tracker.map((r) => (
                    <tr key={`${r.personId}-${r.certificationId}`}>
                      <td className="px-4 py-2.5">
                        <Link href={`/staff/${r.personId}#certifications`} className="font-medium hover:underline">
                          {r.personName}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5">
                        {r.certName}
                        {r.positions.length > 0 && <span className="block text-xs text-slate-500">For {r.positions.join(", ")}</span>}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusPill status={r.status} expiresOn={r.expiresOn} day={day} />
                        {r.expiresOn && <span className="block pt-0.5 text-xs whitespace-nowrap text-slate-500">{certDate(r.expiresOn)}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-3 text-xs text-slate-500">
            Expired, missing, or expiring in the next 60 days. People are emailed 30 days before theirs expires and again when it does, and you get
            the same alert (turn it off in Profile › Notifications). Until it&apos;s renewed, they aren&apos;t offered positions that need it.
          </p>
        </section>

        <section className="min-w-0 lg:col-span-2">
          <h2 className="mb-2 font-semibold">Certifications</h2>
          {certs.length === 0 ? (
            <p className="card px-4 py-6 text-center text-sm text-slate-500">
              None yet. Use Add Certification for things like a drone license or rigging safety training.
            </p>
          ) : (
            <ul className="card divide-y divide-slate-100">
              {certs.map((c) => (
                <li key={c.id} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium">{c.name}</p>
                      <p className="text-xs text-slate-500">
                        {lastsLabel(c.validMonths)} · {c.holders} {c.holders === 1 ? "person has" : "people have"} it
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <CertificationButton cert={c} positions={picks} />
                      <form action={deleteCertification}>
                        <input type="hidden" name="id" value={c.id} />
                        <ConfirmButton
                          message={`Delete ${c.name}? Everyone's record of it is deleted too, and positions stop requiring it.`}
                          className="rounded-md px-2 py-1 text-sm font-medium text-red-700 hover:bg-red-50"
                          aria-label={`Delete ${c.name}`}
                        >
                          Delete
                        </ConfirmButton>
                      </form>
                    </div>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600">
                    {c.positionIds.length
                      ? `Required for ${c.positionIds
                          .map((id) => posName.get(id))
                          .filter(Boolean)
                          .join(", ")}`
                      : "Not required for any position"}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-slate-500">Record each person&apos;s on their profile under Staff › Employees.</p>
        </section>
      </div>
    </>
  );
}
