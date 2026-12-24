import "server-only";
import type { AiDraftInput, AiWordingInput } from "@waypoint/shared";
import { db } from "../db";
import { computeTourHealth } from "../insights/health";
import { ownProject, ownTour } from "../ownership";
import { aiConfigured, runTool } from "./claude";
import { demoDraft, demoReview, demoReword } from "./demo";
import { draftTour, reviewTour, rewordStep } from "./tasks";

/** No key set: answers come from the built-in demo rules instead of Claude. */
export const aiDemoMode = () => !aiConfigured();

export const aiReword = async (input: AiWordingInput) =>
  aiDemoMode() ? demoReword(input) : rewordStep(input, runTool);
export const aiDraft = async (input: AiDraftInput) =>
  aiDemoMode() ? demoDraft(input) : draftTour(input, runTool);

/** Reviews a tour with its last 30 days of step views: explains the biggest drop-off. */
export async function aiReview(userId: string, tourId: string) {
  await ownTour(userId, tourId, "view");
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [tour, rows] = await Promise.all([
    db.tour.findUniqueOrThrow({
      where: { id: tourId },
      select: {
        name: true,
        status: true,
        steps: {
          orderBy: { stepOrder: "asc" },
          select: { id: true, stepOrder: true, title: true, description: true, pageUrl: true },
        },
      },
    }),
    db.analyticsEvent.groupBy({
      by: ["eventName", "stepOrder"],
      where: {
        tourId,
        occurredAt: { gte: since },
        eventName: { in: ["tour_started", "tour_completed", "step_viewed"] },
      },
      _count: { _all: true },
    }),
  ]);
  const count = (e: string) =>
    rows.filter((r) => r.eventName === e).reduce((n, r) => n + r._count._all, 0);
  const viewedByStep = Object.fromEntries(
    rows
      .filter((r) => r.eventName === "step_viewed" && r.stepOrder !== null)
      .map((r) => [r.stepOrder!, r._count._all]),
  );
  const started = count("tour_started");
  const completed = count("tour_completed");
  const { dropOff } = computeTourHealth({
    status: tour.status,
    aimed: true,
    steps: tour.steps,
    started,
    completed,
    viewedByStep,
    missingByStep: {},
  });
  const input = {
    tourName: tour.name,
    steps: tour.steps,
    started,
    completed,
    viewedByStep,
    dropOff,
  };
  return aiDemoMode() ? demoReview(input) : reviewTour(input, runTool);
}

/**
 * Reviews the project's weakest published tours in one go: up to 4 with the most visitors
 * leaving before the end (at least 5 starts in 30 days), lowest completion first.
 */
export async function aiReviewProject(userId: string, projectId: string) {
  await ownProject(userId, projectId, "view");
  const since = new Date(Date.now() - 30 * 86_400_000);
  const rows = await db.$queryRaw<{ tourId: string; started: number; completed: number }[]>`
    SELECT e."tourId",
           count(*) FILTER (WHERE e."eventName" = 'tour_started')::int AS started,
           count(*) FILTER (WHERE e."eventName" = 'tour_completed')::int AS completed
    FROM "AnalyticsEvent" e JOIN "Tour" t ON t.id = e."tourId"
    WHERE e."projectId" = ${projectId} AND e."occurredAt" >= ${since}
      AND t.status = 'PUBLISHED' AND t.kind = 'TOUR'
    GROUP BY 1`;
  const weakest = rows
    .filter((r) => r.started >= 5)
    .sort((a, b) => a.completed / a.started - b.completed / b.started)
    .slice(0, 4);
  const names = await db.tour.findMany({
    where: { id: { in: weakest.map((w) => w.tourId) } },
    select: { id: true, name: true },
  });
  const results = await Promise.allSettled(weakest.map((w) => aiReview(userId, w.tourId)));
  return weakest.flatMap((w, i) => {
    const r = results[i]!;
    if (r.status !== "fulfilled") return [];
    return [
      {
        tourId: w.tourId,
        tourName: names.find((n) => n.id === w.tourId)?.name ?? "Tour",
        started: w.started,
        completed: w.completed,
        review: r.value,
      },
    ];
  });
}
