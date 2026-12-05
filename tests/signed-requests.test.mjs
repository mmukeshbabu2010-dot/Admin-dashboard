import test from "node:test";
import assert from "node:assert/strict";
import {
  SIGNED_REQUEST_HEADERS,
  SIGNED_REQUEST_MAX_BODY_BYTES,
  signDashboardRequest,
  verifyDashboardRequest,
} from "../security/signed-requests.mjs";

const secret = "test-only-secret-with-at-least-32-bytes";
const request = {
  keyId: "site-key-v1",
  siteId: "site_123",
  actorId: "user_456",
  method: "GET",
  path: "/api/v1/sites/site_123/capabilities",
  body: "",
  timestamp: 1_800_000_000,
  nonce: "abcdefghijklmnopQRSTUV",
};

function nonceStore() {
  const used = new Set();
  return async ({ siteId, keyId, nonce, verifiedAt }) => {
    const value = `${siteId}:${keyId}:${nonce}`;
    if (used.has(value)) return { accepted: false };
    used.add(value);
    return { accepted: true, consumedAt: verifiedAt };
  };
}

async function signed(overrides = {}) {
  return signDashboardRequest({ secret, ...request, ...overrides });
}

async function verify(headers, overrides = {}) {
  const { now: fixedNow = request.timestamp, ...options } = overrides;
  return verifyDashboardRequest({
    headers,
    method: request.method,
    path: request.path,
    body: request.body,
    expectedSiteId: request.siteId,
    keys: { [request.keyId]: { siteId: request.siteId, secret } },
    clock: () => fixedNow,
    consumeNonce: nonceStore(),
    ...options,
  });
}

test("signs and verifies a site-scoped request with its authenticated actor", async () => {
  const headers = await signed();
  const result = await verify(headers);
  assert.deepEqual({ siteId: result.siteId, actorId: result.actorId, keyId: result.keyId }, {
    siteId: request.siteId, actorId: request.actorId, keyId: request.keyId,
  });
  assert.equal(Object.hasOwn(headers, "secret"), false);
});

test("generates a fresh nonce when the caller does not provide one", async () => {
  const headers = await signed({ nonce: undefined });
  assert.match(headers[SIGNED_REQUEST_HEADERS.nonce], /^[A-Za-z0-9_-]{20,64}$/);
});

test("rejects a modified body, method, lowercase method or path", async () => {
  const headers = await signed({ body: "original" });
  await assert.rejects(verify(headers, { body: "modified" }), { code: "invalid_signature" });
  await assert.rejects(verify(headers, { method: "POST", body: "original" }), { code: "invalid_signature" });
  await assert.rejects(verify(headers, { method: "get", body: "original" }), { code: "invalid_signed_request" });
  await assert.rejects(signed({ method: "get" }), /HTTP method must be uppercase/);
  await assert.rejects(verify(headers, { path: "/api/v1/sites/site_123/health", body: "original" }), { code: "invalid_signature" });
});

test("prevents a site's key from authenticating another site's actor assertion", async () => {
  const siteB = {
    ...request,
    siteId: "site_B",
    actorId: "user_B",
    path: "/api/v1/sites/site_B/capabilities",
  };
  const headers = await signed(siteB);
  await assert.rejects(verifyDashboardRequest({
    headers,
    method: siteB.method,
    path: siteB.path,
    body: siteB.body,
    expectedSiteId: siteB.siteId,
    keys: { [request.keyId]: { siteId: request.siteId, secret } },
    clock: () => siteB.timestamp,
    consumeNonce: nonceStore(),
  }), { code: "unknown_or_inactive_key" });
});

test("uses Node's built-in Web Crypto when the global crypto property is unavailable", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  try {
    Object.defineProperty(globalThis, "crypto", { configurable: true, writable: true, value: undefined });
    const headers = await signed({ nonce: "node18fallbacknonce123456" });
    const result = await verify(headers);
    assert.equal(result.siteId, request.siteId);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "crypto", descriptor);
    else delete globalThis.crypto;
  }
});

test("rejects a request scoped to a different site", async () => {
  const headers = await signed();
  await assert.rejects(verify(headers, { expectedSiteId: "site_other" }), { code: "site_mismatch" });
});

test("rejects stale and excessively future-dated requests", async () => {
  const stale = await signed({ timestamp: request.timestamp - 61 });
  await assert.rejects(verify(stale), { code: "request_expired" });
  const future = await signed({ timestamp: request.timestamp + 61 });
  await assert.rejects(verify(future), { code: "request_expired" });
});

test("rejects a replayed nonce after the first successful verification", async () => {
  const headers = await signed();
  const consumeNonce = nonceStore();
  const options = { consumeNonce };
  await verify(headers, options);
  await assert.rejects(verify(headers, options), { code: "replayed_request" });
});

test("requires a replay store and never silently falls back to process memory", async () => {
  const headers = await signed();
  await assert.rejects(verifyDashboardRequest({
    headers, method: request.method, path: request.path, expectedSiteId: request.siteId,
    keys: { [request.keyId]: { siteId: request.siteId, secret } }, clock: () => request.timestamp,
  }), /durable atomic consumeNonce callback is required/);
});

test("fails closed when the durable replay store is unavailable", async () => {
  const headers = await signed();
  await assert.rejects(verify(headers, { consumeNonce: async () => { throw new Error("database unavailable"); } }), {
    code: "replay_store_unavailable",
    status: 503,
  });
});

test("passes a replay-store expiry that covers the accepted timestamp window", async () => {
  const headers = await signed();
  let stored;
  await verify(headers, {
    clock: () => request.timestamp + 10,
    consumeNonce: async (entry) => { stored = entry; return { accepted: true, consumedAt: entry.verifiedAt }; },
  });
  assert.equal(stored.expiresAt, request.timestamp + 76);
  assert.equal(stored.verifiedAt, request.timestamp + 10);
  assert.equal(stored.storeClockToleranceSeconds, 5);
});

test("rechecks freshness after asynchronous signature verification", async () => {
  const headers = await signed();
  let calls = 0;
  let nonceConsumed = false;
  await assert.rejects(verify(headers, {
    clock: () => (calls++ === 0 ? request.timestamp : request.timestamp + 61),
    consumeNonce: async () => { nonceConsumed = true; return { accepted: true, consumedAt: request.timestamp + 61 }; },
  }), { code: "request_expired" });
  assert.equal(nonceConsumed, false);
});

test("rejects a replay-store acknowledgement committed after its exclusive expiry", async () => {
  const headers = await signed();
  await assert.rejects(verify(headers, {
    consumeNonce: async (entry) => ({ accepted: true, consumedAt: entry.expiresAt }),
  }), { code: "replay_store_clock_invalid", status: 503 });
});

test("rejects a replay store whose clock differs beyond the allowed tolerance", async () => {
  const headers = await signed();
  await assert.rejects(verify(headers, {
    consumeNonce: async (entry) => ({ accepted: true, consumedAt: entry.verifiedAt + entry.storeClockToleranceSeconds + 1 }),
  }), { code: "replay_store_clock_invalid", status: 503 });
});

test("supports a key ring and enforces key validity windows", async () => {
  const headers = await signed();
  const valid = await verify(headers, { keys: new Map([[request.keyId, { siteId: request.siteId, secret, notBefore: request.timestamp - 5, notAfter: request.timestamp + 5 }]]) });
  assert.equal(valid.keyId, request.keyId);
  await assert.rejects(verify(headers, { keys: { [request.keyId]: { siteId: request.siteId, secret, notBefore: request.timestamp + 1 } } }), { code: "unknown_or_inactive_key" });
  await assert.rejects(verify(headers, { keys: { [request.keyId]: { siteId: request.siteId, secret, notAfter: request.timestamp - 1 } } }), { code: "unknown_or_inactive_key" });
});

test("rejects oversized bodies and unsafe request paths", async () => {
  await assert.rejects(signed({ body: "x".repeat(SIGNED_REQUEST_MAX_BODY_BYTES + 1) }), /too large/);
  await assert.rejects(signed({ path: "/api/../admin" }), /not canonical|Unsafe path segment/);
  await assert.rejects(signed({ path: "//example.com/admin" }), /safe origin-relative/);
});

test("rejects malformed headers and short secrets", async () => {
  await assert.rejects(signDashboardRequest({ ...request, secret: "too-short" }), /at least 32 bytes/);
  const headers = { ...(await signed()) };
  delete headers[SIGNED_REQUEST_HEADERS.signature];
  await assert.rejects(verify(headers), { code: "invalid_signature" });
});
