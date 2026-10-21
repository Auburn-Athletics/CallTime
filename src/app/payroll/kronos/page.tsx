import { redirect } from "next/navigation";

/** The Kronos tab was folded into Pay Period, and its unit setting moved to Admin settings › Scheduling (Jake, 2026-10-21). */
export default function KronosPage() {
  redirect("/payroll/pay-period");
}
