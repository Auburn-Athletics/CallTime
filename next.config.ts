import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite", "pdfjs-dist", "unzipper"],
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
          // The Content-Security-Policy (frame-ancestors included) is set per request, with its nonce, in src/middleware.ts.
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Security review (2026-11-18): HTTPS only, for two years (browsers ignore it over plain http://localhost).
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          // Location is for the time clock's work-place check (location-watcher.tsx, Admin › Work places); nothing uses
          // the camera or microphone (photos are picked as files).
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=(), usb=()" },
        ],
      },
    ];
  },
  // One hop straight to Pay Period (Nov 27 list, Jake: /payroll redirected twice), and Settings goes to the profile's
  // notification and account settings instead of a 404.
  async redirects() {
    return [
      { source: "/payroll", destination: "/payroll/pay-period", permanent: false },
      { source: "/settings", destination: "/profile?tab=notifications", permanent: false },
    ];
  },
  async rewrites() {
    return [{ source: "/calltime", destination: "/calltime.html" }];
  },
};

export default nextConfig;
