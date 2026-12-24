import "server-only";
import type { Prisma, TourStatus } from "@prisma/client";
import {
  LIMITS,
  targetingIssues,
  validatePublishable,
  type CreateTourInput,
  type UpdateTourInput,
} from "@waypoint/shared";
import { db } from "../db";
import { ApiError, conflict } from "../http/errors";
import { ownProject, ownTour } from "../ownership";

export const tourSelect = {
  id: true,
  projectId: true,
  name: true,
  description: true,
  status: true,
  startUrl: true,
  triggerType: true,
  audience: true,
  audienceDays: true,
  audienceBefore: true,
  frequency: true,
  maxShows: true,
  intervalDays: true,
  startsAt: true,
  endsAt: true,
  loginState: true,
  device: true,
  priority: true,
  waitSeconds: true,
  kind: true,
  abTest: true,
  askFeedback: true,
  reviewRequestedAt: true,
  reviewRequestedById: true,
  approvedAt: true,
  approvedById: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  publishedAt: true,
  archivedAt: true,
} satisfies Prisma.TourSelect;

export const stepSelect = {
  id: true,
  tourId: true,
  stepOrder: true,
  title: true,
  description: true,
  cssSelector: true,
  pageUrl: true,
  placement: true,
  nextButtonLabel: true,
  backButtonLabel: true,
  allowSkip: true,
  advanceOnClick: true,
  device: true,
  titleB: true,
  descriptionB: true,
  titleAr: true,
  descriptionAr: true,
  linkUrl: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.TourStepSelect;

export async function listTours(userId: string, projectId: string, status?: TourStatus) {
  await ownProject(userId, projectId, "view");
  return db.tour.findMany({
    where: { projectId, ...(status ? { status } : {}) },
    orderBy: { updatedAt: "desc" },
    select: { ...tourSelect, _count: { select: { steps: true } } },
  });
}

export async function createTour(userId: string, projectId: string, input: CreateTourInput) {
  await ownProject(userId, projectId);
  return db.tour.create({ data: { ...input, projectId }, select: tourSelect });
}

/**
 * Copies a tour, its targeting and its steps into a new draft in the same project. The copy
 * is never published, so nothing changes for visitors until someone publishes it.
 */
export async function duplicateTour(userId: string, tourId: string) {
  await ownTour(userId, tourId);
  const src = await db.tour.findUniqueOrThrow({
    where: { id: tourId },
    select: {
      ...tourSelect,
      steps: { orderBy: { stepOrder: "asc" }, select: stepSelect },
    },
  });
  const {
    id: _id,
    projectId,
    status: _status,
    version: _version,
    createdAt: _c,
    updatedAt: _u,
    publishedAt: _p,
    archivedAt: _a,
    reviewRequestedAt: _rr,
    reviewRequestedById: _rb,
    approvedAt: _ap,
    approvedById: _ab,
    steps,
    name,
    ...settings
  } = src;
  const copyName = `${name} (copy)`.slice(0, LIMITS.tourName);
  return db.tour.create({
    data: {
      ...settings,
      projectId,
      name: copyName,
      status: "DRAFT",
      steps: {
        create: steps.map(({ id: _sid, tourId: _tid, createdAt: _sc, updatedAt: _su, ...s }) => s),
      },
    },
    select: tourSelect,
  });
}

export async function getTour(userId: string, tourId: string) {
  await ownTour(userId, tourId, "view");
  return db.tour.findUniqueOrThrow({
    where: { id: tourId },
    select: {
      ...tourSelect,
      steps: { orderBy: { stepOrder: "asc" }, select: stepSelect },
      project: {
        select: {
          id: true,
          name: true,
          allowedOrigins: true,
          tourOrigins: true,
          publicKey: true,
          identitySource: true,
          themeColor: true,
          tipStyle: true,
          tipCorners: true,
          tipProgress: true,
          tipFont: true,
          tipBackdrop: true,
          requireApproval: true,
        },
      },
    },
  });
}

export async function updateTour(userId: string, tourId: string, input: UpdateTourInput) {
  await ownTour(userId, tourId);
  const current = await db.tour.findUniqueOrThrow({ where: { id: tourId }, select: tourSelect });
  const issues = targetingIssues({ ...current, ...input });
  if (issues.length)
    throw new ApiError(400, "VALIDATION_ERROR", "Some targeting settings are incomplete.", issues);
  // Any change needs a fresh approval when the project asks for one.
  return db.tour.update({
    where: { id: tourId },
    data: { ...input, approvedAt: null, approvedById: null },
    select: tourSelect,
  });
}

export async function deleteTour(userId: string, tourId: string) {
  await ownTour(userId, tourId);
  await db.tour.delete({ where: { id: tourId } });
}

/** Loads everything the publish rules need and returns the issues (empty = publishable). */
export async function checkPublishable(userId: string, tourId: string) {
  await ownTour(userId, tourId, "view");
  const tour = await db.tour.findUniqueOrThrow({
    where: { id: tourId },
    select: {
      status: true,
      startUrl: true,
      project: { select: { allowedOrigins: true } },
      steps: {
        select: {
          id: true,
          stepOrder: true,
          pageUrl: true,
          cssSelector: true,
          title: true,
          description: true,
        },
      },
    },
  });
  return validatePublishable(tour);
}

export async function publishTour(userId: string, tourId: string) {
  await ownTour(userId, tourId);
  return db.$transaction(async (tx) => {
    const tour = await tx.tour.findUniqueOrThrow({
      where: { id: tourId },
      select: {
        status: true,
        startUrl: true,
        approvedAt: true,
        project: { select: { allowedOrigins: true, requireApproval: true } },
        steps: {
          select: {
            id: true,
            stepOrder: true,
            pageUrl: true,
            cssSelector: true,
            title: true,
            description: true,
          },
        },
      },
    });
    const issues = validatePublishable(tour);
    if (issues.length)
      throw new ApiError(
        422,
        "PUBLISH_VALIDATION_FAILED",
        `This tour can't be published yet: ${issues.length} issue(s) to fix.`,
        issues,
      );
    if (tour.project.requireApproval && !tour.approvedAt)
      throw new ApiError(
        422,
        "APPROVAL_REQUIRED",
        "This project needs another member to approve a tour before it's published. Ask for a review first.",
      );
    const published = await tx.tour.update({
      where: { id: tourId },
      data: {
        status: "PUBLISHED",
        publishedAt: new Date(),
        archivedAt: null,
        version: { increment: 1 },
      },
      select: { ...tourSelect, steps: { orderBy: { stepOrder: "asc" }, select: stepSelect } },
    });
    // Keep what was published, so it can be looked at and restored later.
    const { steps, ...t } = published;
    await tx.tourVersion.upsert({
      where: { tourId_version: { tourId, version: t.version } },
      create: {
        tourId,
        version: t.version,
        snapshot: toSnapshot(t, steps) as unknown as Prisma.InputJsonValue,
        createdById: userId,
      },
      update: {},
    });
    return t;
  });
}

/** Tour settings and steps worth restoring (no ids, dates or status). */
const SNAPSHOT_TOUR_KEYS = [
  "name",
  "description",
  "startUrl",
  "triggerType",
  "audience",
  "audienceDays",
  "audienceBefore",
  "frequency",
  "maxShows",
  "intervalDays",
  "startsAt",
  "endsAt",
  "loginState",
  "device",
  "priority",
  "waitSeconds",
  "kind",
  "abTest",
  "askFeedback",
] as const;
const SNAPSHOT_STEP_KEYS = [
  "stepOrder",
  "title",
  "description",
  "cssSelector",
  "pageUrl",
  "placement",
  "nextButtonLabel",
  "backButtonLabel",
  "allowSkip",
  "advanceOnClick",
  "device",
  "titleB",
  "descriptionB",
  "titleAr",
  "descriptionAr",
  "linkUrl",
] as const;
type Snapshot = {
  tour: Record<(typeof SNAPSHOT_TOUR_KEYS)[number], unknown>;
  steps: Record<(typeof SNAPSHOT_STEP_KEYS)[number], unknown>[];
};
function pick<K extends string>(o: Record<string, unknown>, keys: readonly K[]) {
  return Object.fromEntries(keys.map((k) => [k, o[k] ?? null])) as Record<K, unknown>;
}
function toSnapshot(t: Record<string, unknown>, steps: Record<string, unknown>[]): Snapshot {
  return {
    tour: pick(t, SNAPSHOT_TOUR_KEYS),
    steps: steps.map((st) => pick(st, SNAPSHOT_STEP_KEYS)),
  };
}

export async function listVersions(userId: string, tourId: string) {
  await ownTour(userId, tourId, "view");
  const rows = await db.tourVersion.findMany({
    where: { tourId },
    orderBy: { version: "desc" },
    take: 30,
    select: { id: true, version: true, createdAt: true, createdById: true, snapshot: true },
  });
  const users = await db.user.findMany({
    where: { id: { in: rows.flatMap((r) => (r.createdById ? [r.createdById] : [])) } },
    select: { id: true, email: true, name: true },
  });
  return rows.map((r) => {
    const snap = r.snapshot as unknown as Snapshot;
    const u = users.find((x) => x.id === r.createdById);
    return {
      id: r.id,
      version: r.version,
      createdAt: r.createdAt.toISOString(),
      by: u ? (u.name ?? u.email) : null,
      name: String(snap.tour.name ?? ""),
      steps: snap.steps.length,
      stepTitles: snap.steps.map((s) => String(s.title || s.description || "").slice(0, 60)),
    };
  });
}

/**
 * Puts a published version back: its settings and steps replace the current ones. The tour
 * keeps its status (a published tour shows the restored version straight away).
 */
export async function restoreVersion(userId: string, tourId: string, versionId: string) {
  await ownTour(userId, tourId);
  const v = await db.tourVersion.findFirst({ where: { id: versionId, tourId } });
  if (!v) throw new ApiError(404, "NOT_FOUND", "Version not found.");
  const snap = v.snapshot as unknown as Snapshot;
  const dates = (x: unknown) => (x ? new Date(String(x)) : null);
  await db.$transaction(async (tx) => {
    await tx.tourStep.deleteMany({ where: { tourId } });
    await tx.tour.update({
      where: { id: tourId },
      data: {
        ...(snap.tour as Prisma.TourUpdateInput),
        audienceBefore: dates(snap.tour.audienceBefore),
        startsAt: dates(snap.tour.startsAt),
        endsAt: dates(snap.tour.endsAt),
        approvedAt: null,
        approvedById: null,
        steps: { create: snap.steps as unknown as Prisma.TourStepCreateWithoutTourInput[] },
      },
    });
  });
  return { restored: v.version };
}

/** Asks another member to approve the tour before it's published. */
export async function requestReview(userId: string, tourId: string) {
  await ownTour(userId, tourId);
  return db.tour.update({
    where: { id: tourId },
    data: { reviewRequestedAt: new Date(), reviewRequestedById: userId },
    select: tourSelect,
  });
}

/** Approves the tour as it is now. Someone other than the person who asked must approve. */
export async function approveTour(userId: string, tourId: string) {
  await ownTour(userId, tourId);
  const t = await db.tour.findUniqueOrThrow({
    where: { id: tourId },
    select: { reviewRequestedById: true },
  });
  if (t.reviewRequestedById === userId)
    throw new ApiError(
      422,
      "APPROVAL_SELF",
      "Someone other than the person who asked for the review needs to approve it.",
    );
  return db.tour.update({
    where: { id: tourId },
    data: { approvedAt: new Date(), approvedById: userId },
    select: tourSelect,
  });
}

/** Step changes clear an approval, so the published tour is always the approved one. */
export async function clearApproval(tourId: string) {
  await db.tour.updateMany({
    where: { id: tourId, approvedAt: { not: null } },
    data: { approvedAt: null, approvedById: null },
  });
}

async function transition(
  userId: string,
  tourId: string,
  from: TourStatus[],
  data: Prisma.TourUpdateManyMutationInput,
  verb: string,
) {
  await ownTour(userId, tourId);
  const result = await db.tour.updateMany({ where: { id: tourId, status: { in: from } }, data });
  if (result.count === 0)
    throw conflict(`Only ${from.join(" or ").toLowerCase()} tours can be ${verb}.`);
  return db.tour.findUniqueOrThrow({ where: { id: tourId }, select: tourSelect });
}

export const unpublishTour = (userId: string, tourId: string) =>
  transition(userId, tourId, ["PUBLISHED"], { status: "DRAFT" }, "unpublished");

export const archiveTour = (userId: string, tourId: string) =>
  transition(
    userId,
    tourId,
    ["DRAFT", "PUBLISHED"],
    { status: "ARCHIVED", archivedAt: new Date() },
    "archived",
  );

export const restoreTour = (userId: string, tourId: string) =>
  transition(userId, tourId, ["ARCHIVED"], { status: "DRAFT", archivedAt: null }, "restored");
