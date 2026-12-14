import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { WAYPOINT_MODULE } from "../../../../../../modules/waypoint";
import type WaypointModuleService from "../../../../../../modules/waypoint/service";

/**
 * GET /admin/waypoint/customers/:id/tours: the tours this customer has seen. The customer is
 * loaded here (not trusted from the browser) and turned into the id the storefront sends.
 */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const waypoint = req.scope.resolve<WaypointModuleService>(WAYPOINT_MODULE);
  const missing = waypoint.missingSettings();
  if (missing.length) {
    res.json({ configured: false, missing });
    return;
  }
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);
  const { data } = await query.graph({
    entity: "customer",
    fields: ["id", "metadata"],
    filters: { id: req.params.id },
  });
  const customer = data[0] as { id: string; metadata?: Record<string, unknown> | null } | undefined;
  if (!customer) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Customer not found.");

  const identifier = waypoint.customerIdentifier(customer);
  if (!identifier) {
    res.json({ configured: true, field: waypoint.customerIdField, history: null });
    return;
  }
  res.json({
    configured: true,
    field: waypoint.customerIdField,
    history: await waypoint.getCustomerTours(identifier),
  });
}
