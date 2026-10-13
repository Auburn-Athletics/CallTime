import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  // Room for a profile picture in form submissions.
  experimental: { serverActions: { bodySizeLimit: "5mb" } },
};

export default nextConfig;
