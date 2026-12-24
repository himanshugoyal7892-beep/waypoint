import { json } from "@/server/http/respond";
import { adminRoute } from "@/server/http/route";
import { listVersions } from "@/server/services/tours";

export const GET = adminRoute<{ tourId: string }>(async (_req, { user, params }) =>
  json({ versions: await listVersions(user.id, params.tourId) }),
);
