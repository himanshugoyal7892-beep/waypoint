import "server-only";
import type { NextRequest } from "next/server";
import { PUBLIC_KEY_PATTERN } from "@waypoint/shared/limits";
import { ApiError } from "../http/errors";
import { json, toErrorResponse } from "../http/respond";
import { enforceRateLimit } from "../rate-limit";
import { assertIntegrationAuth } from "./auth";

type RouteContext<P> = { params: Promise<P> };

/**
 * Wrapper for /api/integration/v1: bearer secret, rate limit, input checks, JSON with no caching.
 * No CORS headers on purpose: browsers can't call these; only the Medusa server can.
 */
export function integrationRoute<P extends { publicKey: string } & Record<string, string>>(
  handler: (req: NextRequest, params: P) => Promise<unknown>,
) {
  return async (req: NextRequest, ctx: RouteContext<P>): Promise<Response> => {
    try {
      assertIntegrationAuth(req);
      await enforceRateLimit("integration", req, "medusa");
      const params = await ctx.params;
      if (!PUBLIC_KEY_PATTERN.test(params.publicKey))
        throw new ApiError(400, "VALIDATION_ERROR", "Invalid project public key.");
      if ("customerId" in params && !/^[\w.:@-]{1,128}$/.test(params.customerId))
        throw new ApiError(400, "VALIDATION_ERROR", "Invalid customer id.");
      return json(await handler(req, params));
    } catch (err) {
      return toErrorResponse(err);
    }
  };
}
