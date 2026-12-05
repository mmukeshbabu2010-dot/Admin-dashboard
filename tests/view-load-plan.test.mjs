import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../js/view-load-plan.js", import.meta.url), "utf8");
const context = { window: {} };
vm.runInNewContext(source, context);
const resourcesForView = context.window.AdminViewLoadPlan.resourcesForView;
const allConfiguredResources = context.window.AdminViewLoadPlan.allConfiguredResources;
const definitions = [{ name: "pages" }, { name: "media" }, { name: "products" }];

test("view load plan returns only configured resources available to this dashboard", () => {
  assert.deepEqual(
    Array.from(resourcesForView("overview", null, definitions, { overview: ["pages", "media", "unknown"] })),
    ["pages", "media"]
  );
});

test("view load plan removes duplicate resource names", () => {
  assert.deepEqual(
    Array.from(resourcesForView("analytics", null, definitions, { analytics: ["media", "media", "products"] })),
    ["media", "products"]
  );
});

test("resource view loads only the selected configured resource", () => {
  assert.deepEqual(Array.from(resourcesForView("resource", "media", definitions, {})), ["media"]);
  assert.deepEqual(Array.from(resourcesForView("resource", "orders", definitions, {})), []);
});

test("unknown or unconfigured views load no resources", () => {
  assert.deepEqual(Array.from(resourcesForView("settings", null, definitions, {})), []);
  assert.deepEqual(Array.from(resourcesForView("overview", null, definitions, null)), []);
});


test("manual recovery selects every unique configured resource and ignores invalid definitions", () => {
  assert.deepEqual(
    Array.from(allConfiguredResources([
      { name: "pages" }, { name: "media" }, { name: "pages" }, {}, null,
      { name: "" }, { name: 42 }
    ])),
    ["pages", "media"]
  );
});
