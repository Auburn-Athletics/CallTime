import { getLogo } from "@/lib/settings";

/** The department logo from Admin settings. The URL carries a version, so it can be cached. */
export async function GET() {
  const logo = await getLogo();
  if (!logo) return new Response("No logo", { status: 404 });
  return new Response(new Uint8Array(logo.data), {
    headers: {
      "Content-Type": logo.type,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      // An SVG logo opened on its own can't run scripts.
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
    },
  });
}
