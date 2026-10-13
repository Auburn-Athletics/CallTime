import { getPhoto } from "@/lib/data";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const photo = await getPhoto(Number(id));
  if (!photo) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(photo.data), {
    headers: {
      "Content-Type": photo.contentType,
      // Links carry ?v=<updated time>, so a new photo gets a new URL.
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
