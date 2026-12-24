import { csvResponse } from "@/server/http/csv";
import { adminRoute } from "@/server/http/route";
import { listVisitors, parseIdSearch, parseVisitorFilter } from "@/server/analytics/visitors";

// GET ?who=&q=: the visitors list as CSV (up to 5,000, most recent first).
export const GET = adminRoute<{ projectId: string }>(async (req, { user, params }) => {
  const sp = req.nextUrl.searchParams;
  const data = await listVisitors(user.id, params.projectId, {
    filter: parseVisitorFilter(sp.get("who") ?? undefined),
    idPrefix: parseIdSearch(sp.get("q") ?? undefined),
    page: 1,
    pageSize: 5000,
  });
  return csvResponse(
    `waypoint-visitors-${new Date().toISOString().slice(0, 10)}.csv`,
    [
      "Visitor ID",
      "Logged in",
      "First seen (UTC)",
      "Last seen (UTC)",
      "Visits",
      "Tours seen",
      "Tours finished",
      "Tours skipped",
      "Latest tour",
      "Latest page",
    ],
    data.visitors.map((v) => [
      v.key.slice(0, 8),
      v.identified ? "yes" : "no",
      v.firstSeenAt,
      v.lastSeenAt,
      v.visits,
      v.toursSeen,
      v.toursFinished,
      v.toursSkipped,
      v.lastTour ?? "",
      v.lastPage ?? "",
    ]),
  );
});
