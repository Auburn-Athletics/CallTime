// Admin settings › Customization (split from page.tsx, security review 2026-11-18).

import { getBranding, type Background, NAV_COLOR_CHOICES, dashboardDepartment, tabNames } from "@/lib/settings";
import { saveBackgroundLook } from "./branding-actions";
import { TabNamesForm } from "./rule-choices";
import { WIDGETS } from "@/lib/dashboard-prefs";
import { clearDashboardStart, saveDashboardPanel } from "./actions";
import { BackgroundForm, ColorForm, DepartmentNameForm, LogoForm, SupportContactForm } from "./branding";
import { supportContact } from "@/lib/contact";
import { Toggle } from "./toggle";

export async function Customization({ me }: { me: { firstName: string; lastName: string } }) {
  const [branding, dashboard, tabs, contact] = await Promise.all([getBranding(), dashboardDepartment(), tabNames(), supportContact()]);
  return (
    <>
      <section id="tab-names" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
        <h2 className="text-lg font-semibold">Tab Names</h2>
        <p className="mb-4 text-sm text-slate-500">
          Call the tabs what your department calls them: pick a tab, then type its new name. Leave the box blank to keep CallTime&apos;s name. Short
          names fit best on phones.
        </p>
        <TabNamesForm names={tabs} />
      </section>

      <section id="dashboard" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
        <h2 className="text-lg font-semibold">Dashboard</h2>
        <p className="mb-4 text-sm text-slate-500">
          Turn a panel off to hide it from everyone&apos;s Dashboard, employees included. To set the layout people start with, arrange your own
          Dashboard with Customize (beside the Dashboard title), then tap Make This Everyone&apos;s Starting Layout. People who already customized
          theirs keep their own.
        </p>
        <ul className="divide-y divide-slate-100">
          {WIDGETS.map((w) => (
            <li key={w.id} className="flex items-center justify-between gap-3 py-2">
              <span className="text-sm">{w.label}</span>
              <Toggle
                on={!dashboard.off.includes(w.id)}
                label={`Show ${w.label} for everyone`}
                action={saveDashboardPanel}
                fields={{ panel: w.id }}
              />
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4 text-sm">
          <span className="text-slate-500">
            Starting layout:{" "}
            {dashboard.start
              ? dashboard.start.order
                  .filter((id) => !dashboard.start!.hidden.includes(id))
                  .map((id) => WIDGETS.find((w) => w.id === id)!.label)
                  .join(", ")
              : "CallTime's (every panel, in the usual order)"}
          </span>
          {dashboard.start && (
            <form action={clearDashboardStart}>
              <button className="btn-secondary text-xs">Use CallTime&apos;s Layout</button>
            </form>
          )}
        </div>
      </section>

      <section id="department-name" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
        <h2 className="text-lg font-semibold">Department Name</h2>
        <p className="mb-4 text-sm text-slate-500">
          Shown under the logo in the sidebar and on the sign-in page, in place of &ldquo;CallTime&rdquo; when there&apos;s no logo, and as the sender
          of alerts that don&apos;t come from a person. It also names the browser tab and the home-screen icon.
        </p>
        <DepartmentNameForm current={branding.departmentName} />
      </section>

      <section id="support-contact" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
        <h2 className="text-lg font-semibold">Contact and Help</h2>
        <p className="mb-4 text-sm text-slate-500">
          Who people write to with questions. It shows at the bottom of the Privacy Policy, Cookies, Terms and Accessibility pages and on the Status
          page, and your help links show on the Help page. Leave it all blank to use CallTime&apos;s own contact.
        </p>
        <SupportContactForm name={contact.name} email={contact.email} phone={contact.phone} links={contact.links} saved={contact.saved} />
      </section>

      <section id="header-color" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
        <h2 className="text-lg font-semibold">Header color</h2>
        <p className="mb-4 text-sm text-slate-500">
          The color of the bars that hold the tabs: the sidebar on computers and the bottom bar on phones.
        </p>
        <ColorForm current={branding.navColor} choices={NAV_COLOR_CHOICES} logoUrl={branding.logoUrl} />
      </section>

      <section id="secondary-color" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
        <h2 className="text-lg font-semibold">Secondary color</h2>
        <p className="mb-4 text-sm text-slate-500">
          Optional. Colors the bar across the top of every page, where the profile picture sits. Leave it off for a plain top.
        </p>
        <ColorForm
          kind="top"
          current={branding.topColor}
          choices={NAV_COLOR_CHOICES}
          logoUrl={branding.logoUrl}
          initials={`${me.firstName[0] ?? ""}${me.lastName[0] ?? ""}`}
        />
      </section>

      <section id="logo" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
        <h2 className="text-lg font-semibold">Logo</h2>
        <p className="mb-4 text-sm text-slate-500">
          Shown in the top left of every page. A wide SVG or PNG with a see-through background looks best. EPS files need saving as SVG or PNG first.
        </p>
        <LogoForm logoUrl={branding.logoUrl} navColor={branding.navColor} navText={branding.navText} />
      </section>

      <section id="background" className="card mb-6 scroll-mt-4 p-4 sm:p-6">
        <h2 className="text-lg font-semibold">Background Image</h2>
        <p className="mb-4 text-sm text-slate-500">
          Optional. A picture or logo that sits behind everything on the main pages. It&apos;s faded so it doesn&apos;t stand out; turn Fade off to
          show it at full strength.
        </p>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <BackgroundPreview background={branding.background} />
          <BackgroundForm url={branding.background?.url ?? null} />
        </div>
        {branding.background && (
          <div className="mt-4 flex flex-wrap items-center gap-x-8 gap-y-3 border-t border-slate-100 pt-4 text-sm">
            <div className="flex items-center gap-3">
              <span className="font-medium">Fade</span>
              <Toggle on={branding.background.faded} label="Fade the background image" action={saveBackgroundLook} fields={{ look: "fade" }} />
            </div>
            <form action={saveBackgroundLook} className="flex items-center gap-3">
              <span className="font-medium">Size</span>
              <span className="inline-flex rounded-lg border border-orange-200 bg-white p-0.5">
                {(
                  [
                    ["fill", "Fill the Page"],
                    ["center", "Centered"],
                  ] as const
                ).map(([fit, label]) => (
                  <button
                    key={fit}
                    name="fit"
                    value={fit}
                    aria-pressed={branding.background!.fit === fit}
                    className={`rounded-md px-3 py-2 font-medium ${branding.background!.fit === fit ? "bg-accent text-white" : "text-slate-600 hover:bg-slate-100"}`}
                  >
                    {label}
                  </button>
                ))}
              </span>
            </form>
          </div>
        )}
      </section>
    </>
  );
}

/** A small page with the background behind it, faded and sized as saved. */
function BackgroundPreview({ background }: { background: Background | null }) {
  return (
    <div className="relative h-32 w-56 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50" aria-label="Preview">
      {background && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={background.url}
          alt=""
          className={`absolute inset-0 m-auto ${background.fit === "fill" ? "h-full w-full object-cover" : "h-3/4 w-3/4 object-contain"}`}
          style={{ opacity: background.faded ? 0.12 : 1 }}
        />
      )}
      <div className="relative space-y-2 p-3">
        <div className="h-2.5 w-20 rounded bg-slate-300" />
        <div className="h-10 rounded-md bg-white shadow-sm" />
        <div className="h-10 rounded-md bg-white shadow-sm" />
      </div>
      {!background && <span className="absolute inset-x-0 bottom-2 text-center text-xs text-slate-500">No image</span>}
    </div>
  );
}
