import MySchedulePage from "./[token]/page";
import { requirePage } from "@/lib/permissions";

export const metadata = { title: "My Schedule", robots: { index: false } };

/**
 * My Schedule for the person signed in, at a plain address (Jake, 2026-11-26): the tabs used to open
 * /my/<private link>, which put the link in the address bar and in every screenshot. The link itself
 * still works for opening the schedule without signing in.
 */
export default async function MyOwnSchedulePage() {
  const me = await requirePage("employee");
  return MySchedulePage({ params: Promise.resolve({ token: me.scheduleToken }) });
}
