import { redirect } from "next/navigation";

// Show types and positions are managed on the Staff tab now.
export default function SetupPage() {
  redirect("/staff/show-types");
}
