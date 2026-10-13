import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Crew Scheduler",
    short_name: "Crew",
    description: "Scheduling for sports production crews",
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#13294b",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
