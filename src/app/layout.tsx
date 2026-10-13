import type { Metadata, Viewport } from "next";
import { AccountMenu } from "@/components/account-menu";
import { Nav } from "@/components/nav";
import { currentPerson } from "@/lib/session";
import "./globals.css";

// Every page reads live schedule data.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Crew Scheduler", template: "%s · Crew Scheduler" },
  description: "Scheduling for sports production crews",
  appleWebApp: { capable: true, title: "Crew", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#13294b",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const me = await currentPerson();
  return (
    <html lang="en">
      <body>
        <div className="md:flex md:min-h-screen">
          <Nav />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-28 md:px-8 md:pb-10">
            <AccountMenu me={me && { id: me.id, firstName: me.firstName, lastName: me.lastName, photoVersion: me.photoVersion }} />
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
