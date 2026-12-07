import test from "node:test";
import assert from "node:assert/strict";
import { createDashboardRuntime } from "../server/runtime.mjs";

const WORKSPACE = "11111111-1111-4111-8111-111111111111";
const OTHER_WORKSPACE = "22222222-2222-4222-8222-222222222222";
const ORIGIN = "http://localhost:4173";
const env = {
  NODE_ENV: "development",
  DASHBOARD_DEPLOYMENT_MODE: "self-hosted",
  DASHBOARD_CONTROL_PLANE_PROVIDER: "postgres",
  DASHBOARD_AUTH_PROVIDER: "custom",
  DASHBOARD_AUTH_ADAPTER_MODULE: "./adapters/identity.mjs",
  DASHBOARD_DATABASE_PROVIDER: "postgres",
  DASHBOARD_DATABASE_URL: "postgres://dashboard:secret@localhost:5432/dashboard",
  DASHBOARD_PUBLIC_ORIGIN: ORIGIN,
  DASHBOARD_ALLOWED_ORIGINS: ORIGIN
};

function makeRuntime(overrides = {}) {
  const sessions = new Map();
  const revoked = [];
  const calls = { migrations: [], closed: 0, workspaces: [], sites: [] };
  const database = {
    async healthCheck() { return true; },
    async migrate(migrations) { calls.migrations.push(...migrations); return { count: migrations.length }; },
    async query() { return { rows: [] }; },
    async transaction(work) { return work(async () => ({ rows: [] })); },
    async close() { calls.closed += 1; }
  };
  const identity = {
    async bootstrap({ token, email }) { return token === "owner-bootstrap-token-long-enough-32-bytes" ? { id: "user-owner", email } : null; },
    async authenticate({ email, password }) {
      return email === "owner@example.com" && password === "correct-password" ? { id: "user-owner", email } : null;
    },
    async createSession(session) { sessions.set(session.id, { userId: session.userId, expiresAt: session.expiresAt }); },
    async readSession(id) { return sessions.get(id) || null; },
    async revokeSession(id) { revoked.push(id); sessions.delete(id); }
  };
  const controlPlane = {
    async listWorkspaces(userId) { calls.workspaces.push(userId); return userId === "user-owner" ? [{ id: WORKSPACE, name: "Owner workspace", role: "owner" }] : []; },
    async createWorkspace({ userId, name }) { return { id: WORKSPACE, name, role: "owner", createdBy: userId }; },
    async getWorkspaceMembership(userId, workspaceId) { return userId === "user-owner" && workspaceId === WORKSPACE ? { role: "owner" } : null; },
    async listSites(userId, workspaceId) { calls.sites.push([userId, workspaceId]); return [{ id: "site-1", name: "Portfolio" }]; },
    async createSite({ userId, workspaceId, name, siteUrl }) { return { id: "site-1", createdBy: userId, workspaceId, name, siteUrl }; },
    async getSiteMembership() { return null; },
    async recordAuditEvent() {}
  };
  return createDashboardRuntime({ env, database, identity, controlPlane, ...overrides }).then((runtime) => ({ runtime, sessions, revoked, calls }));
}
async function start(overrides = {}) {
  const fixture = await makeRuntime(overrides);
  const address = await fixture.runtime.start({ port: 0, host: "127.0.0.1" });
  const base = "http://127.0.0.1:" + address.port;
  return { ...fixture, base, async close() { await fixture.runtime.close(); } };
}
function jsonHeaders(cookie) {
  return { origin: ORIGIN, "content-type": "application/json", ...(cookie ? { cookie } : {}) };
}

test("runtime applies migrations and exposes a non-sensitive health endpoint", async () => {
  const app = await start();
  try {
    assert.ok(app.calls.migrations.length > 0);
    const response = await fetch(app.base + "/healthz");
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "ok" });
  } finally { await app.close(); }
});

test("login creates an HttpOnly SameSite cookie and does not expose a session token in JSON", async () => {
  const app = await start();
  try {
    const response = await fetch(app.base + "/api/auth/login", {
      method: "POST", headers: jsonHeaders(),
      body: JSON.stringify({ email: "owner@example.com", password: "correct-password" })
    });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).user, { id: "user-owner", email: "owner@example.com" });
    const cookie = response.headers.get("set-cookie");
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    assert.doesNotMatch(cookie, /secret|correct-password/);
    assert.equal(cookie.includes("Secure"), false);
  } finally { await app.close(); }
});

test("invalid credentials do not create a session", async () => {
  const app = await start();
  try {
    const response = await fetch(app.base + "/api/auth/login", {
      method: "POST", headers: jsonHeaders(),
      body: JSON.stringify({ email: "owner@example.com", password: "wrong" })
    });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "invalid_credentials" });
    assert.equal(app.sessions.size, 0);
  } finally { await app.close(); }
});

test("authenticated workspace reads are scoped to the session user", async () => {
  const app = await start();
  try {
    const login = await fetch(app.base + "/api/auth/login", {
      method: "POST", headers: jsonHeaders(),
      body: JSON.stringify({ email: "owner@example.com", password: "correct-password" })
    });
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const response = await fetch(app.base + "/api/workspaces", { headers: { origin: ORIGIN, cookie } });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).workspaces[0].id, WORKSPACE);
    assert.deepEqual(app.calls.workspaces, ["user-owner"]);
  } finally { await app.close(); }
});

test("workspace creation sends the authenticated actor, not a client-supplied user ID", async () => {
  const app = await start();
  try {
    const login = await fetch(app.base + "/api/auth/login", { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ email: "owner@example.com", password: "correct-password" }) });
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const response = await fetch(app.base + "/api/workspaces", {
      method: "POST", headers: jsonHeaders(cookie), body: JSON.stringify({ name: "New", userId: "attacker" })
    });
    assert.equal(response.status, 201);
    assert.equal((await response.json()).workspace.createdBy, "user-owner");
  } finally { await app.close(); }
});

test("site routes enforce workspace membership before returning data or creating a site", async () => {
  const app = await start();
  try {
    const login = await fetch(app.base + "/api/auth/login", { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ email: "owner@example.com", password: "correct-password" }) });
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const denied = await fetch(app.base + "/api/workspaces/" + OTHER_WORKSPACE + "/sites", { headers: { origin: ORIGIN, cookie } });
    assert.equal(denied.status, 404);
    const allowed = await fetch(app.base + "/api/workspaces/" + WORKSPACE + "/sites", { headers: { origin: ORIGIN, cookie } });
    assert.equal(allowed.status, 200);
    const created = await fetch(app.base + "/api/workspaces/" + WORKSPACE + "/sites", {
      method: "POST", headers: jsonHeaders(cookie), body: JSON.stringify({ name: "Portfolio", siteUrl: "https://example.com" })
    });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).site.createdBy, "user-owner");
  } finally { await app.close(); }
});

test("logout revokes the server session and expires the cookie", async () => {
  const app = await start();
  try {
    const login = await fetch(app.base + "/api/auth/login", { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ email: "owner@example.com", password: "correct-password" }) });
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const response = await fetch(app.base + "/api/auth/logout", { method: "POST", headers: jsonHeaders(cookie), body: "{}" });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("set-cookie"), /Max-Age=0/);
    assert.equal(app.sessions.size, 0);
    assert.equal(app.revoked.length, 1);
    const me = await fetch(app.base + "/api/auth/me", { headers: { origin: ORIGIN, cookie } });
    assert.equal(me.status, 401);
  } finally { await app.close(); }
});

test("rejects missing, invalid and untrusted origins for state-changing requests", async () => {
  const app = await start();
  try {
    const missing = await fetch(app.base + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    assert.equal(missing.status, 403);
    const invalid = await fetch(app.base + "/api/auth/login", { method: "POST", headers: { origin: "https://attacker.example", "content-type": "application/json" }, body: "{}" });
    assert.equal(invalid.status, 403);
  } finally { await app.close(); }
});

test("rejects malformed and oversized JSON request bodies", async () => {
  const app = await start();
  try {
    const malformed = await fetch(app.base + "/api/auth/login", { method: "POST", headers: jsonHeaders(), body: "{" });
    assert.equal(malformed.status, 400);
    const large = await fetch(app.base + "/api/auth/login", { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ email: "a", password: "x".repeat(20_000) }) });
    assert.equal(large.status, 413);
  } finally { await app.close(); }
});

test("unauthenticated workspace requests are rejected and secrets are not returned", async () => {
  const app = await start();
  try {
    const response = await fetch(app.base + "/api/workspaces", { headers: { origin: ORIGIN } });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "unauthenticated" });
  } finally { await app.close(); }
});

test("runtime closes its database pool exactly once", async () => {
  const app = await start();
  await app.close();
  assert.equal(app.calls.closed, 1);
});

test("invalid workspace paths and unsupported routes return not found", async () => {
  const app = await start();
  try {
    const response = await fetch(app.base + "/api/workspaces/not-a-uuid/sites", { headers: { origin: ORIGIN } });
    assert.equal(response.status, 404);
  } finally { await app.close(); }
});

test("first-owner bootstrap creates an account without exposing the bootstrap token", async () => {
  const app = await start();
  try {
    const response = await fetch(app.base + "/api/auth/bootstrap", { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ token: "owner-bootstrap-token-long-enough-32-bytes", email: "owner@example.com", password: "a-long-safe-password" }) });
    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), { user: { id: "user-owner", email: "owner@example.com" } });
    assert.doesNotMatch(response.headers.get("set-cookie") || "", /owner-bootstrap-token/);
  } finally { await app.close(); }
});

test("authentication attempts are rate limited per client address", async () => {
  const app = await start();
  try {
    let last;
    for (let i = 0; i < 11; i += 1) {
      last = await fetch(app.base + "/api/auth/login", { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ email: "owner@example.com", password: "wrong-password" }) });
    }
    assert.equal(last.status, 429);
    assert.equal(last.headers.get("retry-after"), "900");
  } finally { await app.close(); }
});


test("tampered session cookies are rejected", async () => {
  const app = await start();
  try {
    const login = await fetch(app.base + "/api/auth/login", { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ email: "owner@example.com", password: "correct-password" }) });
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const parts = cookie.split("=")[1].split(".");
    parts[2] = (parts[2][0] === "A" ? "B" : "A") + parts[2].slice(1);
    const response = await fetch(app.base + "/api/auth/me", { headers: { origin: ORIGIN, cookie: "dashboard_session=" + parts.join(".") } });
    assert.equal(response.status, 401);
  } finally { await app.close(); }
});

test("sessions nearing expiry are renewed and the previous session is revoked", async () => {
  const app = await start();
  try {
    const login = await fetch(app.base + "/api/auth/login", { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ email: "owner@example.com", password: "correct-password" }) });
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const oldId = cookie.split("=")[1].split(".")[0];
    app.sessions.set(oldId, { userId: "user-owner", expiresAt: Math.floor(Date.now() / 1000) + 1800 });
    const response = await fetch(app.base + "/api/auth/me", { headers: { origin: ORIGIN, cookie } });
    assert.equal(response.status, 200);
    const renewed = response.headers.get("set-cookie");
    assert.ok(renewed);
    const newId = renewed.split(";")[0].split("=")[1].split(".")[0];
    assert.notEqual(newId, oldId);
    assert.equal(app.sessions.has(oldId), false);
    assert.equal(app.sessions.has(newId), true);
  } finally { await app.close(); }
});

test("credentialed CORS reflects only a configured origin for requests and preflight", async () => {
  const secondOrigin = "https://app.example.com";
  const app = await start({ env: { ...env, DASHBOARD_ALLOWED_ORIGINS: ORIGIN + "," + secondOrigin } });
  try {
    const preflight = await fetch(app.base + "/api/auth/login", {
      method: "OPTIONS", headers: { origin: secondOrigin, "access-control-request-method": "POST" }
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), secondOrigin);
    assert.equal(preflight.headers.get("access-control-allow-credentials"), "true");
    const nullOrigin = await fetch(app.base + "/api/auth/me", { headers: { origin: "null" } });
    assert.equal(nullOrigin.status, 403);
    assert.equal(nullOrigin.headers.get("access-control-allow-origin"), null);
  } finally { await app.close(); }
});
