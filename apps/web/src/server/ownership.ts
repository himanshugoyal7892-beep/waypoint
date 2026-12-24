import "server-only";
import {
  assertProjectOwner,
  assertStepOwner,
  assertTourOwner,
  type Access,
  type OwnershipStore,
} from "./authz";
import { db } from "./db";

// Adapts the Prisma client to the narrow OwnershipStore interface (explicit wrappers avoid
// relying on structural compatibility with Prisma's generic method signatures).
const store: OwnershipStore = {
  project: { findFirst: (args) => db.project.findFirst(args) },
  tour: { findFirst: (args) => db.tour.findFirst(args) },
  tourStep: { findFirst: (args) => db.tourStep.findFirst(args) },
};

/** Default "edit": owner or editor. Reads pass "view"; members and deleting pass "owner". */
export const ownProject = (userId: string, projectId: string, need: Access = "edit") =>
  assertProjectOwner(store, userId, projectId, need);
export const ownTour = (userId: string, tourId: string, need: Access = "edit") =>
  assertTourOwner(store, userId, tourId, need);
export const ownStep = (userId: string, stepId: string, need: Access = "edit") =>
  assertStepOwner(store, userId, stepId, need);
