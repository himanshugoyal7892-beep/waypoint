import { resolveAlert } from "@/server/alerts/service";
import { noContent } from "@/server/http/respond";
import { adminRoute } from "@/server/http/route";

// POST: "Mark fixed".
export const POST = adminRoute<{ alertId: string }>(async (_req, { user, params }) => {
  await resolveAlert(user.id, params.alertId);
  return noContent();
});
