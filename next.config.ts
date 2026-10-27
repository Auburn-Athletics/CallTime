import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  // Room for profile pictures and shared documents in form submissions.
  experimental: { serverActions: { bodySizeLimit: "11mb" } },
  // The CallTime website (public/calltime.html) at a clean address.
  // Other websites can't show CallTime inside a frame and trick someone into tapping it (2026-10-22).
  // CallTime's own pages still can (the demo site's phone view frames the app).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
  async rewrites() {
    return [{ source: "/calltime", destination: "/calltime.html" }];
  },
};

export default nextConfig;
