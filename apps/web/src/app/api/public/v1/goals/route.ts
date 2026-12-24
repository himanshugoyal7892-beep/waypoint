import { LIMITS, goalBatchSchema } from "@waypoint/shared";
import type { NextRequest } from "next/server";
import { db } from "@/server/db";
import { readBeaconBody } from "@/server/http/body";
import { json, noContent, toErrorResponse } from "@/server/http/respond";
import { PUBLIC_EVENTS_CORS, corsHeaders } from "@/server/public/cors-core";
import { ingestGoals } from "@/server/public/events";
import { isKnownOrigin } from "@/server/public/known-origin";
import { resolvePublicProject } from "@/server/public/tours";
import { enforceRateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

/**
 * POST /api/public/v1/goals (text/plain JSON, like events): goals reached on the site, i.e.
 * data layer events the project counts. Only the event name is sent, never its data.
 */
export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  let cors = corsHeaders(origin, false);
  try {
    await enforceRateLimit("public_ip", req, "goals");
    const batch = await readBeaconBody(req, goalBatchSchema, LIMITS.publicBodyBytes);
    const project = await resolvePublicProject(batch.projectKey, origin);
    cors = corsHeaders(origin, true, PUBLIC_EVENTS_CORS);
    await enforceRateLimit("public_events", req, batch.projectKey, cors);
    const p = await db.project.findUniqueOrThrow({
      where: { id: project.id },
      select: { id: true, goalEvents: true },
    });
    return json(await ingestGoals(p, batch.goals), { status: 202, headers: cors });
  } catch (err) {
    return toErrorResponse(err, cors);
  }
}

export async function OPTIONS(req: NextRequest) {
  const origin = req.headers.get("origin");
  return noContent(corsHeaders(origin, await isKnownOrigin(origin), PUBLIC_EVENTS_CORS));
}
