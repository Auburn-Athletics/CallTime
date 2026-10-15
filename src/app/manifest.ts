import type { MetadataRoute } from "next";
import { getBranding } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** The installed app takes the header color from Admin settings (Jake, 2026-10-15). */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const { navColor } = await getBranding();
  return {
    name: "Crew Scheduler",
    short_name: "Crew",
    description: "Scheduling for sports production crews",
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: navColor,
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
