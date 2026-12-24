import "server-only";
import type { AnalyticsEventPayload, GoalEventInput } from "@waypoint/shared";
import { db } from "../db";
import { recordAlerts } from "../alerts/service";
import { clampOccurredAt, toEventRows, visitorStateDeltas } from "./event-rows";

/**
 * Stores a validated batch. Duplicate clientEventIds are ignored (idempotent retries and
 * sendBeacon + fetch double delivery). Start/complete/skip events that carry a visitor key also
 * update that visitor's tour history, used by the targeting rules.
 */
export async function ingestEvents(
  projectId: string,
  events: AnalyticsEventPayload[],
  now = new Date(),
) {
  const tourIds = [...new Set(events.map((e) => e.tourId))];
  const tours = await db.tour.findMany({
    where: { projectId, id: { in: tourIds } },
    select: { id: true, steps: { select: { id: true } } },
  });
  const stepsByTour = new Map(tours.map((t) => [t.id, new Set(t.steps.map((s) => s.id))]));
  // Visitor keys are only accepted if this project issued them.
  const sentKeys = [...new Set(events.flatMap((e) => (e.visitorKey ? [e.visitorKey] : [])))];
  const knownKeys = new Set(
    sentKeys.length
      ? (
          await db.visitorProfile.findMany({
            where: { projectId, visitorKey: { in: sentKeys } },
            select: { visitorKey: true },
          })
        ).map((p) => p.visitorKey)
      : [],
  );
  const { rows, dropped } = toEventRows(projectId, events, stepsByTour, now, knownKeys);

  // Only events not already stored count towards history (retries must not double-count).
  const keyed = events.filter((e) => e.visitorKey && stepsByTour.has(e.tourId));
  let fresh = keyed;
  if (keyed.length) {
    const seen = await db.analyticsEvent.findMany({
      where: { projectId, clientEventId: { in: keyed.map((e) => e.clientEventId) } },
      select: { clientEventId: true },
    });
    const known = new Set(seen.map((s) => s.clientEventId));
    fresh = keyed.filter((e) => !known.has(e.clientEventId));
  }

  const result = rows.length
    ? await db.analyticsEvent.createMany({ data: rows, skipDuplicates: true })
    : { count: 0 };
  if (fresh.length) await applyVisitorState(fresh, knownKeys, now);
  // Steps that can't find their element raise alerts; steps that work again close them.
  if (
    result.count &&
    rows.some((r) => r.eventName === "element_not_found" || r.eventName === "step_viewed")
  )
    await recordAlerts(projectId, rows).catch(() => undefined);
  return { accepted: result.count, dropped };
}

async function applyVisitorState(
  events: AnalyticsEventPayload[],
  valid: ReadonlySet<string>,
  now: Date,
) {
  const deltas = visitorStateDeltas(events, now);
  if (!deltas.length) return;
  for (const d of deltas) {
    if (!valid.has(d.visitorKey)) continue;
    const set = {
      ...(d.lastShownAt ? { lastShownAt: d.lastShownAt } : {}),
      ...(d.completedAt ? { completedAt: d.completedAt } : {}),
      ...(d.skippedAt ? { skippedAt: d.skippedAt } : {}),
    };
    await db.tourVisitorState.upsert({
      where: { tourId_visitorKey: { tourId: d.tourId, visitorKey: d.visitorKey } },
      create: { tourId: d.tourId, visitorKey: d.visitorKey, shows: d.showsIncrement, ...set },
      update: { shows: { increment: d.showsIncrement }, ...set },
    });
  }
}

/**
 * Stores goals reached on the site (data layer events the project counts). Names the project
 * doesn't count are dropped; only the name, ids and time are kept.
 */
export async function ingestGoals(
  project: { id: string; goalEvents: string[] },
  goals: GoalEventInput[],
  now = new Date(),
) {
  const wanted = goals.filter((g) => project.goalEvents.includes(g.name));
  if (!wanted.length) return { accepted: 0, dropped: goals.length };
  const sent = [...new Set(wanted.flatMap((g) => (g.visitorKey ? [g.visitorKey] : [])))];
  const known = new Set(
    sent.length
      ? (
          await db.visitorProfile.findMany({
            where: { projectId: project.id, visitorKey: { in: sent } },
            select: { visitorKey: true },
          })
        ).map((p) => p.visitorKey)
      : [],
  );
  const r = await db.goalEvent.createMany({
    data: wanted.map((g) => ({
      clientEventId: g.clientEventId,
      projectId: project.id,
      name: g.name,
      anonymousVisitorId: g.anonymousVisitorId,
      visitorKey: g.visitorKey && known.has(g.visitorKey) ? g.visitorKey : null,
      sessionId: g.sessionId,
      occurredAt: clampOccurredAt(g.timestamp, now),
    })),
    skipDuplicates: true,
  });
  return { accepted: r.count, dropped: goals.length - wanted.length };
}

/** Checklist items for a visitor, each done once they reached its goal. */
export async function checklistFor(
  project: { id: string; checklistItems: unknown; checklistTitle: string | null },
  visitorKey: string | null,
) {
  const items = (Array.isArray(project.checklistItems) ? project.checklistItems : []) as {
    label: string;
    goal: string;
  }[];
  const done = new Set(
    visitorKey && items.length
      ? (
          await db.goalEvent.findMany({
            where: {
              projectId: project.id,
              visitorKey,
              name: { in: items.map((i) => i.goal) },
            },
            distinct: ["name"],
            select: { name: true },
          })
        ).map((g) => g.name)
      : [],
  );
  return {
    title: project.checklistTitle ?? "Get started",
    items: items.map((i) => ({ label: i.label, goal: i.goal, done: done.has(i.goal) })),
  };
}
