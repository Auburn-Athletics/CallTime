import "server-only";
import { payPeriodStart } from "@/lib/settings";
import { DEFAULT_PERIOD_START, periodTotals, pickPeriod } from "./totals";

/** The pay period a download link names (?start=), with its totals. */
export async function periodFromUrl(req: Request) {
  const anchor = await payPeriodStart(DEFAULT_PERIOD_START);
  const { from, to, end } = pickPeriod(new URL(req.url).searchParams.get("start") ?? undefined, anchor);
  return { from, to, ...(await periodTotals(from, end)) };
}
