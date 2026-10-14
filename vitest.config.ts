import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src"), "server-only": path.resolve(__dirname, "test/server-only.ts") } },
  test: { include: ["src/**/*.test.ts", "test/**/*.test.ts"], env: { APP_TIME_ZONE: "America/Chicago", PGLITE_DIR: "memory://", SESSION_SECRET: "test-secret", REMINDERS_TIMER: "off" }, testTimeout: 60_000, hookTimeout: 60_000, setupFiles: ["test/harness.ts"] },
});
