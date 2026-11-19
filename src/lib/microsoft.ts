import "server-only";
import { createHash, randomBytes } from "node:crypto";

/**
 * Sign in with Microsoft (Jake, 2026-11-13): staff use their school Microsoft 365 account instead of a password
 * or emailed code. It's on only when all three are set in the hosting settings (Vercel):
 *
 *   MICROSOFT_CLIENT_ID      the app's "Application (client) ID" from Microsoft Entra › App registrations
 *   MICROSOFT_CLIENT_SECRET  a client secret made on that app registration
 *   MICROSOFT_TENANT_ID      the school's "Directory (tenant) ID", a GUID
 *
 * The app registration's redirect URI is APP_URL + /api/auth/microsoft/callback (type Web).
 *
 * Only one school's directory (tenant) is trusted, never "common" or "organizations": in a directory CallTime
 * doesn't know, anyone could put any email on their Microsoft account. The sign-in only matches an existing,
 * approved CallTime person with that email; it never creates accounts.
 *
 * Security review (2026-11-18): guests invited into the school's directory from elsewhere (B2B) are refused,
 * since their email is whatever their own organization says. The first Microsoft sign-in ties the CallTime
 * person to that Microsoft account (its "oid", which never changes); after that only that account signs them in.
 */
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function microsoftConfig() {
  const clientId = process.env.MICROSOFT_CLIENT_ID?.trim();
  const clientSecret = process.env.MICROSOFT_CLIENT_SECRET?.trim();
  const tenantId = process.env.MICROSOFT_TENANT_ID?.trim();
  if (!clientId || !clientSecret || !tenantId || !GUID.test(tenantId)) return null;
  return { clientId, clientSecret, tenantId };
}

export const microsoftEnabled = () => microsoftConfig() !== null;

/** The cookie that carries state, nonce and the PKCE verifier from the start of the sign-in to its callback. */
export const MS_COOKIE = "crew_ms_signin";

const b64url = (buf: Buffer) => buf.toString("base64url");

/** A fresh state, nonce and PKCE pair for one sign-in. */
export function newSignInSecrets() {
  const verifier = b64url(randomBytes(32));
  return {
    state: b64url(randomBytes(16)),
    nonce: b64url(randomBytes(16)),
    verifier,
    challenge: b64url(createHash("sha256").update(verifier).digest()),
  };
}

export function authorizeUrl(cfg: NonNullable<ReturnType<typeof microsoftConfig>>, redirectUri: string, s: ReturnType<typeof newSignInSecrets>) {
  const u = new URL(`https://login.microsoftonline.com/${cfg.tenantId}/oauth2/v2.0/authorize`);
  u.search = new URLSearchParams({
    client_id: cfg.clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    response_mode: "query",
    scope: "openid profile email",
    state: s.state,
    nonce: s.nonce,
    code_challenge: s.challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return u.toString();
}

type IdClaims = {
  aud?: string;
  iss?: string;
  tid?: string;
  oid?: string;
  idp?: string;
  nonce?: string;
  exp?: number;
  email?: string;
  preferred_username?: string;
  upn?: string;
};

export type MicrosoftIdentity = { email: string; oid: string };

/**
 * Trades the code for tokens and returns the signed-in email and account id. The ID token comes straight from Microsoft's
 * token endpoint over TLS in exchange for our client secret, so (as OpenID Connect allows for this flow) its
 * claims are checked rather than its signature: our app, our school's directory, this sign-in's nonce, not expired.
 */
export async function identityFromCode(
  cfg: NonNullable<ReturnType<typeof microsoftConfig>>,
  redirectUri: string,
  code: string,
  verifier: string,
  nonce: string,
): Promise<MicrosoftIdentity | null> {
  const res = await fetch(`https://login.microsoftonline.com/${cfg.tenantId}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
      scope: "openid profile email",
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const { id_token } = (await res.json()) as { id_token?: string };
  const claims = id_token ? decodeClaims(id_token) : null;
  return claims ? identityFromClaims(claims, cfg, nonce, Date.now()) : null;
}

export function decodeClaims(idToken: string): IdClaims | null {
  try {
    return JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8")) as IdClaims;
  } catch {
    return null;
  }
}

/** Whether a token is for a guest from another organization (B2B): it names another identity provider, or a #EXT# name. */
export const isGuest = (c: IdClaims) => !!c.idp || [c.preferred_username, c.upn, c.email].some((v) => v?.toUpperCase().includes("#EXT#"));

/** The email and account id in a Microsoft ID token, once it's checked as ours and not a guest's (exported for tests). */
export function identityFromClaims(c: IdClaims, cfg: { clientId: string; tenantId: string }, nonce: string, nowMs: number): MicrosoftIdentity | null {
  if (c.aud !== cfg.clientId) return null;
  if (c.tid?.toLowerCase() !== cfg.tenantId.toLowerCase()) return null;
  if (c.iss !== `https://login.microsoftonline.com/${c.tid}/v2.0`) return null;
  if (!c.nonce || c.nonce !== nonce) return null;
  if (!c.exp || c.exp * 1000 < nowMs) return null;
  if (isGuest(c)) return null;
  const oid = c.oid?.trim().toLowerCase() ?? "";
  if (!GUID.test(oid)) return null;
  const email = (c.email ?? c.preferred_username ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+$/.test(email) ? { email, oid } : null;
}

/** Where Microsoft sends people back: APP_URL when set, so it matches the app registration exactly. */
export function redirectUri(url: URL) {
  const base = process.env.APP_URL?.replace(/\/$/, "") || url.origin;
  return `${base}/api/auth/microsoft/callback`;
}
