import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../js/api.js", import.meta.url), "utf8");

function createApi(fetchImpl = async () => ({
  ok: true, status: 200, statusText: "OK", headers: { get: () => null }, text: async () => "{}",
})) {
  const values = new Map();
  const config = {
    settings: { demoMode: false },
    api: {
      baseUrl: "https://api.example.com/v1",
      allowedHosts: ["api.example.com"],
      auth: { type: "cookie", credentials: "include" },
      endpoints: { list: "/{resource}", login: "/auth/login", logout: "/auth/logout" },
    },
    resources: [],
  };
  const context = {
    window: { ADMIN_CONFIG: config, SAMPLE_DATA: {} },
    localStorage: { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) },
    sessionStorage: { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) },
    fetch: fetchImpl,
    URL,
  };
  vm.runInNewContext(source, context);
  return { api: context.window.AdminApi, config };
}

test("API URL builder permits only allowlisted HTTPS origin and fixed base path", () => {
  const { api } = createApi();
  assert.equal(api.url("/users", "users"), "https://api.example.com/v1/users");
});

test("API client rejects non-HTTPS, unlisted hosts and unsafe configured paths", () => {
  const { api, config } = createApi();
  assert.throws(() => api.url("/%2e%2e/admin"), /fixed path/);
  assert.throws(() => api.url("/users?next=https://evil.test"), /fixed path/);
  config.api.baseUrl = "http://api.example.com/v1";
  assert.throws(() => api.url("/users"), /HTTPS/);
  config.api.baseUrl = "https://untrusted.example/v1";
  assert.throws(() => api.url("/users"), /allowlisted hostname/);
  config.api.baseUrl = "https://api.example.com/v1";
  assert.throws(() => api.url("//evil.test/users"), /fixed path/);
});

test("live API auth never accepts or stores a browser token", () => {
  const { api } = createApi();
  assert.equal(api.token(), "");
  assert.throws(() => api.setToken("secret"), /Browser-managed API tokens are disabled/);
  assert.deepEqual(Object.keys(api.headers()), ["Accept", "Content-Type"]);
  assert.deepEqual(Object.keys(api.headers("GET", false)), ["Accept"]);
});

test("cookie-authenticated requests include cookies and reject redirects", async () => {
  let requestInit;
  const { api } = createApi(async (_url, init) => {
    requestInit = init;
    return { ok: true, status: 200, statusText: "OK", headers: { get: () => null }, text: async () => "{}" };
  });
  await api.req("GET", "/users");
  assert.equal(requestInit.credentials, "include");
  assert.equal(requestInit.redirect, "error");
  assert.equal(requestInit.headers["Content-Type"], undefined);
});

test("login establishes a cookie session and keeps CSRF state in memory", async () => {
  const requests = [];
  const { api } = createApi(async (url, init) => {
    requests.push({ url, init });
    if (url.endsWith("/auth/login")) {
      return { ok: true, status: 200, statusText: "OK", headers: { get: () => null },
        text: async () => JSON.stringify({ authenticated: true, csrfToken: "csrf-login" }) };
    }
    if (url.endsWith("/auth/session")) {
      return { ok: true, status: 200, statusText: "OK", headers: { get: () => null },
        text: async () => JSON.stringify({ authenticated: true, csrfToken: "csrf-session-token" }) };
    }
    return { ok: true, status: 200, statusText: "OK", headers: { get: () => null }, text: async () => "{}" };
  });
  assert.equal(await api.login("student@example.test", "example-password"), true);
  assert.equal(requests[0].init.credentials, "include");
  assert.equal(requests[0].init.headers.Authorization, undefined);
  assert.equal(requests[0].init.headers["X-CSRF-Token"], undefined);
  assert.deepEqual(JSON.parse(requests[0].init.body), { email: "student@example.test", password: "example-password" });
  assert.equal(requests[1].url, "https://api.example.com/v1/auth/session");
  await api.req("POST", "/pairings", { body: { name: "demo" } });
  assert.equal(requests[2].init.headers["X-CSRF-Token"], "csrf-session-token");
});

test("login fails when the browser does not retain HttpOnly session cookies", async () => {
  const { api } = createApi(async (url) => {
    const authenticated = url.endsWith("/auth/login");
    return {
      ok: authenticated, status: authenticated ? 200 : 401,
      statusText: authenticated ? "OK" : "Unauthorized", headers: { get: () => null },
      text: async () => authenticated
        ? '{"authenticated":true,"csrfToken":"csrf-login"}'
        : '{"error":"unauthenticated"}',
    };
  });
  await assert.rejects(api.login("student@example.test", "example-password"), /did not retain the secure session cookies/);
});

test("session restoration refreshes CSRF state and protects subsequent writes", async () => {
  const requests = [];
  const { api } = createApi(async (url, init) => {
    requests.push({ url, init });
    return { ok: true, status: 200, statusText: "OK", headers: { get: () => null },
      text: async () => JSON.stringify({ authenticated: true, csrfToken: "csrf-restored-token" }) };
  });
  assert.equal(await api.restoreSession(), true);
  assert.equal(requests[0].url, "https://api.example.com/v1/auth/session");
  await api.req("POST", "/pairings", { body: { name: "demo" } });
  assert.equal(requests[1].init.headers["X-CSRF-Token"], "csrf-restored-token");
  assert.equal(requests[1].init.credentials, "include");
});

test("expired API sessions are restored once and the original request is retried", async () => {
  const requests = [];
  const { api } = createApi(async (url, init) => {
    requests.push({ url, init });
    if (url.endsWith("/sites")) {
      if (requests.filter((request) => request.url.endsWith("/sites")).length === 1) {
        return { ok: false, status: 401, statusText: "Unauthorized", headers: { get: () => null }, text: async () => '{"error":"unauthenticated"}' };
      }
      return { ok: true, status: 200, statusText: "OK", headers: { get: () => null }, text: async () => '{"sites":[]}' };
    }
    return { ok: true, status: 200, statusText: "OK", headers: { get: () => null },
      text: async () => '{"authenticated":true,"csrfToken":"csrf-new"}' };
  });
  const result = await api.req("GET", "/sites");
  assert.equal(result.sites.length, 0);
  assert.deepEqual(requests.map((request) => request.url), [
    "https://api.example.com/v1/sites",
    "https://api.example.com/v1/auth/session",
    "https://api.example.com/v1/sites",
  ]);
});


test("stale CSRF state is refreshed and a protected write is retried once", async () => {
  const requests = [];
  const { api } = createApi(async (url, init) => {
    requests.push({ url, init });
    if (url.endsWith("/auth/session")) {
      return { ok: true, status: 200, statusText: "OK", headers: { get: () => null },
        text: async () => '{"authenticated":true,"csrfToken":"csrf-rotated"}' };
    }
    if (requests.filter((request) => request.url.endsWith("/pairings")).length === 1) {
      return { ok: false, status: 403, statusText: "Forbidden", headers: { get: () => null },
        text: async () => '{"error":"csrf_validation_failed"}' };
    }
    return { ok: true, status: 200, statusText: "OK", headers: { get: () => null }, text: async () => '{"ok":true}' };
  });
  const result = await api.req("POST", "/pairings", { body: { name: "demo" } });
  assert.equal(result.ok, true);
  assert.equal(requests.length, 3);
  assert.equal(requests[2].init.headers["X-CSRF-Token"], "csrf-rotated");
});


test("successful logout clears the in-memory CSRF token", async () => {
  const requests = [];
  const { api } = createApi(async (url, init) => {
    requests.push({ url, init });
    if (url.endsWith("/auth/session")) {
      return { ok: true, status: 200, statusText: "OK", headers: { get: () => null },
        text: async () => '{"authenticated":true,"csrfToken":"csrf-before-logout"}' };
    }
    return { ok: true, status: 200, statusText: "OK", headers: { get: () => null }, text: async () => '{"loggedOut":true}' };
  });
  assert.equal(await api.restoreSession(), true);
  await api.logout();
  assert.equal(requests[1].url, "https://api.example.com/v1/auth/logout");
  assert.equal(requests[1].init.headers["X-CSRF-Token"], "csrf-before-logout");
  await api.req("POST", "/pairings", { body: {} });
  assert.equal(requests[2].init.headers["X-CSRF-Token"], undefined);
});

test("failed logout keeps the session CSRF token so the user can retry", async () => {
  const requests = [];
  const { api } = createApi(async (url, init) => {
    requests.push({ url, init });
    if (url.endsWith("/auth/session")) {
      return { ok: true, status: 200, statusText: "OK", headers: { get: () => null },
        text: async () => '{"authenticated":true,"csrfToken":"csrf-retry"}' };
    }
    if (url.endsWith("/auth/logout")) {
      return { ok: false, status: 502, statusText: "Bad Gateway", headers: { get: () => null },
        text: async () => '{"error":"logout_revoke_failed"}' };
    }
    return { ok: true, status: 200, statusText: "OK", headers: { get: () => null }, text: async () => "{}" };
  });
  assert.equal(await api.restoreSession(), true);
  await assert.rejects(api.logout(), /logout_revoke_failed/);
  await api.req("POST", "/pairings", { body: {} });
  assert.equal(requests[2].init.headers["X-CSRF-Token"], "csrf-retry");
});
