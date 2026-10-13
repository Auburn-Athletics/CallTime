import type { Metadata, Viewport } from "next";
import { Nav } from "@/components/nav";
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

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <div className="md:flex md:min-h-screen">
          <Nav />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-28 md:px-8 md:pb-10">{children}</main>
        </div>
      </body>
    </html>
  );
}
