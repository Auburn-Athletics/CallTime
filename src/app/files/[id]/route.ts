import { getDocument } from "@/lib/data";
import { currentPerson } from "@/lib/session";

/** Opens a shared document in the browser (PDFs and images) or downloads it. Needs an active, signed-in person. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  // The middleware only checks the cookie's signature; this also makes sure the person is still active (disabled staff lose access).
  if (!(await currentPerson())) return new Response("Sign in first.", { status: 401 });
  const { id } = await params;
  const doc = await getDocument(Number(id));
  if (!doc) return new Response("Not found", { status: 404 });
  // SVGs can carry scripts, so they always download.
  const inline = doc.contentType === "application/pdf" || (doc.contentType.startsWith("image/") && doc.contentType !== "image/svg+xml");
  return new Response(Buffer.from(doc.data), {
    headers: {
      "Content-Type": doc.contentType,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(doc.fileName)}`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
