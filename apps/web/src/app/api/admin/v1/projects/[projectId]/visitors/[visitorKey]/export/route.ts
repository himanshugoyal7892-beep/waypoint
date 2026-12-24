import { notFound } from "@/server/http/errors";
import { csvResponse } from "@/server/http/csv";
import { adminRoute } from "@/server/http/route";
import { getVisitorJourney } from "@/server/analytics/visitors";

const LABEL: Record<string, string> = {
  tour_started: "Started",
  step_viewed: "Saw step",
  next_clicked: "Next",
  back_clicked: "Back",
  tour_skipped: "Skipped",
  tour_completed: "Finished",
  element_not_found: "Element not found",
  tour_error: "Error",
  feedback_given: "Feedback",
};

// GET: one visitor's journey as CSV, oldest first.
export const GET = adminRoute<{ projectId: string; visitorKey: string }>(
  async (_req, { user, params }) => {
    const j = await getVisitorJourney(user.id, params.projectId, params.visitorKey);
    if (!j) throw notFound("Visitor");
    const rows = j.visits
      .slice()
      .reverse()
      .flatMap((v, i) =>
        v.events.map((e) => [
          i + 1,
          e.at,
          LABEL[e.eventName] ?? e.eventName,
          e.tourName,
          e.stepOrder ?? "",
          e.stepTitle ?? "",
          e.page,
        ]),
      );
    return csvResponse(
      `waypoint-journey-${j.key.slice(0, 8)}.csv`,
      ["Visit", "Time (UTC)", "What happened", "Tour", "Step", "Step title", "Page"],
      rows,
    );
  },
);
