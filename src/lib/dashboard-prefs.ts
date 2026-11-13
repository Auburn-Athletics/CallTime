// Which dashboard panels a person sees, and in what order. Until sign-in
// exists this is kept per browser in a cookie; it moves to the user's
// profile once there are accounts.

export const WIDGETS = [
  { id: "working", label: "Who's working today" },
  { id: "events", label: "Events in the next 7 days" },
  { id: "weather", label: "Game Day Weather" },
  { id: "birthdays", label: "Birthdays" },
  { id: "anniversaries", label: "Work anniversaries in the next 7 days" },
  { id: "open", label: "Open shifts" },
  { id: "files", label: "Shared files" },
  { id: "slack", label: "Slack" },
  // Administrators only (Jake, 2026-11-13).
  { id: "hourlimits", label: "Close to Hour Limits", adminOnly: true },
  { id: "idle", label: "No Shift in 2+ Weeks", adminOnly: true },
] as const;

/** Panels only administrators get. */
export const ADMIN_WIDGETS: readonly WidgetId[] = WIDGETS.filter((w) => "adminOnly" in w && w.adminOnly).map((w) => w.id);

export type WidgetId = (typeof WIDGETS)[number]["id"];
export type DashboardPrefs = { order: WidgetId[]; hidden: WidgetId[] };

export const PREFS_COOKIE = "dashboard";
const ALL = WIDGETS.map((w) => w.id) as WidgetId[];

/** Someone's panels from their cookie; with no cookie, the department's starting layout (Admin settings, Jake 2026-11-01). */
export function parsePrefs(raw: string | undefined, start?: DashboardPrefs | null): DashboardPrefs {
  if (!raw && start) return { order: [...start.order], hidden: [...start.hidden] };
  try {
    const parsed = JSON.parse(raw ?? "") as Partial<DashboardPrefs>;
    const known = (ids: unknown) => (Array.isArray(ids) ? ids.filter((id): id is WidgetId => ALL.includes(id)) : []);
    const order = known(parsed.order);
    // Panels added after the cookie was written go at the end.
    return { order: [...order, ...ALL.filter((id) => !order.includes(id))], hidden: known(parsed.hidden) };
  } catch {
    return { order: ALL, hidden: [] };
  }
}
