import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { identityFromClaims, decodeClaims } = await import("@/lib/microsoft");
const emailFromClaims = (...args: Parameters<typeof identityFromClaims>) => identityFromClaims(...args)?.email ?? null;
const { safeNext } = await import("@/lib/auth");

const cfg = { clientId: "11111111-2222-3333-4444-555555555555", tenantId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" };
const now = Date.UTC(2026, 10, 13);
const good = {
  aud: cfg.clientId,
  tid: cfg.tenantId,
  iss: `https://login.microsoftonline.com/${cfg.tenantId}/v2.0`,
  nonce: "n1",
  exp: now / 1000 + 600,
  email: "Pat.Crew@Example.edu",
  oid: "0a1b2c3d-1111-2222-3333-444455556666",
};

describe("Sign in with Microsoft", () => {
  it("takes the email from a token for our app, our school's directory and this sign-in", () => {
    expect(emailFromClaims(good, cfg, "n1", now)).toBe("pat.crew@example.edu");
    expect(emailFromClaims({ ...good, email: undefined, preferred_username: "pat@example.edu" }, cfg, "n1", now)).toBe("pat@example.edu");
  });
  it("refuses another app, another directory, another sign-in or an old token", () => {
    expect(emailFromClaims({ ...good, aud: "someone-else" }, cfg, "n1", now)).toBeNull();
    const other = "99999999-2222-3333-4444-555555555555";
    expect(emailFromClaims({ ...good, tid: other, iss: `https://login.microsoftonline.com/${other}/v2.0` }, cfg, "n1", now)).toBeNull();
    expect(emailFromClaims({ ...good, iss: "https://evil.example/v2.0" }, cfg, "n1", now)).toBeNull();
    expect(emailFromClaims(good, cfg, "n2", now)).toBeNull();
    expect(emailFromClaims({ ...good, exp: now / 1000 - 1 }, cfg, "n1", now)).toBeNull();
    expect(emailFromClaims({ ...good, email: "not an email" }, cfg, "n1", now)).toBeNull();
  });
  it("returns the account id, and refuses a token without one", () => {
    expect(identityFromClaims(good, cfg, "n1", now)).toEqual({ email: "pat.crew@example.edu", oid: good.oid });
    expect(identityFromClaims({ ...good, oid: undefined }, cfg, "n1", now)).toBeNull();
    expect(identityFromClaims({ ...good, oid: "not-a-guid" }, cfg, "n1", now)).toBeNull();
  });
  it("refuses guests from other organizations (B2B)", () => {
    expect(emailFromClaims({ ...good, idp: "https://sts.windows.net/99999999-2222-3333-4444-555555555555/" }, cfg, "n1", now)).toBeNull();
    expect(emailFromClaims({ ...good, idp: "live.com" }, cfg, "n1", now)).toBeNull();
    expect(emailFromClaims({ ...good, email: undefined, preferred_username: "pat_gmail.com#EXT#@school.onmicrosoft.com" }, cfg, "n1", now)).toBeNull();
    expect(emailFromClaims({ ...good, upn: "pat_gmail.com#EXT#@school.onmicrosoft.com" }, cfg, "n1", now)).toBeNull();
  });
  it("reads a token's claims", () => {
    const token = `x.${Buffer.from(JSON.stringify(good)).toString("base64url")}.y`;
    expect(decodeClaims(token)?.email).toBe(good.email);
    expect(decodeClaims("garbage")).toBeNull();
  });
});

describe("safeNext", () => {
  it("keeps our own pages and refuses other sites", () => {
    expect(safeNext("/schedule?view=week")).toBe("/schedule?view=week");
    expect(safeNext("//evil.com")).toBe("/");
    expect(safeNext("/\\evil.com")).toBe("/");
    expect(safeNext("/\tevil")).toBe("/");
    expect(safeNext("https://evil.com")).toBe("/");
  });
});
