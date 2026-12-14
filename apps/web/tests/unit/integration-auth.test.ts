import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SECRET = "x".repeat(40);

async function load(secret: string | undefined) {
  vi.resetModules();
  process.env.DATABASE_URL ??= "postgresql://x:y@localhost:5432/z";
  if (secret === undefined) delete process.env.WAYPOINT_INTEGRATION_SECRET;
  else process.env.WAYPOINT_INTEGRATION_SECRET = secret;
  return import("@/server/integration/auth");
}
const req = (auth?: string) =>
  new Request("http://localhost/api/integration/v1/projects/pk_x/summary", {
    headers: auth ? { authorization: auth } : {},
  });

describe("integration API auth", () => {
  const saved = process.env.WAYPOINT_INTEGRATION_SECRET;
  beforeEach(() => vi.resetModules());
  afterEach(() => {
    if (saved === undefined) delete process.env.WAYPOINT_INTEGRATION_SECRET;
    else process.env.WAYPOINT_INTEGRATION_SECRET = saved;
  });

  it("accepts the exact bearer secret", async () => {
    const { assertIntegrationAuth } = await load(SECRET);
    expect(() => assertIntegrationAuth(req(`Bearer ${SECRET}`))).not.toThrow();
  });

  it("rejects a missing, wrong or differently sized secret", async () => {
    const { assertIntegrationAuth } = await load(SECRET);
    for (const h of [undefined, "Bearer nope", `Bearer ${SECRET}x`, SECRET, `Basic ${SECRET}`])
      expect(() => assertIntegrationAuth(req(h))).toThrow(expect.objectContaining({ status: 401 }));
  });

  it("is off until a secret is configured", async () => {
    const { assertIntegrationAuth } = await load(undefined);
    expect(() => assertIntegrationAuth(req(`Bearer ${SECRET}`))).toThrow(
      expect.objectContaining({ status: 503 }),
    );
  });
});
