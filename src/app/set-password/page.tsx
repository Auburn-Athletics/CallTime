import { eq } from "drizzle-orm";
import { rules } from "@/lib/rules";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { passwords } from "@/db/schema";
import { PasswordSetup } from "@/components/sign-in-security";
import { safeNext } from "@/lib/auth";
import { currentPerson } from "@/lib/session";

export const metadata = { title: "Make a Password" };

/**
 * After an emailed-code sign-in (Jake, 2026-10-21): the first time, make a
 * password; after a forgotten one, set a new one (or keep it). Then turn on
 * Face ID for this device.
 */
export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const me = await currentPerson();
  if (!me) redirect("/sign-in");
  const { next } = await searchParams;
  const db = await getDb();
  const [saved] = await db.select({ personId: passwords.personId }).from(passwords).where(eq(passwords.personId, me.id));
  return (
    <div className="pt-4 md:pt-10">
      <PasswordSetup firstName={me.firstName} hasPassword={!!saved} next={safeNext(next)} min={rules().passwordMin} />
    </div>
  );
}
