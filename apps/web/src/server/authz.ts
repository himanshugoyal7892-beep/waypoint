import { RESOURCE_ID_PATTERN } from "@waypoint/shared";
import { ApiError, notFound } from "./http/errors";

/**
 * Access checks. Every admin read/write of a project, tour or step goes through one of these.
 * The access filter is part of the database query itself, so a resource that exists but that
 * the user can't see is indistinguishable from one that doesn't exist (404).
 *
 * Levels: "view" (owner, editors and viewers), "edit" (owner and editors), "owner" (only the
 * person who created the project: members, deleting it). A viewer asking to change something
 * gets a clear 403 instead of a 404.
 *
 * The store interface is the minimal slice of the Prisma client used, which keeps this
 * module unit-testable without a database.
 */
export type Access = "view" | "edit" | "owner";

export type ProjectAccessWhere =
  | { createdById: string }
  | {
      OR: [
        { createdById: string },
        { members: { some: { userId: string; role: { in: ("EDITOR" | "VIEWER")[] } } } },
      ];
    };

export function projectAccessWhere(userId: string, need: Access): ProjectAccessWhere {
  if (need === "owner") return { createdById: userId };
  return {
    OR: [
      { createdById: userId },
      {
        members: {
          some: { userId, role: { in: need === "view" ? ["EDITOR", "VIEWER"] : ["EDITOR"] } },
        },
      },
    ],
  };
}

export interface OwnershipStore {
  project: {
    findFirst(args: {
      where: { id: string } & ProjectAccessWhere;
      select: { id: true };
    }): Promise<{ id: string } | null>;
  };
  tour: {
    findFirst(args: {
      where: { id: string; project: ProjectAccessWhere };
      select: { id: true; projectId: true };
    }): Promise<{ id: string; projectId: string } | null>;
  };
  tourStep: {
    findFirst(args: {
      where: { id: string; tour: { project: ProjectAccessWhere } };
      select: { id: true; tourId: true };
    }): Promise<{ id: string; tourId: string } | null>;
  };
}

function validId(id: unknown): id is string {
  return typeof id === "string" && RESOURCE_ID_PATTERN.test(id);
}

const readOnly = () =>
  new ApiError(
    403,
    "FORBIDDEN",
    "You can view this project but not change it. Ask the project owner for edit access.",
  );

export async function assertProjectOwner(
  store: OwnershipStore,
  userId: string,
  projectId: string,
  need: Access = "edit",
) {
  if (!validId(projectId)) throw notFound("Project");
  const find = (n: Access) =>
    store.project.findFirst({
      where: { id: projectId, ...projectAccessWhere(userId, n) },
      select: { id: true },
    });
  const row = await find(need);
  if (row) return row;
  if (need !== "view" && (await find("view"))) throw readOnly();
  throw notFound("Project");
}

export async function assertTourOwner(
  store: OwnershipStore,
  userId: string,
  tourId: string,
  need: Access = "edit",
) {
  if (!validId(tourId)) throw notFound("Tour");
  const find = (n: Access) =>
    store.tour.findFirst({
      where: { id: tourId, project: projectAccessWhere(userId, n) },
      select: { id: true, projectId: true },
    });
  const row = await find(need);
  if (row) return row;
  if (need !== "view" && (await find("view"))) throw readOnly();
  throw notFound("Tour");
}

export async function assertStepOwner(
  store: OwnershipStore,
  userId: string,
  stepId: string,
  need: Access = "edit",
) {
  if (!validId(stepId)) throw notFound("Step");
  const find = (n: Access) =>
    store.tourStep.findFirst({
      where: { id: stepId, tour: { project: projectAccessWhere(userId, n) } },
      select: { id: true, tourId: true },
    });
  const row = await find(need);
  if (row) return row;
  if (need !== "view" && (await find("view"))) throw readOnly();
  throw notFound("Step");
}
