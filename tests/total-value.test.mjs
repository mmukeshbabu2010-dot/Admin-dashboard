import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../js/total-value.js", import.meta.url), "utf8");
const context = { window: {} };
vm.runInNewContext(source, context);
const value = context.window.AdminTotals.value;

test("valid numeric totals are returned as numbers", () => {
  assert.equal(value("12", 2), 12);
  assert.equal(value(12, 2), 12);
  assert.equal(value(0, 2), 0);
});

test("null, empty and whitespace-only server totals fall back", () => {
  assert.equal(value(null, 2), 2);
  assert.equal(value(undefined, 2), 2);
  assert.equal(value("", 2), 2);
  assert.equal(value("   ", 2), 2);
});

test("negative, non-numeric and boolean totals fall back", () => {
  assert.equal(value(-1, 2), 2);
  assert.equal(value("-3", 2), 2);
  assert.equal(value("many", 2), 2);
  assert.equal(value(NaN, 2), 2);
  assert.equal(value(true, 2), 2);
});
