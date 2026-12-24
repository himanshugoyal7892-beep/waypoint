import "server-only";
import { Prisma } from "@prisma/client";
import {
  resolveTourOrigins,
  type CreateProjectInput,
  type UpdateProjectInput,
} from "@waypoint/shared";
import { generatePublicKey } from "../crypto";
import { db } from "../db";
import { ApiError } from "../http/errors";
import { ownProject } from "../ownership";

export const projectSelect = {
  id: true,
  name: true,
  domain: true,
  allowedOrigins: true,
  tourOrigins: true,
  publicKey: true,
  identitySource: true,
  identityKey: true,
  maxAutoToursPerVisit: true,
  themeColor: true,
  tipStyle: true,
  tipCorners: true,
  tipProgress: true,
  tipFont: true,
  tipBackdrop: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ProjectSelect;

export async function listProjects(userId: string) {
  return db.project.findMany({
    where: { createdById: userId },
    orderBy: { createdAt: "desc" },
    select: {
      ...projectSelect,
      _count: { select: { tours: true } },
      tours: { where: { status: "PUBLISHED" }, select: { id: true } },
    },
  });
}

export async function createProject(userId: string, input: CreateProjectInput) {
  // Retry on the (astronomically unlikely) public key collision.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await db.project.create({
        data: {
          ...input,
          // New projects show tours on every website they allow.
          tourOrigins: input.allowedOrigins,
          publicKey: generatePublicKey(),
          createdById: userId,
        },
        select: projectSelect,
      });
    } catch (err) {
      const collided =
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002" &&
        String(err.meta?.target ?? "").includes("publicKey");
      if (!collided || attempt === 2) throw err;
    }
  }
  throw new Error("unreachable");
}

export async function getProject(userId: string, projectId: string) {
  await ownProject(userId, projectId);
  return db.project.findUniqueOrThrow({
    where: { id: projectId },
    select: {
      ...projectSelect,
      tours: {
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          name: true,
          status: true,
          updatedAt: true,
          _count: { select: { steps: true } },
        },
      },
    },
  });
}

export async function updateProject(userId: string, projectId: string, input: UpdateProjectInput) {
  await ownProject(userId, projectId);
  const data: Prisma.ProjectUpdateInput = { ...input };
  if (input.allowedOrigins !== undefined || input.tourOrigins !== undefined) {
    const current = await db.project.findUniqueOrThrow({
      where: { id: projectId },
      select: { allowedOrigins: true, tourOrigins: true },
    });
    const r = resolveTourOrigins(current, input);
    if (!r.ok)
      throw new ApiError(422, "VALIDATION_ERROR", "Tours can only show on allowed websites.", [
        {
          path: "tourOrigins",
          message: `Add ${r.notAllowed.join(", ")} to the allowed origins first.`,
        },
      ]);
    data.tourOrigins = r.tourOrigins;
  }
  return db.project.update({ where: { id: projectId }, data, select: projectSelect });
}

export async function deleteProject(userId: string, projectId: string) {
  await ownProject(userId, projectId);
  await db.project.delete({ where: { id: projectId } });
}
