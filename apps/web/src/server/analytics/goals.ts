import "server-only";
import { db } from "../db";
import { ownProject } from "../ownership";
import { lift, type GoalImpactRow } from "@waypoint/shared";

export { lift };

/** A goal counts for a tour if it happened within this long after the tour started. */
export const GOAL_WINDOW_HOURS = 24;

/**
 * Did tours lead to results? For each tour and goal: of visitors who finished the tour, how
 * many reached the goal within 24 h of starting it, compared with visitors who started but
 * didn't finish. Visitors are matched by their salted key, or their browser id.
 */
export async function getGoalImpact(userId: string, projectId: string, days: number) {
  await ownProject(userId, projectId, "view");
  const project = await db.project.findUniqueOrThrow({
    where: { id: projectId },
    select: { goalEvents: true },
  });
  const goals = project.goalEvents;
  const since = new Date(Date.now() - days * 86_400_000);
  if (!goals.length) return { goals, totals: [], impact: [] as GoalImpactRow[] };

  const [totals, impact] = await Promise.all([
    db.$queryRaw<{ name: string; reached: number; visitors: number }[]>`
      SELECT name, count(*)::int AS reached,
             count(DISTINCT COALESCE("visitorKey", 'b:' || "anonymousVisitorId"))::int AS visitors
      FROM "GoalEvent"
      WHERE "projectId" = ${projectId} AND "occurredAt" >= ${since} AND name = ANY(${goals})
      GROUP BY 1`,
    db.$queryRaw<
      { tourId: string; goal: string; finished: boolean; visitors: number; reached: number }[]
    >`
      WITH runs AS (
        SELECT "tourId",
               COALESCE("visitorKey", 'b:' || "anonymousVisitorId") AS v,
               min("occurredAt") FILTER (WHERE "eventName" = 'tour_started') AS started,
               bool_or("eventName" = 'tour_completed') AS finished
        FROM "AnalyticsEvent"
        WHERE "projectId" = ${projectId} AND "occurredAt" >= ${since}
          AND "eventName" IN ('tour_started', 'tour_completed')
        GROUP BY 1, 2
      )
      SELECT r."tourId", g.name AS goal, r.finished, count(*)::int AS visitors,
             count(*) FILTER (WHERE EXISTS (
               SELECT 1 FROM "GoalEvent" ge
               WHERE ge."projectId" = ${projectId} AND ge.name = g.name
                 AND ge."occurredAt" BETWEEN r.started
                     AND r.started + make_interval(hours => ${GOAL_WINDOW_HOURS}::int)
                 AND COALESCE(ge."visitorKey", 'b:' || ge."anonymousVisitorId") = r.v
             ))::int AS reached
      FROM runs r CROSS JOIN unnest(${goals}::text[]) AS g(name)
      WHERE r.started IS NOT NULL
      GROUP BY 1, 2, 3`,
  ]);

  const byKey = new Map<string, GoalImpactRow>();
  for (const r of impact) {
    const k = `${r.tourId}:${r.goal}`;
    const row = byKey.get(k) ?? {
      tourId: r.tourId,
      goal: r.goal,
      finished: 0,
      finishedReached: 0,
      others: 0,
      othersReached: 0,
    };
    if (r.finished) {
      row.finished = r.visitors;
      row.finishedReached = r.reached;
    } else {
      row.others = r.visitors;
      row.othersReached = r.reached;
    }
    byKey.set(k, row);
  }
  return { goals, totals, impact: [...byKey.values()] };
}
