import "server-only";
import { timingSafeEqual } from "node:crypto";
import { env } from "../env";
import { ApiError } from "../http/errors";

/**
 * Server-to-server auth for the Medusa plugin: `Authorization: Bearer <WAYPOINT_INTEGRATION_SECRET>`.
 * Compared in constant time. The secret lives only in the two servers' environment variables
 * and is never sent to a browser.
 */
export function assertIntegrationAuth(req: Request) {
  const secret = env().WAYPOINT_INTEGRATION_SECRET;
  if (!secret)
    throw new ApiError(
      503,
      "NOT_FOUND",
      "The integration API is turned off. Set WAYPOINT_INTEGRATION_SECRET to turn it on.",
    );
  const header = req.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  if (a.length !== b.length || !timingSafeEqual(a, b))
    throw new ApiError(401, "UNAUTHENTICATED", "Invalid integration token.");
}
