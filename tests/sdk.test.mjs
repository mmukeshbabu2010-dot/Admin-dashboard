import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";
import "../sdk/client.js";

const sdk = globalThis.AdminDashboardSDK;
test("SDK exposes only the expected client factory", () => {
  assert.equal(typeof sdk.createClient, "function");
});
test("SDK rejects encoded and nested traversal, external paths and query strings", () => {
  const client = sdk.createClient();
  assert.throws(() => client.requestSite("site_1", "/%2e%2e/admin"), /safe relative/);
  assert.throws(() => client.requestSite("site_1", "/%252e%252e/admin"), /safe relative/);
  assert.throws(() => client.requestSite("site_1", "https://example.com"), /safe relative/);
  assert.throws(() => client.requestSite("site_1", "/pages?x=1"), /safe relative/);
});
test("SDK rejects unsafe base paths and control characters", () => {
  assert.throws(() => sdk.createClient({ basePath: "//evil.example/api" }), /safe same-origin/);
  assert.throws(() => sdk.createClient({ basePath: "/api\t/v1" }), /safe same-origin/);
});
test("SDK resolves requests on the dashboard origin and keeps site calls under their site path", async () => {
  const oldLocation = globalThis.location;
  const oldFetch = globalThis.fetch;
  const seen = [];
  globalThis.location = { origin: "https://dashboard.example" };
  globalThis.fetch = async (url) => { seen.push(new URL(String(url))); return new Response(JSON.stringify({ ok: true }), { status: 200 }); };
  try {
    const client = sdk.createClient({ basePath: "/api/v1" });
    await client.listSites();
    await client.getHealth("site_1");
    assert.equal(seen[0].origin, "https://dashboard.example");
    assert.equal(seen[0].pathname, "/api/v1/sites");
    assert.equal(seen[1].pathname, "/api/v1/sites/site_1/health");
  } finally {
    if (oldLocation === undefined) delete globalThis.location; else globalThis.location = oldLocation;
    globalThis.fetch = oldFetch;
  }
});
test("site registry generates unique IDs even if the random source collides", () => {
  const ids = ["repeat", "repeat", "unique"];
  const store = new Map();
  const window = {
    crypto: { randomUUID: () => ids.shift() || "last" },
    localStorage: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) },
  };
  const context = vm.createContext({ window, URL, Date, Math });
  vm.runInContext(fs.readFileSync(new URL("../js/site-registry.js", import.meta.url), "utf8"), context);
  const first = window.SiteRegistry.add({ name: "Site one", url: "https://one.example" });
  const second = window.SiteRegistry.add({ name: "Site two", url: "https://two.example" });
  assert.notEqual(first.id, second.id);
  assert.equal(first.provider, "custom");
  assert.equal(window.SiteRegistry.list().length, 2);
  assert.throws(() => window.SiteRegistry.add({ name: "Invalid provider", url: "https://three.example", provider: "random-db" }), /supported backend provider/);
});
