import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  // Room for profile pictures and shared documents in form submissions.
  experimental: { serverActions: { bodySizeLimit: "11mb" } },
  // The CallTime website (public/calltime.html) at a clean address.
  async rewrites() {
    return [{ source: "/calltime", destination: "/calltime.html" }];
  },
};

export default nextConfig;
