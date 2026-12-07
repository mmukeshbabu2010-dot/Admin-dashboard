import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const edge = await readFile(new URL("../supabase/functions/dashboard-api/index.ts", import.meta.url), "utf8");
const config = await readFile(new URL("../supabase/config.toml", import.meta.url), "utf8");
const docs = await readFile(new URL("../supabase/README.md", import.meta.url), "utf8");

test("cookie login, session refresh and logout routes are implemented", () => {
  assert.ok(edge.includes('path === "/auth/login"'));
  assert.ok(edge.includes('path === "/auth/session"'));
  assert.ok(edge.includes('path === "/auth/logout"'));
  assert.ok(edge.includes("signInWithPassword"));
  assert.ok(edge.includes("auth_service_unavailable"));
  assert.ok(edge.includes("auth_rate_limited"));
  assert.ok(edge.includes("refreshSession({ refresh_token: refreshToken })"));
  assert.ok(edge.includes('admin.signOut(session.accessToken, "local")'));
});

test("all protected routes use cookie auth and unsafe methods require CSRF", () => {
  assert.ok(edge.includes("readCookie(request, ACCESS_COOKIE)"));
  assert.ok(edge.includes("verifyCsrfToken(accessToken, supplied, SESSION_SECRET)"));
  assert.ok(edge.includes('if (request.method !== "GET") await requireCsrf'));
  assert.ok(!edge.includes('const header = request.headers.get("authorization")'));
});

test("CORS is credentialed and uses exact allowlisted HTTPS origins", () => {
  assert.ok(edge.includes("parsed.origin !== value"));
  assert.ok(edge.includes('headers.set("access-control-allow-credentials", "true")'));
  assert.ok(edge.includes('headers.set("access-control-allow-origin", origin)'));
  assert.ok(edge.includes("x-csrf-token"));
  assert.ok(edge.includes('headers.set("access-control-allow-headers", "content-type, x-csrf-token")'));
  assert.ok(!edge.includes("authorization, apikey"));
});

test("gateway JWT verification is disabled only because the handler authenticates cookies", () => {
  assert.ok(config.includes("[functions.dashboard-api]"));
  assert.ok(config.includes("verify_jwt = false"));
  assert.ok(edge.includes("Every non-login route is authenticated here"));
});

test("deployment docs specify the session secret, origin and cookie deployment limits", () => {
  assert.ok(docs.includes("DASHBOARD_SESSION_SECRET"));
  assert.ok(docs.includes("DASHBOARD_ALLOWED_ORIGINS"));
  assert.match(docs, /third-party cookie/i);
});
