import "server-only";
import { toCsv } from "@waypoint/shared";

/** A CSV download. Starts with a BOM so Excel reads non-English text correctly. */
export function csvResponse(filename: string, header: string[], rows: unknown[][]) {
  return new Response("\uFEFF" + toCsv(header, rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename.replace(/[^\w.-]/g, "_")}"`,
      "Cache-Control": "no-store",
    },
  });
}
