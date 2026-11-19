import { getDocument } from "@/lib/data";
import { servedAs } from "@/lib/uploads";

/** Opens a shared document in the browser (PDFs and images) or downloads it. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const doc = await getDocument(Number(id));
  if (!doc) return new Response("Not found", { status: 404 });
  // Only exact image types and PDF open in the browser; everything else downloads, and a type that
  // isn't on the upload list goes out as plain bytes (security review, 2026-11-18; src/lib/uploads.ts).
  const { type, inline } = servedAs(doc.contentType);
  return new Response(Buffer.from(doc.data), {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(doc.fileName)}`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
