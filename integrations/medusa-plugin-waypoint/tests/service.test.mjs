// Unit tests for the plugin's Waypoint client. Run after `npm run build`: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Service = require("../.medusa/server/src/modules/waypoint/service.js").default;

const good = {
  waypointUrl: "https://waypoint.example.com/",
  projectKey: "pk_abcdefghijklmnopqrstuvwx",
  integrationSecret: "s".repeat(40),
};

test("lists missing settings in plain names", () => {
  const svc = new Service(
    {},
    { waypointUrl: "nope", projectKey: "bad", integrationSecret: "short" },
  );
  assert.deepEqual(svc.missingSettings(), [
    "WAYPOINT_URL",
    "WAYPOINT_PROJECT_KEY",
    "WAYPOINT_INTEGRATION_SECRET",
  ]);
  assert.deepEqual(new Service({}, good).missingSettings(), []);
});

test("picks the customer value the storefront sends", () => {
  assert.equal(new Service({}, good).customerIdentifier({ id: "cus_1" }), "cus_1");
  const meta = new Service({}, { ...good, customerIdField: "metadata.customer_code" });
  assert.equal(meta.customerIdentifier({ id: "cus_1", metadata: { customer_code: 4021 } }), "4021");
  assert.equal(meta.customerIdentifier({ id: "cus_1", metadata: {} }), null);
});

test("sends the secret as a bearer header to the right URL", async () => {
  let seen;
  globalThis.fetch = async (url, init) => {
    seen = { url, auth: init.headers.authorization };
    return new Response(JSON.stringify({ tours: [] }), { status: 200 });
  };
  await new Service({}, good).getSummary();
  assert.equal(
    seen.url,
    "https://waypoint.example.com/api/integration/v1/projects/pk_abcdefghijklmnopqrstuvwx/summary",
  );
  assert.equal(seen.auth, `Bearer ${"s".repeat(40)}`);
  await new Service({}, good).getCustomerTours("a/b c");
  assert.match(seen.url, /customers\/a%2Fb%20c\/tours$/);
});

test("turns Waypoint errors into clear messages", async () => {
  for (const [status, re] of [
    [401, /rejected the integration secret/],
    [404, /no project/],
    [500, /error \(500\)/],
  ]) {
    globalThis.fetch = async () => new Response("{}", { status });
    await assert.rejects(new Service({}, good).getSummary(), re);
  }
  globalThis.fetch = async () => {
    throw new Error("ECONNREFUSED");
  };
  await assert.rejects(new Service({}, good).getSummary(), /Couldn't reach Waypoint/);
  await assert.rejects(new Service({}, { waypointUrl: "" }).getSummary(), /isn't set up yet/);
});
