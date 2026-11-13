import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { safeNext } from "@/lib/auth";
import { authorizeUrl, microsoftConfig, MS_COOKIE, newSignInSecrets, redirectUri } from "@/lib/microsoft";
import { allowFromAddress } from "@/lib/rate-limit";

/** Starts Sign in with Microsoft (Jake, 2026-11-13): off unless the MICROSOFT_* settings are set (src/lib/microsoft.ts). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const cfg = microsoftConfig();
  if (!cfg) return NextResponse.redirect(new URL("/sign-in", url));
  if (!(await allowFromAddress("microsoft", 30, 900))) return NextResponse.redirect(new URL("/sign-in?ms=busy", url));
  const secrets = newSignInSecrets();
  const next = safeNext(url.searchParams.get("next"));
  (await cookies()).set(MS_COOKIE, JSON.stringify({ state: secrets.state, nonce: secrets.nonce, verifier: secrets.verifier, next }), {
    path: "/api/auth/microsoft",
    httpOnly: true,
    sameSite: "lax",
    secure: url.protocol === "https:",
    maxAge: 600,
  });
  return NextResponse.redirect(authorizeUrl(cfg, redirectUri(url), secrets));
}
