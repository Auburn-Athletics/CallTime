import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  // Room for profile pictures and shared documents in form submissions.
  experimental: { serverActions: { bodySizeLimit: "11mb" } },
};

export default nextConfig;
