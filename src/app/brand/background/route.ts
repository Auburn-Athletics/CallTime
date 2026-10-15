import { getLogo } from "@/lib/settings";

/** The background picture from Admin settings › Customization. The URL carries a version, so it can be cached. */
export async function GET() {
  const image = await getLogo("bg");
  if (!image) return new Response("No background", { status: 404 });
  return new Response(new Uint8Array(image.data), {
    headers: {
      "Content-Type": image.type,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
    },
  });
}
