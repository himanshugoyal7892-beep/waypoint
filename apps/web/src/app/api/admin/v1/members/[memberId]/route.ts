import { LIMITS } from "@waypoint/shared";
import { z } from "zod";
import { readJsonBody } from "@/server/http/body";
import { noContent } from "@/server/http/respond";
import { adminRoute } from "@/server/http/route";
import { removeMember, updateMemberRole } from "@/server/members/service";

const roleSchema = z.object({ role: z.enum(["EDITOR", "VIEWER"]) });

export const PATCH = adminRoute<{ memberId: string }>(async (req, { user, params }) => {
  const { role } = await readJsonBody(req, roleSchema, LIMITS.adminBodyBytes);
  await updateMemberRole(user.id, params.memberId, role);
  return noContent();
});

export const DELETE = adminRoute<{ memberId: string }>(async (_req, { user, params }) => {
  await removeMember(user.id, params.memberId);
  return noContent();
});
