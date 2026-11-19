import { csvText, type CsvValue } from "@/lib/csv";

export { csvCell } from "@/lib/csv";

export function csvResponse(rows: CsvValue[][], filename: string) {
  return new Response(csvText(rows, "\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"` },
  });
}
