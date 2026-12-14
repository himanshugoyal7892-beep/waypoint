import { integrationRoute } from "@/server/integration/route";
import { integrationCustomerTours } from "@/server/integration/service";

export const dynamic = "force-dynamic";

/** Medusa plugin: which tours one customer has seen, finished or skipped. */
export const GET = integrationRoute<{ publicKey: string; customerId: string }>(
  async (_req, params) => integrationCustomerTours(params.publicKey, params.customerId),
);
