import { LIMITS } from "@waypoint/shared";
import { z } from "zod";
import { findVisitorByUserId } from "@/server/analytics/visitors";
import { readJsonBody } from "@/server/http/body";
import { json } from "@/server/http/respond";
import { adminRoute } from "@/server/http/route";

const lookupSchema = z.object({ userId: z.string().max(200) });

// POST (not GET) so the customer code never appears in a URL, a log or browser history.
// It is hashed with the project salt to find the visitor, then discarded.
export const POST = adminRoute<{ projectId: string }>(async (req, { user, params }) => {
  const { userId } = await readJsonBody(req, lookupSchema, LIMITS.adminBodyBytes);
  return json({ visitor: await findVisitorByUserId(user.id, params.projectId, userId) });
});
