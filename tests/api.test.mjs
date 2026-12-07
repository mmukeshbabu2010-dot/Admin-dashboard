import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function makeApi(fetchImpl) {
  const values = new Map();
  const storage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
  const window = {
    ADMIN_CONFIG: {
      settings: { demoMode: false },
      api: {
        baseUrl: "https://api.example.test",
        auth: { type: "apikey", tokenKey: "legacy-token", headerName: "X-API-Key", tokenField: "token" },
        endpoints: { list: "/{resource}" },
      },
    },
  };
  const context = { window, localStorage: storage, sessionStorage: storage, fetch: fetchImpl };
  vm.runInNewContext(fs.readFileSync(new URL("../js/api.js", import.meta.url), "utf8"), context);
  window.AdminApi.setToken("synthetic-test-token");
  return window.AdminApi;
}

test("authenticated API requests fail on redirects instead of forwarding credentials", async () => {
  let request;
  const api = makeApi(async (url, init) => {
    request = { url, init };
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  });
  await api.list("pages");
  assert.equal(request.url, "https://api.example.test/pages");
  assert.equal(request.init.redirect, "error");
  assert.equal(request.init.headers["X-API-Key"], "synthetic-test-token");
});

test("redirect rejection is surfaced to the caller", async () => {
  const api = makeApi(async (_url, init) => {
    assert.equal(init.redirect, "error");
    throw new TypeError("redirect mode error");
  });
  await assert.rejects(api.list("pages"), /redirect mode error/);
});
