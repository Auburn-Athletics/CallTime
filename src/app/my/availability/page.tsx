import MyAvailabilityPage from "../[token]/availability/page";
import { requirePage } from "@/lib/permissions";

export const metadata = { title: "My Availability", robots: { index: false } };

/** My Availability for the person signed in, without the private link in the address (Jake, 2026-11-26). */
export default async function MyOwnAvailabilityPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const me = await requirePage("employee");
  return MyAvailabilityPage({ params: Promise.resolve({ token: me.scheduleToken }), searchParams });
}
