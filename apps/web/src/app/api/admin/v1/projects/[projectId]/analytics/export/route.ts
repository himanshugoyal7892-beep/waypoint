import { csvResponse } from "@/server/http/csv";
import { adminRoute } from "@/server/http/route";
import { getProjectAnalytics, parseRange } from "@/server/analytics/service";

// GET ?days=7|30|90: tour results for the period as CSV.
export const GET = adminRoute<{ projectId: string }>(async (req, { user, params }) => {
  const days = parseRange(req.nextUrl.searchParams.get("days"));
  const a = await getProjectAnalytics(user.id, params.projectId, days);
  return csvResponse(
    `waypoint-tours-last-${days}-days.csv`,
    ["Tour", "Status", "Started", "Finished", "Skipped", "Completion %", "Visitors who started"],
    a.tours.map((t) => [
      t.name,
      t.status,
      t.started,
      t.completed,
      t.skipped,
      t.started ? Math.round(t.completionRate * 100) : "",
      t.visitors,
    ]),
  );
});
