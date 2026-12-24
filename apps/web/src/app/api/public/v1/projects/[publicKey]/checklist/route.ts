import { PUBLIC_KEY_PATTERN, VISITOR_KEY_PATTERN } from "@waypoint/shared";
import type { NextRequest } from "next/server";
import { ApiError } from "@/server/http/errors";
import { json, noContent, toErrorResponse } from "@/server/http/respond";
import { PUBLIC_TOURS_CORS, corsHeaders, requestOrigin } from "@/server/public/cors-core";
import { checklistFor } from "@/server/public/events";
import { isKnownOrigin } from "@/server/public/known-origin";
import { resolvePublicProject } from "@/server/public/tours";
import { enforceRateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/public/v1/projects/{publicKey}/checklist?vk=<visitor key>: the onboarding
 * checklist with each item done or not for this visitor (from goals they reached).
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ publicKey: string }> }) {
  const origin = requestOrigin(req.headers, req.url);
  let cors = corsHeaders(origin, false);
  try {
    const { publicKey } = await ctx.params;
    if (!PUBLIC_KEY_PATTERN.test(publicKey))
      throw new ApiError(400, "VALIDATION_ERROR", "Invalid project key.");
    await enforceRateLimit("public_tours", req, publicKey);
    const vk = req.nextUrl.searchParams.get("vk");
    const project = await resolvePublicProject(publicKey, origin);
    cors = corsHeaders(origin, true, PUBLIC_TOURS_CORS);
    const body = await checklistFor(project, vk && VISITOR_KEY_PATTERN.test(vk) ? vk : null);
    return json(body, { headers: { ...cors, "Cache-Control": "no-store" } });
  } catch (err) {
    return toErrorResponse(err, cors);
  }
}

export async function OPTIONS(req: NextRequest) {
  const origin = requestOrigin(req.headers, req.url);
  return noContent(corsHeaders(origin, await isKnownOrigin(origin), PUBLIC_TOURS_CORS));
}
