import "server-only";
import { db } from "../db";
import { ApiError } from "../http/errors";
import { ownProject } from "../ownership";

export type ProjectRole = "OWNER" | "EDITOR" | "VIEWER";

/** The signed-in user's role in a project (for showing or hiding edit controls). */
export async function projectRole(userId: string, projectId: string): Promise<ProjectRole | null> {
  const p = await db.project.findUnique({
    where: { id: projectId },
    select: { createdById: true, members: { where: { userId }, select: { role: true } } },
  });
  if (!p) return null;
  if (p.createdById === userId) return "OWNER";
  return p.members[0]?.role ?? null;
}

export async function listMembers(userId: string, projectId: string) {
  await ownProject(userId, projectId, "view");
  const p = await db.project.findUniqueOrThrow({
    where: { id: projectId },
    select: {
      createdBy: { select: { email: true, name: true } },
      members: {
        orderBy: { createdAt: "asc" },
        select: { id: true, email: true, role: true, userId: true, createdAt: true },
      },
    },
  });
  return {
    owner: p.createdBy,
    members: p.members.map((m) => ({
      id: m.id,
      email: m.email,
      role: m.role,
      joined: !!m.userId,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function addMember(
  userId: string,
  projectId: string,
  input: { email: string; role: "EDITOR" | "VIEWER" },
) {
  await ownProject(userId, projectId, "owner");
  const email = input.email.trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254)
    throw new ApiError(422, "VALIDATION_ERROR", "Enter a valid email address.", [
      { path: "email", message: "Enter a valid email address." },
    ]);
  const owner = await db.project.findUniqueOrThrow({
    where: { id: projectId },
    select: { createdBy: { select: { email: true } } },
  });
  if (owner.createdBy.email.toLowerCase() === email)
    throw new ApiError(422, "VALIDATION_ERROR", "That's the project owner.", [
      { path: "email", message: "That's the project owner." },
    ]);
  // Someone who already signed in with this email gets access straight away.
  const existing = await db.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { id: true },
  });
  return db.projectMember.upsert({
    where: { projectId_email: { projectId, email } },
    create: {
      projectId,
      email,
      role: input.role,
      userId: existing?.id ?? null,
      invitedById: userId,
    },
    update: { role: input.role },
    select: { id: true },
  });
}

export async function updateMemberRole(
  userId: string,
  memberId: string,
  role: "EDITOR" | "VIEWER",
) {
  const m = await db.projectMember.findUnique({
    where: { id: memberId },
    select: { projectId: true },
  });
  if (!m) throw new ApiError(404, "NOT_FOUND", "Member not found.");
  await ownProject(userId, m.projectId, "owner");
  await db.projectMember.update({ where: { id: memberId }, data: { role } });
}

export async function removeMember(userId: string, memberId: string) {
  const m = await db.projectMember.findUnique({
    where: { id: memberId },
    select: { projectId: true },
  });
  if (!m) throw new ApiError(404, "NOT_FOUND", "Member not found.");
  await ownProject(userId, m.projectId, "owner");
  await db.projectMember.delete({ where: { id: memberId } });
}
