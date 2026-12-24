import { listOpenAlerts } from "@/server/alerts/service";
import { json } from "@/server/http/respond";
import { adminRoute } from "@/server/http/route";

// GET: open alerts (tour steps that keep failing to find their element).
export const GET = adminRoute<{ projectId: string }>(async (_req, { user, params }) =>
  json({ alerts: await listOpenAlerts(user.id, params.projectId) }),
);
