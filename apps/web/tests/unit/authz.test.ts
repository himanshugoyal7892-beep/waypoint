import { describe, expect, it } from "vitest";
import {
  assertProjectOwner,
  assertStepOwner,
  assertTourOwner,
  type OwnershipStore,
  type ProjectAccessWhere,
} from "@/server/authz";
import { ApiError } from "@/server/http/errors";

// In-memory fake that evaluates the same `where` filters Prisma would.
const projects = [
  { id: "p_alice", createdById: "u_alice" },
  { id: "p_bob", createdById: "u_bob" },
];
const tours = [
  { id: "t_alice", projectId: "p_alice" },
  { id: "t_bob", projectId: "p_bob" },
];
const steps = [
  { id: "s_alice", tourId: "t_alice" },
  { id: "s_bob", tourId: "t_bob" },
];
// Carol edits Alice's project; Dave can only view it.
const members = [
  { projectId: "p_alice", userId: "u_carol", role: "EDITOR" as const },
  { projectId: "p_alice", userId: "u_dave", role: "VIEWER" as const },
];
/** Evaluates a project access filter the way Prisma would. */
function allows(projectId: string, w: ProjectAccessWhere): boolean {
  const p = projects.find((x) => x.id === projectId);
  if (!p) return false;
  if ("createdById" in w) return p.createdById === w.createdById;
  const [own, viaMember] = w.OR;
  if (p.createdById === own.createdById) return true;
  const { userId, role } = viaMember.members.some;
  return members.some(
    (m) => m.projectId === projectId && m.userId === userId && role.in.includes(m.role),
  );
}
const projectOfTour = (tourId: string) => tours.find((t) => t.id === tourId)?.projectId ?? "";

const calls: unknown[] = [];
const store: OwnershipStore = {
  project: {
    findFirst: async ({ where }) => {
      calls.push(where);
      const { id, ...access } = where;
      const p = projects.find((x) => x.id === id && allows(x.id, access as ProjectAccessWhere));
      return p ? { id: p.id } : null;
    },
  },
  tour: {
    findFirst: async ({ where }) => {
      calls.push(where);
      const t = tours.find((x) => x.id === where.id && allows(x.projectId, where.project));
      return t ? { id: t.id, projectId: t.projectId } : null;
    },
  },
  tourStep: {
    findFirst: async ({ where }) => {
      calls.push(where);
      const s = steps.find(
        (x) => x.id === where.id && allows(projectOfTour(x.tourId), where.tour.project),
      );
      return s ? { id: s.id, tourId: s.tourId } : null;
    },
  },
};

async function expectNotFound(p: Promise<unknown>) {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(ApiError);
  expect((err as ApiError).status).toBe(404);
  expect((err as ApiError).code).toBe("NOT_FOUND");
}

describe("project ownership", () => {
  it("allows the owner", async () => {
    await expect(assertProjectOwner(store, "u_alice", "p_alice")).resolves.toEqual({
      id: "p_alice",
    });
  });
  it("returns 404 (not 403) for another user's project so ids can't be enumerated", async () => {
    await expectNotFound(assertProjectOwner(store, "u_alice", "p_bob"));
  });
  it("returns 404 for missing and malformed ids without querying", async () => {
    await expectNotFound(assertProjectOwner(store, "u_alice", "p_missing"));
    const before = calls.length;
    await expectNotFound(assertProjectOwner(store, "u_alice", "../etc"));
    await expectNotFound(assertProjectOwner(store, "u_alice", ""));
    expect(calls.length).toBe(before);
  });
  it("always filters by access in the query", async () => {
    await assertProjectOwner(store, "u_bob", "p_bob", "owner");
    expect(calls.at(-1)).toEqual({ id: "p_bob", createdById: "u_bob" });
  });
});

describe("tour ownership", () => {
  it("allows the owner and returns the project id", async () => {
    await expect(assertTourOwner(store, "u_alice", "t_alice")).resolves.toEqual({
      id: "t_alice",
      projectId: "p_alice",
    });
  });
  it("denies other users", async () => {
    await expectNotFound(assertTourOwner(store, "u_bob", "t_alice"));
  });
  it("filters through the project's access rules", async () => {
    await assertTourOwner(store, "u_bob", "t_bob");
    expect(calls.at(-1)).toMatchObject({
      id: "t_bob",
      project: {
        OR: [
          { createdById: "u_bob" },
          { members: { some: { userId: "u_bob", role: { in: ["EDITOR"] } } } },
        ],
      },
    });
  });
});

describe("step ownership", () => {
  it("allows the owner and returns the tour id", async () => {
    await expect(assertStepOwner(store, "u_bob", "s_bob")).resolves.toEqual({
      id: "s_bob",
      tourId: "t_bob",
    });
  });
  it("denies other users", async () => {
    await expectNotFound(assertStepOwner(store, "u_alice", "s_bob"));
  });
});

describe("shared projects", () => {
  async function status(p: Promise<unknown>) {
    return p.then(
      () => 200,
      (e: ApiError) => e.status,
    );
  }
  it("lets an editor view and change, but not do owner-only things", async () => {
    expect(await status(assertProjectOwner(store, "u_carol", "p_alice", "view"))).toBe(200);
    expect(await status(assertTourOwner(store, "u_carol", "t_alice"))).toBe(200);
    expect(await status(assertStepOwner(store, "u_carol", "s_alice"))).toBe(200);
    expect(await status(assertProjectOwner(store, "u_carol", "p_alice", "owner"))).toBe(403);
  });
  it("lets a viewer look, and says clearly they can't change anything", async () => {
    expect(await status(assertProjectOwner(store, "u_dave", "p_alice", "view"))).toBe(200);
    expect(await status(assertTourOwner(store, "u_dave", "t_alice", "view"))).toBe(200);
    expect(await status(assertTourOwner(store, "u_dave", "t_alice"))).toBe(403);
    expect(await status(assertStepOwner(store, "u_dave", "s_alice"))).toBe(403);
  });
  it("still hides other projects completely", async () => {
    expect(await status(assertProjectOwner(store, "u_carol", "p_bob", "view"))).toBe(404);
    expect(await status(assertTourOwner(store, "u_dave", "t_bob"))).toBe(404);
  });
});
