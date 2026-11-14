import { redirect } from "next/navigation";

/** Payroll opens on Pay Period, what's needed on payday (walkthrough, 2026-11-13); Scheduled Hours moved to its own tab. */
export default function PayrollPage() {
  redirect("/payroll/pay-period");
}
