// Shared Files (security review, 2026-11-18): the browser's word for a file's type isn't trusted.
// Only these kinds can be uploaded; images and PDFs must really start like one (their "magic bytes"),
// and the type saved is the one worked out here. Only images and PDFs open in the browser; anything
// else downloads.

const ZIP = [0x50, 0x4b, 0x03, 0x04];

type Kind = { type: string; magic?: (b: Uint8Array) => boolean; text?: boolean };

const starts = (b: Uint8Array, bytes: number[], at = 0) => bytes.every((x, i) => b[at + i] === x);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

export const DOCUMENT_KINDS: Record<string, Kind> = {
  pdf: { type: "application/pdf", magic: (b) => starts(b, ascii("%PDF-")) },
  png: { type: "image/png", magic: (b) => starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  jpg: { type: "image/jpeg", magic: (b) => starts(b, [0xff, 0xd8, 0xff]) },
  jpeg: { type: "image/jpeg", magic: (b) => starts(b, [0xff, 0xd8, 0xff]) },
  webp: { type: "image/webp", magic: (b) => starts(b, ascii("RIFF")) && starts(b, ascii("WEBP"), 8) },
  gif: { type: "image/gif", magic: (b) => starts(b, ascii("GIF87a")) || starts(b, ascii("GIF89a")) },
  docx: { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", magic: (b) => starts(b, ZIP) },
  xlsx: { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", magic: (b) => starts(b, ZIP) },
  pptx: { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation", magic: (b) => starts(b, ZIP) },
  txt: { type: "text/plain", text: true },
  csv: { type: "text/csv", text: true },
};

/** Types a shared file may open in the browser as: exact images and PDF. Everything else downloads. */
export const INLINE_TYPES = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp", "image/gif"]);

export const ALLOWED_EXTENSIONS = Object.keys(DOCUMENT_KINDS);

/** The type to save for an upload, from its name and its first bytes; or why it can't be uploaded. */
export function documentType(fileName: string, bytes: Uint8Array): { type: string } | { error: string } {
  const ext = /\.([a-z0-9]+)$/i.exec(fileName)?.[1]?.toLowerCase() ?? "";
  const kind = DOCUMENT_KINDS[ext];
  if (!kind)
    return { error: "That kind of file can't be shared. Use a PDF, picture (PNG, JPG, WebP, GIF), Word, Excel, PowerPoint, text or CSV file." };
  if (kind.magic && !kind.magic(bytes)) return { error: `That file isn't really a .${ext} file. Save it again as .${ext} and upload that.` };
  // Text files mustn't be binary in disguise.
  if (kind.text && bytes.subarray(0, 8192).includes(0)) return { error: `That file isn't really a .${ext} file.` };
  return { type: kind.type };
}

/**
 * Whether a file's first bytes really match a MIME type it claims to be (security review, 2027-01-01):
 * profile pictures and certification proof files only checked the browser's word for their type, which
 * a request built by hand can say is anything. A type this doesn't know (like HEIC photos) is let through
 * unchecked, since only the kinds above have a magic check to run.
 */
export function looksLikeItsType(mimeType: string, bytes: Uint8Array): boolean {
  const kind = Object.values(DOCUMENT_KINDS).find((k) => k.type === mimeType);
  return !kind?.magic || kind.magic(bytes);
}

/** How a saved shared file is sent: its type, and whether it opens in the browser or downloads. */
export function servedAs(savedType: string): { type: string; inline: boolean } {
  if (INLINE_TYPES.has(savedType)) return { type: savedType, inline: true };
  const known = Object.values(DOCUMENT_KINDS).some((k) => k.type === savedType);
  if (!known) return { type: "application/octet-stream", inline: false };
  return { type: savedType.startsWith("text/") ? `${savedType}; charset=utf-8` : savedType, inline: false };
}
