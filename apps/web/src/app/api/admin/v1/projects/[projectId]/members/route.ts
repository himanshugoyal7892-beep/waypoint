import { LIMITS } from "@waypoint/shared";
import { z } from "zod";
import { readJsonBody } from "@/server/http/body";
import { json } from "@/server/http/respond";
import { adminRoute } from "@/server/http/route";
import { addMember, listMembers } from "@/server/members/service";

const addSchema = z.object({ email: z.string().max(254), role: z.enum(["EDITOR", "VIEWER"]) });

export const GET = adminRoute<{ projectId: string }>(async (_req, { user, params }) =>
  json(await listMembers(user.id, params.projectId)),
);

// POST: share the project with someone by email (owner only).
export const POST = adminRoute<{ projectId: string }>(async (req, { user, params }) => {
  const input = await readJsonBody(req, addSchema, LIMITS.adminBodyBytes);
  return json({ member: await addMember(user.id, params.projectId, input) }, { status: 201 });
});
