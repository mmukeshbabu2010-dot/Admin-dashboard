import test from "node:test";
import assert from "node:assert/strict";
import { loadDashboardServerConfig } from "../server/config.mjs";

const baseEnv = (overrides = {}) => ({
  NODE_ENV: "development", DASHBOARD_DEPLOYMENT_MODE: "self-hosted",
  DASHBOARD_CONTROL_PLANE_PROVIDER: "postgres", DASHBOARD_AUTH_PROVIDER: "custom",
  DASHBOARD_DATABASE_PROVIDER: "postgres", DASHBOARD_DATABASE_URL: "postgres://dashboard:secret@localhost:5432/dashboard",
  DASHBOARD_PUBLIC_ORIGIN: "http://localhost:4173",
  DASHBOARD_AUTH_ADAPTER_MODULE: "./adapters/identity.mjs",
  ...overrides
});

test("self-hosted mode accepts owner-managed PostgreSQL and a custom identity provider", () => {
  const config = loadDashboardServerConfig(baseEnv());
  assert.equal(config.selfHosted, true); assert.equal(config.hosted, false);
  assert.equal(config.identity.provider, "custom"); assert.equal(config.controlPlane.provider, "postgres");
  assert.equal(config.database.provider, "postgres"); assert.equal(config.database.sslMode, "disable");
  assert.equal(config.database.poolMax, 10); assert.equal(config.database.connectionTimeoutMillis, 5000);
  assert.deepEqual(config.allowedOrigins, ["http://localhost:4173"]); assert.equal(config.session.httpOnly, true);
});

test("missing public origin is reported as a configuration error", () => {
  const env = baseEnv();
  delete env.DASHBOARD_PUBLIC_ORIGIN;
  assert.throws(() => loadDashboardServerConfig(env), /DASHBOARD_PUBLIC_ORIGIN is required/);
});

test("Supabase is optional when owner-managed PostgreSQL and custom identity are selected", () => {
  const config = loadDashboardServerConfig(baseEnv());
  assert.equal(config.identity.supabase, null); assert.equal(config.controlPlane.supabase, null);
});

test("Supabase control-plane requires its server-side service key", () => {
  assert.throws(() => loadDashboardServerConfig(baseEnv({ DASHBOARD_CONTROL_PLANE_PROVIDER: "supabase", DASHBOARD_DATABASE_PROVIDER: "managed", SUPABASE_URL: "https://project.supabase.co", SUPABASE_ANON_KEY: "public-anon-key" })), /SUPABASE_SERVICE_ROLE_KEY is required/);
});

test("production requires HTTPS and a strong session secret", () => {
  assert.throws(() => loadDashboardServerConfig(baseEnv({ NODE_ENV: "production", DASHBOARD_PUBLIC_ORIGIN: "http://dashboard.example", DASHBOARD_SESSION_SECRET: "short" })), /must use HTTPS[\s\S]*at least 32 bytes/);
});

test("production rejects demo or no-auth mode", () => {
  assert.throws(() => loadDashboardServerConfig(baseEnv({ NODE_ENV: "production", DASHBOARD_AUTH_PROVIDER: "none", DASHBOARD_SESSION_SECRET: "01234567890123456789012345678901", DASHBOARD_PUBLIC_ORIGIN: "https://dashboard.example" })), /allowed only outside production/);
});

test("allowed origins must include the public origin and contain origins only", () => {
  assert.throws(() => loadDashboardServerConfig(baseEnv({ DASHBOARD_ALLOWED_ORIGINS: "https://other.example" })), /must include DASHBOARD_PUBLIC_ORIGIN/);
  assert.throws(() => loadDashboardServerConfig(baseEnv({ DASHBOARD_ALLOWED_ORIGINS: "http://localhost:4173/admin" })), /must contain only an origin/);
});

test("production Supabase config exposes configured provider credentials to server code", () => {
  const config = loadDashboardServerConfig(baseEnv({
    NODE_ENV: "production", DASHBOARD_DEPLOYMENT_MODE: "hosted", DASHBOARD_CONTROL_PLANE_PROVIDER: "supabase", DASHBOARD_AUTH_PROVIDER: "supabase", DASHBOARD_DATABASE_PROVIDER: "managed",
    DASHBOARD_PUBLIC_ORIGIN: "https://dashboard.example", DASHBOARD_SESSION_SECRET: "01234567890123456789012345678901",
    SUPABASE_URL: "https://project.supabase.co", SUPABASE_ANON_KEY: "anon-key", SUPABASE_SERVICE_ROLE_KEY: "server-only-service-key",
    DASHBOARD_AUTH_ADAPTER_MODULE: undefined, DASHBOARD_CONTROL_PLANE_ADAPTER_MODULE: undefined
  }));
  assert.equal(config.session.secure, true); assert.equal(config.identity.supabase.anonKey, "anon-key");
  assert.equal(config.controlPlane.supabase.serviceRoleKey, "server-only-service-key");
});


test("custom control-plane adapter requires an owner module", () => {
  const config = loadDashboardServerConfig(baseEnv({ DASHBOARD_CONTROL_PLANE_PROVIDER: "custom", DASHBOARD_CONTROL_PLANE_ADAPTER_MODULE: "./adapters/control-plane.mjs" }));
  assert.equal(config.controlPlane.adapterModule, "./adapters/control-plane.mjs");
});

test("self-hosted config accepts a custom owner-managed database adapter", () => {
  const config = loadDashboardServerConfig(baseEnv({
    DASHBOARD_DATABASE_PROVIDER: "custom", DASHBOARD_DATABASE_URL: undefined,
    DASHBOARD_DATABASE_ADAPTER_MODULE: "./adapters/database.mjs",
    DASHBOARD_CONTROL_PLANE_PROVIDER: "custom", DASHBOARD_CONTROL_PLANE_ADAPTER_MODULE: "./adapters/control-plane.mjs"
  }));
  assert.equal(config.database.provider, "custom");
  assert.equal(config.database.adapterModule, "./adapters/database.mjs");
  assert.equal(config.database.connectionString, null);
});

test("remote production PostgreSQL requires verified TLS", () => {
  const production = baseEnv({
    NODE_ENV: "production", DASHBOARD_PUBLIC_ORIGIN: "https://dashboard.example",
    DASHBOARD_SESSION_SECRET: "01234567890123456789012345678901",
    DASHBOARD_DATABASE_URL: "postgres://dashboard:secret@db.example.com:5432/dashboard"
  });
  assert.equal(loadDashboardServerConfig(production).database.sslMode, "verify-full");
  assert.throws(() => loadDashboardServerConfig({ ...production, DASHBOARD_DATABASE_SSL: "disable" }), /require TLS certificate verification/);
});

test("database URL SSL mode must not override the explicit TLS policy", () => {
  assert.throws(() => loadDashboardServerConfig(baseEnv({
    DASHBOARD_DATABASE_URL: "postgres://dashboard:secret@localhost:5432/dashboard?sslmode=require"
  })), /sslmode must match/);
});

test("managed database mode requires the optional Supabase control plane", () => {
  assert.throws(() => loadDashboardServerConfig(baseEnv({ DASHBOARD_DATABASE_PROVIDER: "managed" })), /requires DASHBOARD_CONTROL_PLANE_PROVIDER=supabase/);
});


test("Supabase control-plane cannot be paired with a direct PostgreSQL control-plane setting", () => {
  assert.throws(() => loadDashboardServerConfig(baseEnv({
    DASHBOARD_CONTROL_PLANE_PROVIDER: "supabase", SUPABASE_URL: "https://project.supabase.co",
    SUPABASE_ANON_KEY: "anon-key", SUPABASE_SERVICE_ROLE_KEY: "server-only-key"
  })), /requires DASHBOARD_DATABASE_PROVIDER=managed/);
});


test("built-in PostgreSQL identity accepts an optional strong one-time bootstrap token", () => {
  const config = loadDashboardServerConfig(baseEnv({ DASHBOARD_AUTH_PROVIDER: "postgres", DASHBOARD_AUTH_BOOTSTRAP_TOKEN: "a-bootstrap-token-with-at-least-32-bytes" }));
  assert.equal(config.identity.provider, "postgres");
  assert.equal(config.identity.bootstrapToken, "a-bootstrap-token-with-at-least-32-bytes");
  assert.equal(loadDashboardServerConfig(baseEnv({ DASHBOARD_AUTH_PROVIDER: "postgres" })).identity.bootstrapToken, null);
  assert.throws(() => loadDashboardServerConfig(baseEnv({ DASHBOARD_AUTH_PROVIDER: "postgres", DASHBOARD_AUTH_BOOTSTRAP_TOKEN: "short" })), /must contain at least 32 bytes/);
});


test("session cookie name rejects header-injection characters", () => {
  assert.throws(() => loadDashboardServerConfig(baseEnv({ DASHBOARD_SESSION_COOKIE: "session; Secure" })), /DASHBOARD_SESSION_COOKIE/);
});
