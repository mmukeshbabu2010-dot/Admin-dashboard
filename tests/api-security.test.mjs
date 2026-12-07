import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../js/api.js", import.meta.url), "utf8");

function createApi(fetchImpl = async () => ({ ok: true, status: 200, statusText: "OK", text: async () => "{}" })) {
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
  assert.deepEqual(Object.keys(api.headers()), ["Content-Type", "Accept"]);
});

test("cookie-authenticated requests include cookies and reject redirects", async () => {
  let requestInit;
  const { api } = createApi(async (_url, init) => {
    requestInit = init;
    return { ok: true, status: 200, statusText: "OK", text: async () => "{}" };
  });
  await api.req("GET", "/users");
  assert.equal(requestInit.credentials, "include");
  assert.equal(requestInit.redirect, "error");
});
