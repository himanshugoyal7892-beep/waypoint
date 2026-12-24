import { sendTestAlert } from "@/server/alerts/service";
import { noContent } from "@/server/http/respond";
import { adminRoute } from "@/server/http/route";

// POST: send a test message to the project's alert webhook.
export const POST = adminRoute<{ projectId: string }>(async (_req, { user, params }) => {
  await sendTestAlert(user.id, params.projectId);
  return noContent();
});
