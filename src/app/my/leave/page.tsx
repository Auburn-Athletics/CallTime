import MyLeavePage from "../[token]/leave/page";
import { requirePage } from "@/lib/permissions";

export const metadata = { title: "My Leave", robots: { index: false } };

/** My Leave for the person signed in, without the private link in the address (Jake, 2026-11-26). */
export default async function MyOwnLeavePage() {
  const me = await requirePage("employee");
  return MyLeavePage({ params: Promise.resolve({ token: me.scheduleToken }) });
}
