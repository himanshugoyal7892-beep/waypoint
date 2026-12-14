import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { WAYPOINT_MODULE } from "../../../../modules/waypoint";
import type WaypointModuleService from "../../../../modules/waypoint/service";

/**
 * GET /admin/waypoint/summary: tours, health and 30-day numbers for the Product tours page.
 * Under /admin, so Medusa only lets signed-in admin users call it.
 */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const waypoint = req.scope.resolve<WaypointModuleService>(WAYPOINT_MODULE);
  const missing = waypoint.missingSettings();
  if (missing.length) {
    res.json({ configured: false, missing });
    return;
  }
  res.json({ configured: true, summary: await waypoint.getSummary() });
}
