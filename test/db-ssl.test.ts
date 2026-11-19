// The database connection checks the server's certificate, and a production server
// refuses to fall back to the embedded database (security review, 2026-11).
import { afterEach, describe, expect, it, vi } from "vitest";
import { embeddedDbAllowed, sslOptions } from "@/db";

const PEM = "-----BEGIN CERTIFICATE-----\nMIIBfake\n-----END CERTIFICATE-----";

afterEach(() => vi.unstubAllEnvs());

describe("database TLS", () => {
  it("checks the certificate against the system authorities by default", () => {
    expect(sslOptions({})).toEqual({ rejectUnauthorized: true });
  });

  it("uses DATABASE_CA_CERT given as PEM text", () => {
    expect(sslOptions({ DATABASE_CA_CERT: PEM })).toEqual({ ca: PEM, rejectUnauthorized: true });
  });

  it("accepts PEM with escaped line breaks", () => {
    expect(sslOptions({ DATABASE_CA_CERT: PEM.replace(/\n/g, "\\n") }).ca).toBe(PEM);
  });

  it("accepts base64-encoded PEM", () => {
    expect(sslOptions({ DATABASE_CA_CERT: Buffer.from(PEM).toString("base64") })).toEqual({ ca: PEM, rejectUnauthorized: true });
  });

  it("refuses a CA that isn't a certificate", () => {
    expect(() => sslOptions({ DATABASE_CA_CERT: "not a cert" })).toThrow(/PEM/);
  });

  it("only skips the check when DATABASE_SSL_NO_VERIFY=1, and warns", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(sslOptions({ DATABASE_SSL_NO_VERIFY: "1" })).toEqual({ rejectUnauthorized: false });
    expect(warn).toHaveBeenCalledOnce();
    expect(sslOptions({ DATABASE_SSL_NO_VERIFY: "true" })).toEqual({ rejectUnauthorized: true });
    // A CA wins over the switch.
    expect(sslOptions({ DATABASE_SSL_NO_VERIFY: "1", DATABASE_CA_CERT: PEM }).rejectUnauthorized).toBe(true);
    warn.mockRestore();
  });
});

describe("embedded database in production", () => {
  it("is refused on a production server", () => {
    vi.stubEnv("DEMO_MODE", "");
    expect(embeddedDbAllowed({ NODE_ENV: "production" })).toBe(false);
  });

  it("is allowed in development, during next build, with ALLOW_EMBEDDED_DB=1, and on the demo site", () => {
    vi.stubEnv("DEMO_MODE", "");
    expect(embeddedDbAllowed({ NODE_ENV: "development" })).toBe(true);
    expect(embeddedDbAllowed({ NODE_ENV: "production", NEXT_PHASE: "phase-production-build" })).toBe(true);
    expect(embeddedDbAllowed({ NODE_ENV: "production", ALLOW_EMBEDDED_DB: "1" })).toBe(true);
    vi.stubEnv("DEMO_MODE", "1");
    expect(embeddedDbAllowed({ NODE_ENV: "production" })).toBe(true);
  });
});
