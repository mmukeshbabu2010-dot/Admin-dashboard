import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../js/resource-state.js", import.meta.url), "utf8");
const context = { window: {} };
vm.runInNewContext(source, context);
const invalidateResources = context.window.AdminResourceState.invalidateResources;

test("credential invalidation clears cached data and advances request IDs", () => {
  const state = {
    requestSequence: 4,
    requestIds: { pages: 3, media: 4 },
    cache: { pages: [{ id: 1 }], media: [{ id: 2 }] },
    errors: { pages: "old error" },
    totals: { pages: 1, media: 1 },
    serverPaged: { pages: true }
  };

  invalidateResources(state, ["pages", "media"]);

  assert.equal(state.requestIds.pages, 5);
  assert.equal(state.requestIds.media, 6);
  assert.equal(state.requestSequence, 6);
  assert.equal("pages" in state.cache, false);
  assert.equal("media" in state.cache, false);
  assert.equal("pages" in state.errors, false);
  assert.equal("pages" in state.totals, false);
  assert.equal("media" in state.totals, false);
  assert.equal("pages" in state.serverPaged, false);
});

test("credential invalidation ignores invalid resource names", () => {
  const state = { requestSequence: 0, requestIds: {}, cache: {}, errors: {}, totals: {}, serverPaged: {} };
  invalidateResources(state, ["", null, 42]);
  assert.equal(state.requestSequence, 0);
  assert.deepEqual(state.requestIds, {});
});
