"use client";

import { useEffect } from "react";
import { reportError } from "@/lib/report-error";

/**
 * Shown when the whole app fails, even the menus around the page (2026-10-25). It has to
 * draw its own page, so it doesn't use the app's styles.
 */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error(error);
    reportError(error);
  }, [error]);
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, -apple-system, sans-serif", background: "#f8fafc", color: "#0f172a" }}>
        <main style={{ maxWidth: 420, margin: "15vh auto 0", padding: "24px 16px", textAlign: "center" }}>
          <h1 style={{ fontSize: 20, margin: 0 }}>CallTime couldn&apos;t load</h1>
          <p style={{ color: "#475569", lineHeight: 1.5 }}>
            Something went wrong on our end, and it&apos;s been reported. Try again in a minute.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{ marginTop: 8, padding: "10px 18px", fontSize: 16, borderRadius: 8, border: 0, background: "#0f172a", color: "#fff", cursor: "pointer" }}
          >
            Try again
          </button>
          <p style={{ marginTop: 20, fontSize: 14 }}>
            {/* The call sheet saved on this phone (public/offline.html) doesn't need the app. */}
            <a href="/offline.html" style={{ color: "#1d4ed8" }}>
              Open my saved call sheet
            </a>
          </p>
          {error.digest && <p style={{ marginTop: 16, fontSize: 12, color: "#64748b" }}>Error code {error.digest}</p>}
        </main>
      </body>
    </html>
  );
}
