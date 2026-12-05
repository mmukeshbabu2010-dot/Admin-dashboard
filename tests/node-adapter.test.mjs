import test from "node:test";
import assert from "node:assert/strict";
import { createDashboardAdapter } from "../examples/node-adapter/handler.mjs";
import { signDashboardRequest, verifyDashboardRequest } from "../security/signed-requests.mjs";

function makeHandler(overrides = {}) {
  const deps = {
    verifyRequest: async (_request, { siteId }) => ({ siteId, actorId: "user_1" }),
    resolveSite: async () => ({ id: "site_123" }),
    authorize: async () => true,
    getCapabilities: async () => ({ "pages.read": true }),
    dispatch: async (user, site, operation) => ({ status: "ok", actor: user.id, site: site.id, operation }),
    ...overrides,
  };
  return createDashboardAdapter(deps);
}
function invoke(handler, { method = "GET", url = "/api/v1/sites/site_123/capabilities", headers = {} } = {}) {
  let status; let responseHeaders; let body;
  const response = { writeHead(code, value) { status = code; responseHeaders = value; }, end(value) { body = value; } };
  const request = { method, url, headers };
  return handler(request, response).then(() => ({ status, headers: responseHeaders, body: JSON.parse(body) }));
}

test("rejects unauthenticated requests", async () => {
  const result = await invoke(makeHandler({ verifyRequest: async () => null }));
  assert.equal(result.status, 401);
  assert.equal(result.body.error, "unauthenticated");
});

test("returns the same public authentication failure for missing site config and invalid signatures", async () => {
  const missingConfig = await invoke(makeHandler({ verifyRequest: async () => null }));
  const invalidSignature = await invoke(makeHandler({ verifyRequest: async () => {
    const error = new Error("invalid_signature"); error.status = 401; throw error;
  } }));
  assert.equal(missingConfig.status, 401);
  assert.equal(invalidSignature.status, 401);
  assert.deepEqual(missingConfig.body, invalidSignature.body);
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

test("passes the signed actor into the health dispatcher", async () => {
  const result = await invoke(makeHandler(), { url: "/api/v1/sites/site_123/health" });
  assert.equal(result.status, 200);
  assert.equal(result.body.actor, "user_1");
  assert.equal(result.body.operation, "health.read");
});

test("passes the exact route context to the signed-request verifier", async () => {
  let context;
  const result = await invoke(makeHandler({ verifyRequest: async (_request, value) => {
    context = value;
    return { siteId: value.siteId, actorId: "user_1" };
  } }));
  assert.equal(result.status, 200);
  assert.deepEqual(context, {
    siteId: "site_123",
    method: "GET",
    path: "/api/v1/sites/site_123/capabilities",
    body: new Uint8Array(),
  });
});

test("rejects a verified identity scoped to a different site", async () => {
  const result = await invoke(makeHandler({ verifyRequest: async () => ({ siteId: "site_other", actorId: "user_1" }) }));
  assert.equal(result.status, 401);
  assert.equal(result.body.error, "unauthenticated");
});

test("maps signature failures to 401 and replay-store outages to 503", async () => {
  const unauthorized = await invoke(makeHandler({ verifyRequest: async () => { const error = new Error("invalid_signature"); error.status = 401; throw error; } }));
  assert.equal(unauthorized.status, 401);
  const unavailable = await invoke(makeHandler({ verifyRequest: async () => { const error = new Error("replay_store_unavailable"); error.status = 503; throw error; } }));
  assert.equal(unavailable.status, 503);
  assert.deepEqual(unavailable.body, { error: "temporarily_unavailable" });
});

test("verifies a real signed request before resolving and authorizing the actor", async () => {
  const timestamp = 1_800_000_000;
  const key = "site-specific-test-key-with-32-bytes-minimum";
  const headers = await signDashboardRequest({
    secret: key,
    keyId: "site-key-v1",
    siteId: "site_123",
    actorId: "user_1",
    method: "GET",
    path: "/api/v1/sites/site_123/capabilities",
    body: new Uint8Array(),
    timestamp,
    nonce: "ZYXWVUTSRQPONMLKJIHGFE",
  });
  const used = new Set();
  const handler = makeHandler({
    verifyRequest: (request, context) => verifyDashboardRequest({
      headers: request.headers,
      ...context,
      expectedSiteId: context.siteId,
      keys: { "site-key-v1": { siteId: "site_123", secret: key } },
      clock: () => timestamp,
      consumeNonce: async ({ siteId, keyId, nonce, verifiedAt }) => {
        const value = `${siteId}:${keyId}:${nonce}`;
        if (used.has(value)) return { accepted: false };
        used.add(value);
        return { accepted: true, consumedAt: verifiedAt };
      },
    }),
  });
  const result = await invoke(handler, { headers });
  assert.equal(result.status, 200);
  assert.equal(result.body.capabilities["pages.read"], true);
});

test("rejects the same signed adapter request when its nonce is replayed", async () => {
  const timestamp = 1_800_000_000;
  const key = "site-specific-test-key-with-32-bytes-minimum";
  const headers = await signDashboardRequest({
    secret: key, keyId: "site-key-v1", siteId: "site_123", actorId: "user_1",
    method: "GET", path: "/api/v1/sites/site_123/capabilities", body: new Uint8Array(),
    timestamp, nonce: "abcdefghijklmnop123456",
  });
  const used = new Set();
  const handler = makeHandler({
    verifyRequest: (request, context) => verifyDashboardRequest({
      headers: request.headers, ...context, expectedSiteId: context.siteId,
      keys: { "site-key-v1": { siteId: "site_123", secret: key } }, clock: () => timestamp,
      consumeNonce: async ({ siteId, keyId, nonce, verifiedAt }) => {
        const value = `${siteId}:${keyId}:${nonce}`;
        if (used.has(value)) return { accepted: false };
        used.add(value);
        return { accepted: true, consumedAt: verifiedAt };
      },
    }),
  });
  assert.equal((await invoke(handler, { headers })).status, 200);
  const replay = await invoke(handler, { headers });
  assert.equal(replay.status, 401);
  assert.equal(replay.body.error, "unauthenticated");
});

test("rejects absolute-form request targets and unsigned GET bodies", async () => {
  let verified = false;
  const handler = makeHandler({ verifyRequest: async () => { verified = true; return { siteId: "site_123", actorId: "user_1" }; } });
  const absolute = await invoke(handler, { url: "https://outside.example/api/v1/sites/site_123/capabilities" });
  assert.equal(absolute.status, 400);
  const body = await invoke(handler, { headers: { "content-length": "1" } });
  assert.equal(body.status, 400);
  const transferEncoded = await invoke(handler, { headers: { "transfer-encoding": "chunked" } });
  assert.equal(transferEncoded.status, 400);
  const ambiguousPath = await invoke(handler, { url: "/api/v1/sites/site_123\\capabilities" });
  assert.equal(ambiguousPath.status, 400);
  assert.equal(verified, false);
});

test("rejects unsupported methods and routes", async () => {
  const result = await invoke(makeHandler(), { method: "POST" });
  assert.equal(result.status, 404);
});
