import "server-only";
import { db } from "../db";
import { env } from "../env";
import { visitorKeyFor } from "../crypto";
import { ApiError } from "../http/errors";
import { getProjectInsightsForIntegration } from "../insights/service";

const DAY_MS = 86_400_000;

async function projectByKey(publicKey: string) {
  const p = await db.project.findUnique({
    where: { publicKey },
    select: {
      id: true,
      name: true,
      domain: true,
      publicKey: true,
      allowedOrigins: true,
      identitySalt: true,
    },
  });
  if (!p) throw new ApiError(404, "NOT_FOUND", "No project with that public key.");
  return p;
}

const appUrl = () => env().NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
const siteOrigin = (origins: string[]) =>
  origins.find((o) => !/^http:\/\/(localhost|127\.0\.0\.1)/.test(o)) ?? origins[0] ?? "";

/** Project overview for the Medusa Admin "Product tours" page. Read-only. */
export async function integrationSummary(publicKey: string) {
  const p = await projectByKey(publicKey);
  const insights = await getProjectInsightsForIntegration(p.id);
  const since30 = new Date(Date.now() - 30 * DAY_MS);
  const [visits30, visitors30] = await Promise.all([
    db.projectDailyStat.aggregate({
      where: { projectId: p.id, day: { gte: since30 } },
      _sum: { visits: true, newVisitors: true, identifiedVisits: true },
    }),
    db.visitorProfile.count({ where: { projectId: p.id, lastSeenAt: { gte: since30 } } }),
  ]);
  const base = `${appUrl()}/dashboard/projects/${p.id}`;
  const site = siteOrigin(p.allowedOrigins);
  const tours = (insights?.tours ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    status: t.status,
    triggerType: t.triggerType,
    steps: t.stepCount,
    updatedAt: t.updatedAt,
    started30d: t.started30d,
    completed30d: t.completed30d,
    completionRate: t.started30d ? Math.round((t.completed30d / t.started30d) * 100) : null,
    health: { score: t.health.score, grade: t.health.grade, provisional: t.health.provisional },
    topTip: t.health.tips[0] ?? null,
    editUrl: `${base}/tours/${t.id}`,
    analyticsUrl: `${base}/tours/${t.id}/analytics`,
  }));
  const started = tours.reduce((n, t) => n + t.started30d, 0);
  const completed = tours.reduce((n, t) => n + t.completed30d, 0);
  return {
    project: {
      id: p.id,
      name: p.name,
      domain: p.domain,
      publicKey: p.publicKey,
      site,
      dashboardUrl: base,
      newTourUrl: `${base}/tours/new`,
      analyticsUrl: `${base}/analytics`,
    },
    totals30d: {
      visits: visits30._sum.visits ?? 0,
      visitors: visitors30,
      loggedInVisits: visits30._sum.identifiedVisits ?? 0,
      started,
      completed,
      completionRate: started ? Math.round((completed / started) * 100) : null,
      liveTours: tours.filter((t) => t.status === "PUBLISHED").length,
    },
    tours,
  };
}

/**
 * The tours one Medusa customer has seen. The customer id is hashed the same way the visitor
 * script does (salted HMAC), so Waypoint still never stores the raw id.
 */
export async function integrationCustomerTours(publicKey: string, customerId: string) {
  const p = await projectByKey(publicKey);
  const visitorKey = visitorKeyFor(p.identitySalt, { userId: customerId, visitorId: "" });
  const [profile, states] = await Promise.all([
    db.visitorProfile.findUnique({
      where: { projectId_visitorKey: { projectId: p.id, visitorKey } },
      select: { firstSeenAt: true, lastSeenAt: true, visits: true },
    }),
    db.tourVisitorState.findMany({
      where: { visitorKey, tour: { projectId: p.id } },
      select: {
        shows: true,
        lastShownAt: true,
        completedAt: true,
        skippedAt: true,
        tour: { select: { id: true, name: true, status: true } },
      },
      orderBy: { lastShownAt: "desc" },
    }),
  ]);
  return {
    seen: Boolean(profile),
    profile: profile && {
      firstSeenAt: profile.firstSeenAt.toISOString(),
      lastSeenAt: profile.lastSeenAt.toISOString(),
      visits: profile.visits,
    },
    tours: states.map((s) => ({
      id: s.tour.id,
      name: s.tour.name,
      status: s.tour.status,
      shows: s.shows,
      lastShownAt: s.lastShownAt?.toISOString() ?? null,
      result: s.completedAt ? "completed" : s.skippedAt ? "skipped" : "in_progress",
      finishedAt: (s.completedAt ?? s.skippedAt)?.toISOString() ?? null,
    })),
  };
}
