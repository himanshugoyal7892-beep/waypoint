import "server-only";
import { explainWebhookUrl } from "@waypoint/shared";
import { db } from "../db";
import { env } from "../env";
import { ApiError } from "../http/errors";
import { ownProject } from "../ownership";

/** An alert is sent once a step has failed this many times. */
export const ALERT_THRESHOLD = 3;
/** A step that works again this long after its last failure closes its alert by itself. */
const AUTO_RESOLVE_AFTER_MS = 60 * 60_000;

interface AlertRow {
  tourId: string;
  stepOrder: number | null;
  eventName: string;
  occurredAt: Date;
}

/**
 * Opens or grows an alert for each tour step that couldn't find its element in this batch,
 * tells the project's webhook when an alert reaches the threshold, and closes alerts for
 * steps that are working again.
 */
export async function recordAlerts(projectId: string, rows: readonly AlertRow[]) {
  const failed = new Map<string, { tourId: string; stepOrder: number; n: number; last: Date }>();
  const working = new Map<string, { tourId: string; stepOrder: number; at: Date }>();
  for (const r of rows) {
    if (!r.stepOrder) continue;
    const k = `${r.tourId}:${r.stepOrder}`;
    if (r.eventName === "element_not_found") {
      const f = failed.get(k) ?? {
        tourId: r.tourId,
        stepOrder: r.stepOrder,
        n: 0,
        last: r.occurredAt,
      };
      f.n++;
      if (r.occurredAt > f.last) f.last = r.occurredAt;
      failed.set(k, f);
    } else if (r.eventName === "step_viewed") {
      working.set(k, { tourId: r.tourId, stepOrder: r.stepOrder, at: r.occurredAt });
    }
  }
  for (const f of failed.values()) {
    const open = await db.tourAlert.findFirst({
      where: { tourId: f.tourId, stepOrder: f.stepOrder, resolvedAt: null },
      select: { id: true },
    });
    const alert = open
      ? await db.tourAlert.update({
          where: { id: open.id },
          data: { count: { increment: f.n }, lastAt: f.last },
        })
      : await db.tourAlert.create({
          data: {
            projectId,
            tourId: f.tourId,
            stepOrder: f.stepOrder,
            count: f.n,
            firstAt: f.last,
            lastAt: f.last,
          },
        });
    if (alert.count >= ALERT_THRESHOLD && !alert.notifiedAt) {
      // Claim the notification first so two batches can't both send it.
      const claimed = await db.tourAlert.updateMany({
        where: { id: alert.id, notifiedAt: null },
        data: { notifiedAt: new Date() },
      });
      if (claimed.count) await notify(projectId, alert.id);
    }
  }
  for (const w of working.values()) {
    if (failed.has(`${w.tourId}:${w.stepOrder}`)) continue;
    await db.tourAlert.updateMany({
      where: {
        tourId: w.tourId,
        stepOrder: w.stepOrder,
        resolvedAt: null,
        lastAt: { lt: new Date(w.at.getTime() - AUTO_RESOLVE_AFTER_MS) },
      },
      data: { resolvedAt: new Date() },
    });
  }
}

/** Posts to a webhook (Slack / Teams style { text }). Never throws; gives up after 4 s. */
export async function postWebhook(url: string, text: string): Promise<boolean> {
  if (explainWebhookUrl(url)) return false;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      redirect: "error",
      signal: AbortSignal.timeout(4000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function notify(projectId: string, alertId: string) {
  const a = await db.tourAlert.findUnique({
    where: { id: alertId },
    select: {
      count: true,
      stepOrder: true,
      tour: { select: { id: true, name: true } },
      project: { select: { name: true, alertWebhookUrl: true } },
    },
  });
  if (!a?.project.alertWebhookUrl) return;
  const link = `${env().NEXT_PUBLIC_APP_URL}/dashboard/projects/${projectId}/tours/${a.tour.id}`;
  await postWebhook(
    a.project.alertWebhookUrl,
    `Waypoint (${a.project.name}): step ${a.stepOrder} of "${a.tour.name}" couldn't find its element ${a.count} times. The page may have changed. Fix it here: ${link}`,
  );
}

export async function listOpenAlerts(userId: string, projectId: string) {
  await ownProject(userId, projectId, "view");
  const rows = await db.tourAlert.findMany({
    where: { projectId, resolvedAt: null, count: { gte: ALERT_THRESHOLD } },
    orderBy: { lastAt: "desc" },
    take: 20,
    select: {
      id: true,
      stepOrder: true,
      count: true,
      firstAt: true,
      lastAt: true,
      notifiedAt: true,
      tour: {
        select: { id: true, name: true, steps: { select: { stepOrder: true, title: true } } },
      },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    tourId: r.tour.id,
    tourName: r.tour.name,
    stepOrder: r.stepOrder,
    stepTitle: r.tour.steps.find((s) => s.stepOrder === r.stepOrder)?.title ?? null,
    count: r.count,
    firstAt: r.firstAt.toISOString(),
    lastAt: r.lastAt.toISOString(),
    notified: !!r.notifiedAt,
  }));
}

export async function resolveAlert(userId: string, alertId: string) {
  const a = await db.tourAlert.findUnique({ where: { id: alertId }, select: { projectId: true } });
  if (!a) throw new ApiError(404, "NOT_FOUND", "Alert not found.");
  await ownProject(userId, a.projectId);
  await db.tourAlert.update({ where: { id: alertId }, data: { resolvedAt: new Date() } });
}

export async function sendTestAlert(userId: string, projectId: string) {
  await ownProject(userId, projectId);
  const p = await db.project.findUniqueOrThrow({
    where: { id: projectId },
    select: { name: true, alertWebhookUrl: true },
  });
  if (!p.alertWebhookUrl)
    throw new ApiError(422, "VALIDATION_ERROR", "Save a webhook address first.");
  const ok = await postWebhook(
    p.alertWebhookUrl,
    `Waypoint (${p.name}): test message. Tour alerts will arrive here.`,
  );
  if (!ok)
    throw new ApiError(
      502,
      "WEBHOOK_FAILED",
      "The webhook didn't accept the message. Check the address and try again.",
    );
}
