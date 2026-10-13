/** One CSV cell; text starting with = + - @ gets a ' so spreadsheets don't run it as a formula. */
export function csvCell(v: string | number | null | undefined) {
  let s = v == null ? "" : String(v);
  if (typeof v === "string" && /^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function csvResponse(rows: (string | number | null | undefined)[][], filename: string) {
  return new Response(rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n", {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"` },
  });
}
