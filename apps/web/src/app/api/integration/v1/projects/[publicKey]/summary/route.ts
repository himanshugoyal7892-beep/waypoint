import { integrationRoute } from "@/server/integration/route";
import { integrationSummary } from "@/server/integration/service";

export const dynamic = "force-dynamic";

/** Medusa plugin: project overview with per-tour stats and health (last 30 days). */
export const GET = integrationRoute<{ publicKey: string }>(async (_req, params) =>
  integrationSummary(params.publicKey),
);
