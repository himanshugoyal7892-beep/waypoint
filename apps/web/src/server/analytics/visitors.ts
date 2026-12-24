import "server-only";
import { visitorKeyFor } from "../crypto";
import { db } from "../db";
import { ApiError } from "../http/errors";
import { ownProject } from "../ownership";
import { buildJourney, visitorLabel, type JourneyRow, type TourInfo } from "./journey";

export type VisitorFilter = "all" | "partners" | "anonymous";
export const VISITOR_PAGE_SIZE = 50;
const JOURNEY_DAYS = 90;
const JOURNEY_MAX_EVENTS = 1000;

export function parseVisitorFilter(v: string | undefined): VisitorFilter {
  return v === "partners" || v === "anonymous" ? v : "all";
}

/** Visitor ids shown in the dashboard are the start of the salted key (hex). */
export function parseIdSearch(q: string | undefined): string | null {
  const s = (q ?? "")
    .trim()
    .toLowerCase()
    .replace(/^(partner|visitor)\s+/, "");
  return /^[0-9a-f]{4,64}$/.test(s) ? s : null;
}

/** Visitors of a project, most recently seen first. */
export async function listVisitors(
  userId: string,
  projectId: string,
  opts: { filter: VisitorFilter; idPrefix: string | null; page: number; pageSize?: number },
) {
  await ownProject(userId, projectId, "view");
  const where = {
    projectId,
    ...(opts.filter === "partners" ? { identified: true } : {}),
    ...(opts.filter === "anonymous" ? { identified: false } : {}),
    ...(opts.idPrefix ? { visitorKey: { startsWith: opts.idPrefix } } : {}),
  };
  const page = Math.max(1, opts.page);
  const [total, partners, rows] = await Promise.all([
    db.visitorProfile.count({ where }),
    db.visitorProfile.count({ where: { projectId, identified: true } }),
    db.visitorProfile.findMany({
      where,
      orderBy: { lastSeenAt: "desc" },
      skip: (page - 1) * (opts.pageSize ?? VISITOR_PAGE_SIZE),
      take: opts.pageSize ?? VISITOR_PAGE_SIZE,
      select: {
        visitorKey: true,
        identified: true,
        firstSeenAt: true,
        lastSeenAt: true,
        visits: true,
      },
    }),
  ]);
  const keys = rows.map((r) => r.visitorKey);
  const [states, lastEvents] = keys.length
    ? await Promise.all([
        db.tourVisitorState.groupBy({
          by: ["visitorKey"],
          where: { visitorKey: { in: keys }, tour: { projectId } },
          _count: { _all: true, completedAt: true, skippedAt: true },
        }),
        db.analyticsEvent.findMany({
          where: { projectId, visitorKey: { in: keys } },
          orderBy: { occurredAt: "desc" },
          distinct: ["visitorKey"],
          select: { visitorKey: true, currentUrl: true, tour: { select: { name: true } } },
        }),
      ])
    : [[], []];
  const stateByKey = new Map(states.map((s) => [s.visitorKey, s._count]));
  const lastByKey = new Map(lastEvents.map((e) => [e.visitorKey, e]));

  return {
    total,
    partners,
    page,
    pages: Math.max(1, Math.ceil(total / VISITOR_PAGE_SIZE)),
    visitors: rows.map((r) => {
      const s = stateByKey.get(r.visitorKey);
      const last = lastByKey.get(r.visitorKey);
      return {
        key: r.visitorKey,
        label: visitorLabel(r.visitorKey, r.identified),
        identified: r.identified,
        firstSeenAt: r.firstSeenAt.toISOString(),
        lastSeenAt: r.lastSeenAt.toISOString(),
        visits: r.visits,
        toursSeen: s?._all ?? 0,
        toursFinished: s?.completedAt ?? 0,
        toursSkipped: s?.skippedAt ?? 0,
        lastTour: last?.tour.name ?? null,
        lastPage: last ? new URL(last.currentUrl).pathname : null,
      };
    }),
  };
}

/**
 * Finds a logged-in partner from the site's own id (e.g. customer_code). The id is hashed with
 * the project's salt exactly as the visitor script's id was, then thrown away: it is never
 * stored, logged or put in a URL.
 */
export async function findVisitorByUserId(userId: string, projectId: string, siteUserId: string) {
  await ownProject(userId, projectId, "view");
  const id = siteUserId.trim();
  if (!id || id.length > 200)
    throw new ApiError(422, "VALIDATION_ERROR", "Enter the customer code.", [
      { path: "userId", message: "Enter the customer code." },
    ]);
  const project = await db.project.findUniqueOrThrow({
    where: { id: projectId },
    select: { identitySalt: true },
  });
  const visitorKey = visitorKeyFor(project.identitySalt, { userId: id, visitorId: "" });
  const found = await db.visitorProfile.findUnique({
    where: { projectId_visitorKey: { projectId, visitorKey } },
    select: { visitorKey: true },
  });
  return found ? { visitorKey: found.visitorKey } : null;
}

/**
 * One visitor's journey for the last 90 days: every tour event sent with their key, plus older
 * events from the same browser(s) recorded before events carried the key. For anonymous
 * visitors the browser is known exactly (their key is a hash of the browser id); for partners,
 * from events that carried their key.
 */
export async function getVisitorJourney(userId: string, projectId: string, visitorKey: string) {
  await ownProject(userId, projectId, "view");
  if (!/^[0-9a-f]{64}$/.test(visitorKey)) return null;
  const [project, profile] = await Promise.all([
    db.project.findUniqueOrThrow({ where: { id: projectId }, select: { identitySalt: true } }),
    db.visitorProfile.findUnique({
      where: { projectId_visitorKey: { projectId, visitorKey } },
      select: {
        identified: true,
        firstSeenAt: true,
        lastSeenAt: true,
        visits: true,
        signedUpAt: true,
      },
    }),
  ]);
  if (!profile) return null;
  const since = new Date(Date.now() - JOURNEY_DAYS * 86_400_000);

  const browsers = new Set(
    (
      await db.analyticsEvent.findMany({
        where: { projectId, visitorKey },
        distinct: ["anonymousVisitorId"],
        select: { anonymousVisitorId: true },
        take: 50,
      })
    ).map((e) => e.anonymousVisitorId),
  );
  if (!profile.identified) {
    const unlinked = await db.analyticsEvent.findMany({
      where: { projectId, visitorKey: null, occurredAt: { gte: since } },
      distinct: ["anonymousVisitorId"],
      select: { anonymousVisitorId: true },
      take: 5000,
    });
    for (const { anonymousVisitorId: id } of unlinked)
      if (visitorKeyFor(project.identitySalt, { visitorId: id }) === visitorKey) browsers.add(id);
  }

  const rows = await db.analyticsEvent.findMany({
    where: {
      projectId,
      occurredAt: { gte: since },
      OR: [
        { visitorKey },
        ...(browsers.size ? [{ visitorKey: null, anonymousVisitorId: { in: [...browsers] } }] : []),
      ],
    },
    orderBy: { occurredAt: "desc" },
    take: JOURNEY_MAX_EVENTS,
    select: {
      occurredAt: true,
      eventName: true,
      tourId: true,
      stepId: true,
      stepOrder: true,
      sessionId: true,
      currentUrl: true,
      errorCode: true,
      value: true,
    },
  });

  const tourIds = [...new Set(rows.map((r) => r.tourId))];
  const tours = await db.tour.findMany({
    where: { projectId, id: { in: tourIds } },
    select: { id: true, name: true, steps: { select: { id: true, title: true } } },
  });
  const info = new Map<string, TourInfo>(
    tours.map((t) => [
      t.id,
      {
        name: t.name,
        totalSteps: t.steps.length,
        stepTitles: new Map(t.steps.map((s) => [s.id, s.title])),
      },
    ]),
  );

  return {
    key: visitorKey,
    label: visitorLabel(visitorKey, profile.identified),
    identified: profile.identified,
    firstSeenAt: profile.firstSeenAt.toISOString(),
    lastSeenAt: profile.lastSeenAt.toISOString(),
    visitCount: profile.visits,
    browsers: browsers.size,
    days: JOURNEY_DAYS,
    truncated: rows.length === JOURNEY_MAX_EVENTS,
    ...buildJourney(rows as JourneyRow[], info),
  };
}
