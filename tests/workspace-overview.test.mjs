import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../js/workspace-overview.js", import.meta.url), "utf8");
const totalsSource = fs.readFileSync(new URL("../js/total-value.js", import.meta.url), "utf8");
const context = { window: {} };
vm.runInNewContext(totalsSource, context);
context.AdminTotals = context.window.AdminTotals;
vm.runInNewContext(source, context);
const build = context.window.AdminWorkspaceOverview.build;

const base = {
  brand: { name: "Studio Workspace", tagline: "Independent publishing" },
  settings: { demoMode: true, site: { liveUrl: "https://studio.example" } },
  resources: [
    { name: "pages", label: "Pages", icon: "file" },
    { name: "media", label: "Media Library" },
    { name: "orders", label: "Orders" }
  ],
  viewResources: { overview: ["pages", "media", "missing", "pages"] },
  cache: { pages: [{ id: 1 }, { id: 2 }] },
  errors: {}
};

test("overview includes only configured resources that exist, without duplicates", () => {
  const model = build(base);
  assert.deepEqual(Array.from(model.resources, (item) => item.name), ["pages", "media"]);
});

test("overview distinguishes ready and loading resource states", () => {
  const model = build(base);
  assert.equal(model.resources[0].status, "ready");
  assert.equal(model.resources[0].count, 2);
  assert.equal(model.resources[1].status, "loading");
  assert.equal(model.resources[1].count, null);
});

test("overview retains cached count while marking a failed refresh", () => {
  const model = build({ ...base, errors: { pages: "Temporary API failure" } });
  assert.equal(model.resources[0].status, "error");
  assert.equal(model.resources[0].count, 2);
});

test("overview reports an error when a resource has no cached data", () => {
  const model = build({ ...base, cache: {}, errors: { pages: "Unavailable" } });
  assert.equal(model.resources[0].status, "error");
  assert.equal(model.resources[0].count, null);
});

test("demo mode is clearly described as sample data, not a live connection", () => {
  const model = build(base);
  assert.equal(model.modeLabel, "Demo preview");
  assert.match(model.connectionNote, /No live website is connected/);
});

test("API mode does not claim the website is connected", () => {
  const model = build({ ...base, settings: { demoMode: false, site: {} } });
  assert.equal(model.modeLabel, "API mode");
  assert.equal(model.connectionTitle, "Connection not verified");
  assert.equal(model.siteUrl, "");
});

test("overview uses the authoritative server total for a paginated resource", () => {
  const model = build({ ...base, totals: { pages: "57" } });
  assert.equal(model.resources[0].count, 57);
});

test("overview ignores empty, null and negative server totals", () => {
  for (const total of ["", "   ", null, -5]) {
    const model = build({ ...base, totals: { pages: total } });
    assert.equal(model.resources[0].count, 2);
  }
});

test("overview never reports fewer rows than are already loaded", () => {
  const model = build({ ...base, totals: { pages: 1 } });
  assert.equal(model.resources[0].count, 2);
});

test("overview still shows a live URL saved by an older build at the top level", () => {
  const model = build({ ...base, settings: { demoMode: true, liveUrl: "https://legacy.example" } });
  assert.equal(model.siteUrl, "https://legacy.example");
});

test("overview keeps loaded rows when the server reports zero", () => {
  const model = build({ ...base, totals: { pages: 0 } });
  assert.equal(model.resources[0].count, 2);
});

test("empty or missing overview configuration produces no resource cards", () => {
  const model = build({ ...base, viewResources: {} });
  assert.deepEqual(Array.from(model.resources), []);
});
