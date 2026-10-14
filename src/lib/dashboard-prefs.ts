// Which dashboard panels a person sees, and in what order. Until sign-in
// exists this is kept per browser in a cookie; it moves to the user's
// profile once there are accounts.

export const WIDGETS = [
  { id: "working", label: "Who's working today" },
  { id: "events", label: "Events in the next 7 days" },
  { id: "weather", label: "Game Day Weather" },
  { id: "birthdays", label: "Birthdays in the next 7 days" },
  { id: "anniversaries", label: "Work anniversaries in the next 7 days" },
  { id: "open", label: "Open shifts" },
  { id: "files", label: "Shared files" },
  { id: "slack", label: "Slack" },
] as const;

export type WidgetId = (typeof WIDGETS)[number]["id"];
export type DashboardPrefs = { order: WidgetId[]; hidden: WidgetId[] };

export const PREFS_COOKIE = "dashboard";
const ALL = WIDGETS.map((w) => w.id) as WidgetId[];

export function parsePrefs(raw: string | undefined): DashboardPrefs {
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
