import {
  PUBLIC_KEY_PATTERN,
  isOriginAllowed,
  publicToursQuerySchema,
  type PublicToursResponse,
} from "@waypoint/shared";
import type { NextRequest } from "next/server";
import { ApiError } from "@/server/http/errors";
import { json, noContent, toErrorResponse } from "@/server/http/respond";
import { PUBLIC_TOURS_CORS, corsHeaders, requestOrigin } from "@/server/public/cors-core";
import { getEligibleTours, publicIdentity, resolvePublicProject } from "@/server/public/tours";
import { enforceRateLimit } from "@/server/rate-limit";

type Ctx = { params: Promise<{ publicKey: string }> };

export const dynamic = "force-dynamic";

// GET /api/public/v1/projects/{publicKey}/tours?path=/products/x
export async function GET(req: NextRequest, ctx: Ctx) {
  const origin = requestOrigin(req.headers, req.url);
  let cors = corsHeaders(origin, false);
  try {
    const { publicKey } = await ctx.params;
    if (!PUBLIC_KEY_PATTERN.test(publicKey))
      throw new ApiError(400, "VALIDATION_ERROR", "Invalid project key.");
    await enforceRateLimit("public_tours", req, publicKey);
    const { path } = publicToursQuerySchema.parse({
      path: req.nextUrl.searchParams.get("path") ?? undefined,
    });
    const project = await resolvePublicProject(publicKey, origin);
    cors = corsHeaders(origin, true, PUBLIC_TOURS_CORS);
    const body: PublicToursResponse = {
      // Tours only start on the websites switched on under "Where tours show". Other allowed
      // websites (e.g. production while testing on UAT) get none.
      tours: isOriginAllowed(origin, project.tourOrigins)
        ? await getEligibleTours(project.id, path)
        : [],
      identity: publicIdentity(project),
      settings: {
        maxAutoToursPerVisit: project.maxAutoToursPerVisit,
        themeColor: project.themeColor,
        tip: {
          style: project.tipStyle,
          corners: project.tipCorners,
          progress: project.tipProgress,
          font: project.tipFont,
          backdrop: project.tipBackdrop,
        },
      },
    };
    return json(body, {
      headers: {
        ...cors,
        "Cache-Control": "public, max-age=0, s-maxage=20, stale-while-revalidate=40",
      },
    });
  } catch (err) {
    return toErrorResponse(err, cors);
  }
}

export async function OPTIONS(req: NextRequest, ctx: Ctx) {
  const origin = req.headers.get("origin");
  try {
    const { publicKey } = await ctx.params;
    if (!PUBLIC_KEY_PATTERN.test(publicKey)) return noContent(corsHeaders(origin, false));
    await resolvePublicProject(publicKey, origin);
    return noContent(corsHeaders(origin, true, PUBLIC_TOURS_CORS));
  } catch {
    return noContent(corsHeaders(origin, false));
  }
}
