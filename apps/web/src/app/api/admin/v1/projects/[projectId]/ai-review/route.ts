import { aiDemoMode, aiReviewProject } from "@/server/ai/service";
import { json } from "@/server/http/respond";
import { adminRoute } from "@/server/http/route";
import { enforceRateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// POST: review the project's weakest tours with AI.
export const POST = adminRoute<{ projectId: string }>(async (req, { user, params }) => {
  await enforceRateLimit("ai", req, `user:${user.id}`);
  return json({ reviews: await aiReviewProject(user.id, params.projectId), demo: aiDemoMode() });
});
