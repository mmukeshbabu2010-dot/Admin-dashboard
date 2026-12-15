import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../js/api.js", import.meta.url), "utf8");
const totalsSource = fs.readFileSync(new URL("../js/total-value.js", import.meta.url), "utf8");
const context = {
  window: {
    ADMIN_CONFIG: {
      settings: { demoMode: true },
      api: { auth: { tokenKey: "legacy-token", type: "bearer" }, endpoints: {} }
    },
    SAMPLE_DATA: {}
  },
  localStorage: { removeItem() {}, getItem() { return null; }, setItem() {} }
};
vm.runInNewContext(totalsSource, context);
context.AdminTotals = context.window.AdminTotals;
vm.runInNewContext(source, context);
const normalizeList = context.window.AdminApi.normalizeList;

test("server totals are returned as numbers for pagination maths", () => {
  assert.equal(normalizeList({ data: [{ id: 1 }, { id: 2 }], total: "12" }).total, 12);
});

test("a missing or unusable server total falls back to the loaded row count", () => {
  assert.equal(normalizeList({ data: [{ id: 1 }, { id: 2 }] }).total, 2);
  assert.equal(normalizeList({ data: [{ id: 1 }, { id: 2 }], total: "not-a-number" }).total, 2);
  assert.equal(normalizeList({ data: [{ id: 1 }, { id: 2 }], total: -3 }).total, 2);
  assert.equal(normalizeList({ data: [{ id: 1 }, { id: 2 }], total: null }).total, 2);
  assert.equal(normalizeList({ data: [{ id: 1 }, { id: 2 }], total: "" }).total, 2);
  assert.equal(normalizeList({ data: [{ id: 1 }, { id: 2 }], total: "   " }).total, 2);
});

test("plain arrays and alternate list envelopes keep accurate totals", () => {
  assert.equal(normalizeList([{ id: 1 }]).total, 1);
  assert.equal(normalizeList({ items: [{ id: 1 }, { id: 2 }], total: "40" }).total, 40);
  assert.equal(normalizeList({ results: [{ id: 1 }] }).total, 1);
  assert.equal(normalizeList(null).total, 0);
});
