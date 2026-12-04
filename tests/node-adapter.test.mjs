import test from "node:test";
import assert from "node:assert/strict";
import { createDashboardAdapter } from "../examples/node-adapter/handler.mjs";

function makeHandler(overrides = {}) {
  const deps = {
    authenticate: async () => ({ id: "user_1" }),
    resolveSite: async () => ({ id: "site_123" }),
    authorize: async () => true,
    getCapabilities: async () => ({ "pages.read": true }),
    dispatch: async (user, site, operation) => ({ status: "ok", actor: user.id, site: site.id, operation }),
    ...overrides,
  };
  return createDashboardAdapter(deps);
}
function invoke(handler, { method = "GET", url = "/api/v1/sites/site_123/capabilities" } = {}) {
  let status; let headers; let body;
  const response = { writeHead(code, value) { status = code; headers = value; }, end(value) { body = value; } };
  const request = { method, url };
  return handler(request, response).then(() => ({ status, headers, body: JSON.parse(body) }));
}

test("rejects unauthenticated requests", async () => {
  const result = await invoke(makeHandler({ authenticate: async () => null }));
  assert.equal(result.status, 401);
  assert.equal(result.body.error, "unauthenticated");
});

test("does not disclose sites the user cannot resolve", async () => {
  const result = await invoke(makeHandler({ resolveSite: async () => null }));
  assert.equal(result.status, 404);
  assert.equal(result.body.error, "site_not_found");
});

test("requires operation-level authorization before capability reads", async () => {
  const result = await invoke(makeHandler({ authorize: async (_user, _site, operation) => operation !== "capabilities.read" }));
  assert.equal(result.status, 403);
  assert.equal(result.body.error, "forbidden");
});

test("returns only validated boolean capabilities after authorization", async () => {
  const result = await invoke(makeHandler({ getCapabilities: async () => ({ "pages.read": true, "orders.refund": false }) }));
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.capabilities, { "pages.read": true, "orders.refund": false });
});

test("rejects malformed capability payloads without exposing internals", async () => {
  const result = await invoke(makeHandler({ getCapabilities: async () => ({ "pages.read": "yes" }) }));
  assert.equal(result.status, 500);
  assert.deepEqual(result.body, { error: "adapter_error" });
});

test("requires operation-level authorization before health dispatch", async () => {
  const result = await invoke(makeHandler({ authorize: async (_user, _site, operation) => operation !== "health.read" }), { url: "/api/v1/sites/site_123/health" });
  assert.equal(result.status, 403);
});

test("passes the authenticated actor into the health dispatcher", async () => {
  const result = await invoke(makeHandler(), { url: "/api/v1/sites/site_123/health" });
  assert.equal(result.status, 200);
  assert.equal(result.body.actor, "user_1");
  assert.equal(result.body.operation, "health.read");
});

test("rejects unsupported methods and routes", async () => {
  const result = await invoke(makeHandler(), { method: "POST" });
  assert.equal(result.status, 404);
});
