import { json } from "@/server/http/respond";
import { adminRoute } from "@/server/http/route";
import { restoreVersion } from "@/server/services/tours";

// POST: put a published version's settings and steps back.
export const POST = adminRoute<{ tourId: string; versionId: string }>(
  async (_req, { user, params }) =>
    json(await restoreVersion(user.id, params.tourId, params.versionId)),
);
