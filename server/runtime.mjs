import { createServer } from "node:http";
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadDashboardServerConfig } from "./config.mjs";
import { assertDashboardDatabase } from "./database-contracts.mjs";
import { assertControlPlaneProvider, assertIdentityProvider } from "./provider-contracts.mjs";
import { createPostgresDatabase } from "./providers/postgres.mjs";
import { createPostgresControlPlane } from "./providers/postgres-control-plane.mjs";
import { createPostgresIdentityProvider } from "./providers/postgres-identity.mjs";

const ROOT = dirname(fileURLToPath(import.meta.url));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const RENEW_WITHIN_SECONDS = 24 * 60 * 60;
const BODY_LIMIT = 16 * 1024;

function json(response, status, body, headers = {}) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "x-frame-options": "DENY",
    ...headers
  });
  response.end(JSON.stringify(body));
}
function parseCookies(header = "") {
  const result = Object.create(null);
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 1) continue;
    result[part.slice(0, index).trim()] = part.slice(index + 1).trim();
  }
  return result;
}
function signedSession(sessionId, expiresAt, secret) {
  const payload = sessionId + "." + expiresAt;
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return payload + "." + signature;
}
function verifySessionCookie(value, secret) {
  if (typeof value !== "string" || value.length > 512) return null;
  const parts = value.split(".");
  if (parts.length !== 3 || !UUID.test(parts[0]) || !/^\d{10}$/.test(parts[1])) return null;
  const payload = parts[0] + "." + parts[1];
  const expected = createHmac("sha256", secret).update(payload).digest();
  let actual;
  try { actual = Buffer.from(parts[2], "base64url"); } catch { return null; }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  const expiresAt = Number(parts[1]);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000)) return null;
  return { id: parts[0], expiresAt };
}
function cookieHeader(config, token, maxAge) {
  const parts = [
    config.session.cookieName + "=" + token,
    "Path=/",
    "HttpOnly",
    "SameSite=" + config.session.sameSite,
    "Max-Age=" + String(maxAge)
  ];
  if (config.session.secure) parts.push("Secure");
  return parts.join("; ");
}
async function readJson(request) {
  const contentType = String(request.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") throw Object.assign(new Error("json_required"), { status: 415 });
  const declared = Number(request.headers["content-length"] || 0);
  if (declared > BODY_LIMIT) throw Object.assign(new Error("payload_too_large"), { status: 413 });
  const chunks = [];
  let total = 0;
  for await (const chunk of request) {
    total += chunk.length;
    if (total > BODY_LIMIT) throw Object.assign(new Error("payload_too_large"), { status: 413 });
    chunks.push(chunk);
  }
  if (!total) return {};
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid_json");
    return value;
  } catch { throw Object.assign(new Error("invalid_json"), { status: 400 }); }
}
function safeUser(user) {
  if (!user || typeof user.id !== "string" || !user.id.trim() || user.id.length > 255) return null;
  return Object.freeze({ id: user.id, ...(typeof user.email === "string" ? { email: user.email } : {}) });
}
function errorResponse(error) {
  const status = Number.isInteger(error?.status) ? error.status : 500;
  const code = status >= 500 ? "internal_error" : (typeof error?.code === "string" ? error.code : "request_failed");
  return { status, body: { error: code } };
}
async function importConfiguredModule(specifier) {
  const moduleUrl = specifier.startsWith(".")
    ? pathToFileURL(resolve(process.cwd(), specifier)).href
    : specifier;
  return import(moduleUrl);
}
async function loadDatabase(config) {
  if (config.database.provider === "postgres") {
    let pg;
    try { pg = await import("pg"); }
    catch { throw new Error("The PostgreSQL runtime dependency is missing. Run npm install before starting the server."); }
    return createPostgresDatabase({
      Pool: pg.Pool,
      connectionString: config.database.connectionString,
      production: config.production,
      sslMode: config.database.sslMode,
      max: config.database.poolMax,
      connectionTimeoutMillis: config.database.connectionTimeoutMillis
    });
  }
  if (config.database.provider === "custom") {
    const module = await importConfiguredModule(config.database.adapterModule);
    if (typeof module.createDashboardDatabase !== "function") throw new TypeError("Custom database module must export createDashboardDatabase({ config })");
    return module.createDashboardDatabase({ config });
  }
  throw new Error("Managed database runtime is not available in this server build; use PostgreSQL or a custom database adapter.");
}
async function loadControlPlane(config, database) {
  if (config.controlPlane.provider === "postgres") return createPostgresControlPlane({ database });
  if (config.controlPlane.provider === "custom") {
    const module = await importConfiguredModule(config.controlPlane.adapterModule);
    if (typeof module.createDashboardControlPlane !== "function") throw new TypeError("Custom control-plane module must export createDashboardControlPlane({ config, database })");
    return module.createDashboardControlPlane({ config, database });
  }
  throw new Error("Supabase control-plane runtime is not available in this server build; configure PostgreSQL or a custom control-plane adapter.");
}
async function loadIdentity(config, database) {
  if (config.identity.provider === "postgres") return createPostgresIdentityProvider({ database, bootstrapToken: config.identity.bootstrapToken });
  if (config.identity.provider === "custom") {
    const module = await importConfiguredModule(config.identity.adapterModule);
    if (typeof module.createDashboardIdentityProvider !== "function") throw new TypeError("Custom identity module must export createDashboardIdentityProvider({ config, database })");
    return module.createDashboardIdentityProvider({ config, database });
  }
  if (config.identity.provider === "none") return null;
  throw new Error("Supabase identity runtime is not available in this server build; configure a custom identity adapter.");
}
async function loadMigrations() {
  const names = (await readdir(resolve(ROOT, "migrations"))).filter((name) => /^\d{8,}_[a-z0-9_]+\.sql$/.test(name)).sort();
  const migrations = [];
  for (const name of names) {
    migrations.push({ id: name.slice(0, -4), sql: await readFile(resolve(ROOT, "migrations", name), "utf8") });
  }
  return migrations;
}
function sessionExpiry(value) {
  if (typeof value === "number") return value > 10_000_000_000 ? Math.floor(value / 1000) : Math.floor(value);
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? Math.floor(parsed / 1000) : 0;
}

/**
 * Create and initialize the dashboard API runtime.
 * Custom identity adapters own credential verification and persistent session storage.
 * The server signs opaque session IDs into HttpOnly cookies and never sends them to browser JS.
 */
export async function createDashboardRuntime({
  env = process.env, config: suppliedConfig, database: suppliedDatabase,
  identity: suppliedIdentity, controlPlane: suppliedControlPlane
} = {}) {
  const config = suppliedConfig || loadDashboardServerConfig(env);
  const database = suppliedDatabase || await loadDatabase(config);
  let identity = suppliedIdentity || null;
  let controlPlane = suppliedControlPlane || null;
  let databaseClosed = false;
  try {
    assertDashboardDatabase(database);
    if (await database.healthCheck() !== true) throw new Error("Dashboard database health check failed");
    await database.migrate(await loadMigrations());
    if (!controlPlane) controlPlane = await loadControlPlane(config, database);
    assertControlPlaneProvider(controlPlane);
    if (!identity && config.identity.provider !== "none") identity = await loadIdentity(config, database);
    if (identity) assertIdentityProvider(identity);
  } catch (error) {
    if (!suppliedDatabase && typeof database.close === "function") {
      try { await database.close(); databaseClosed = true; } catch { /* preserve startup error */ }
    }
    throw error;
  }

  const sessionSecret = config.session.secret || randomBytes(32).toString("base64url");
  const authRateLimits = new Map();
  function allowAuthAttempt(request) {
    const now = Date.now();
    const key = request.socket.remoteAddress || "unknown";
    let bucket = authRateLimits.get(key);
    if (!bucket || bucket.resetAt <= now) { bucket = { count: 0, resetAt: now + 15 * 60 * 1000 }; authRateLimits.set(key, bucket); }
    if (bucket.count >= 10) return false;
    bucket.count += 1;
    if (authRateLimits.size > 5000) { for (const [ip, entry] of authRateLimits) if (entry.resetAt <= now) authRateLimits.delete(ip); }
    return true;
  }
  const clearCookie = cookieHeader(config, "", 0);
  async function authenticateRequest(request, response) {
    if (!identity) return null;
    const raw = parseCookies(request.headers.cookie)[config.session.cookieName];
    const parsed = verifySessionCookie(raw, sessionSecret);
    if (!parsed) return null;
    const stored = await identity.readSession(parsed.id);
    if (!stored || stored.userId == null || String(stored.userId).length > 255) return null;
    const expiry = sessionExpiry(stored.expiresAt);
    if (!expiry || expiry <= Math.floor(Date.now() / 1000)) {
      try { await identity.revokeSession(parsed.id); } catch { /* invalid sessions remain unauthenticated */ }
      return null;
    }
    const user = safeUser({ id: String(stored.userId), email: stored.email });
    if (!user) return null;
    if (expiry - Math.floor(Date.now() / 1000) < RENEW_WITHIN_SECONDS) {
      const nextExpiry = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
      const nextId = randomUUID();
      await identity.createSession({ id: nextId, userId: user.id, expiresAt: nextExpiry });
      await identity.revokeSession(parsed.id);
      response.setHeader("set-cookie", cookieHeader(config, signedSession(nextId, nextExpiry, sessionSecret), SESSION_SECONDS));
    }
    return user;
  }

  const server = createServer(async (request, response) => {
    const origin = request.headers.origin;
    const allowedOrigin = origin
      ? config.allowedOrigins.find((configuredOrigin) => configuredOrigin === origin)
      : null;
    if (origin && !allowedOrigin) return json(response, 403, { error: "origin_not_allowed" });
    if (allowedOrigin) {
      response.setHeader("access-control-allow-origin", allowedOrigin);
      response.setHeader("access-control-allow-credentials", "true");
      response.setHeader("vary", "Origin");
    }
    if (request.method === "OPTIONS") {
      if (!allowedOrigin) return json(response, 403, { error: "origin_required" });
      response.writeHead(204, {
        "access-control-allow-origin": allowedOrigin,
        "access-control-allow-credentials": "true",
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "content-type",
        "access-control-max-age": "600",
        "vary": "Origin"
      });
      return response.end();
    }
    if (request.method === "POST" && !origin) return json(response, 403, { error: "origin_required" });

    let url;
    try {
      if (typeof request.url !== "string" || !request.url.startsWith("/") || request.url.startsWith("//")) throw new Error("bad_url");
      url = new URL(request.url, config.publicOrigin);
    } catch { return json(response, 400, { error: "invalid_request" }); }

    try {
      if (request.method === "GET" && url.pathname === "/healthz") {
        const healthy = await database.healthCheck();
        return json(response, healthy ? 200 : 503, { status: healthy ? "ok" : "unavailable" });
      }
      if (request.method === "POST" && url.pathname === "/api/auth/bootstrap") {
        if (!allowAuthAttempt(request)) return json(response, 429, { error: "too_many_attempts" }, { "retry-after": "900" });
        if (!identity || typeof identity.bootstrap !== "function") return json(response, 404, { error: "not_found" });
        const body = await readJson(request);
        const user = safeUser(await identity.bootstrap({ token: body.token, email: body.email, password: body.password }));
        if (!user) return json(response, 400, { error: "invalid_bootstrap_request" });
        return json(response, 201, { user });
      }
      if (request.method === "POST" && url.pathname === "/api/auth/login") {
        if (!allowAuthAttempt(request)) return json(response, 429, { error: "too_many_attempts" }, { "retry-after": "900" });
        if (!identity) return json(response, 503, { error: "authentication_not_configured" });
        const body = await readJson(request);
        if (typeof body.email !== "string" || body.email.length > 320 || typeof body.password !== "string" || !body.password || body.password.length > 1024) {
          return json(response, 400, { error: "invalid_credentials" });
        }
        const authenticated = safeUser(await identity.authenticate({ email: body.email.trim(), password: body.password }));
        if (!authenticated) return json(response, 401, { error: "invalid_credentials" });
        const id = randomUUID();
        const expiresAt = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
        await identity.createSession({ id, userId: authenticated.id, expiresAt });
        return json(response, 200, { user: authenticated }, { "set-cookie": cookieHeader(config, signedSession(id, expiresAt, sessionSecret), SESSION_SECONDS) });
      }
      if (request.method === "POST" && url.pathname === "/api/auth/logout") {
        if (identity) {
          const raw = parseCookies(request.headers.cookie)[config.session.cookieName];
          const parsed = verifySessionCookie(raw, sessionSecret);
          if (parsed) await identity.revokeSession(parsed.id);
        }
        return json(response, 200, { ok: true }, { "set-cookie": clearCookie });
      }
      if (request.method === "GET" && url.pathname === "/api/auth/me") {
        if (!identity) return json(response, 503, { error: "authentication_not_configured" });
        const user = await authenticateRequest(request, response);
        if (!user) return json(response, 401, { error: "unauthenticated" }, { "set-cookie": clearCookie });
        return json(response, 200, { user });
      }
      if (request.method === "GET" && url.pathname === "/api/workspaces") {
        if (!identity) return json(response, 503, { error: "authentication_not_configured" });
        const user = await authenticateRequest(request, response);
        if (!user) return json(response, 401, { error: "unauthenticated" }, { "set-cookie": clearCookie });
        return json(response, 200, { workspaces: await controlPlane.listWorkspaces(user.id) });
      }
      if (request.method === "POST" && url.pathname === "/api/workspaces") {
        if (!identity) return json(response, 503, { error: "authentication_not_configured" });
        const user = await authenticateRequest(request, response);
        if (!user) return json(response, 401, { error: "unauthenticated" }, { "set-cookie": clearCookie });
        const body = await readJson(request);
        const workspace = await controlPlane.createWorkspace({ userId: user.id, name: body.name });
        return json(response, 201, { workspace });
      }
      const sitesMatch = url.pathname.match(/^\/api\/workspaces\/([0-9a-f-]{36})\/sites$/i);
      if (sitesMatch && ["GET", "POST"].includes(request.method)) {
        if (!UUID.test(sitesMatch[1])) return json(response, 404, { error: "not_found" });
        if (!identity) return json(response, 503, { error: "authentication_not_configured" });
        const user = await authenticateRequest(request, response);
        if (!user) return json(response, 401, { error: "unauthenticated" }, { "set-cookie": clearCookie });
        const workspaceId = sitesMatch[1];
        const membership = await controlPlane.getWorkspaceMembership(user.id, workspaceId);
        if (!membership) return json(response, 404, { error: "workspace_not_found" });
        if (request.method === "GET") return json(response, 200, { sites: await controlPlane.listSites(user.id, workspaceId) });
        if (!["owner", "admin"].includes(membership.role)) return json(response, 403, { error: "forbidden" });
        const body = await readJson(request);
        const site = await controlPlane.createSite({ userId: user.id, workspaceId, name: body.name, siteUrl: body.siteUrl });
        return json(response, 201, { site });
      }
      return json(response, 404, { error: "not_found" });
    } catch (error) {
      const result = errorResponse(error);
      if (result.status >= 500) {
        // Do not log error messages: provider errors can contain SQL or connection details.
        return json(response, 500, result.body);
      }
      return json(response, result.status, result.body);
    }
  });

  server.requestTimeout = 30_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 5_000;
  let listening = false;
  return Object.freeze({
    config,
    server,
    database,
    identity,
    controlPlane,
    async start({ port = Number(env.PORT || 3000), host = env.HOST || (config.production ? "0.0.0.0" : "127.0.0.1") } = {}) {
      if (listening) throw new Error("server_already_started");
      await new Promise((resolveStart, rejectStart) => {
        server.once("error", rejectStart);
        server.listen(port, host, () => {
          server.off("error", rejectStart);
          listening = true;
          resolveStart();
        });
      });
      return server.address();
    },
    async close() {
      if (listening) {
        await new Promise((resolveClose, rejectClose) => server.close((error) => error ? rejectClose(error) : resolveClose()));
        listening = false;
      }
      if (!databaseClosed && typeof database.close === "function") {
        databaseClosed = true;
        await database.close();
      }
    }
  });
}
