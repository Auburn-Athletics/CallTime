/** Sends an error from the browser to /api/client-error (Admin settings › Errors). Never throws. */
export function reportError(error: Error & { digest?: string }) {
  try {
    const body = JSON.stringify({
      message: `${error.name && error.name !== "Error" ? `${error.name}: ` : ""}${error.message || "Unknown error"}`.slice(0, 2000),
      path: window.location.pathname.slice(0, 500),
      ...(error.digest ? { digest: error.digest } : {}),
    });
    void fetch("/api/client-error", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  } catch {}
}
