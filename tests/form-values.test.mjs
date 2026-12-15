import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../js/form-values.js", import.meta.url), "utf8");
const context = { window: {} };
vm.runInNewContext(source, context);
const { parseDate, dateInputValue, selectOptions } = context.window.AdminFormValues;

test("date-only values parse as local calendar dates", () => {
  const date = parseDate("2026-12-07");
  assert.equal(date.getFullYear(), 2026);
  assert.equal(date.getMonth(), 11);
  assert.equal(date.getDate(), 7);
});

test("ISO timestamps use their stored calendar day, not the UTC shift", () => {
  const date = parseDate("2026-12-07T23:30:00.000Z");
  assert.equal(date.getFullYear(), 2026);
  assert.equal(date.getMonth(), 11);
  assert.equal(date.getDate(), 7);
});

test("impossible calendar dates are rejected instead of rolling over", () => {
  assert.equal(parseDate("2026-02-31"), null);
  assert.equal(parseDate("2026-13-01"), null);
});

test("date inputs keep the stored calendar day for an ISO timestamp", () => {
  assert.equal(dateInputValue("2026-12-07T23:30:00.000Z"), "2026-12-07");
});

test("date inputs accept an existing YYYY-MM-DD value unchanged", () => {
  assert.equal(dateInputValue("2026-12-07"), "2026-12-07");
});

test("date inputs blank unusable values rather than saving an invalid date", () => {
  assert.equal(dateInputValue("not a date"), "");
  assert.equal(dateInputValue(""), "");
  assert.equal(dateInputValue(null), "");
});

test("a stored select value outside the configured options stays selectable", () => {
  const options = selectOptions(["active", "invited"], "suspended");
  assert.deepEqual(Array.from(options), ["active", "invited", "suspended"]);
});

test("configured select options are not duplicated", () => {
  const options = selectOptions(["active", "invited"], "active");
  assert.deepEqual(Array.from(options), ["active", "invited"]);
});

test("empty or missing select values add no option", () => {
  assert.deepEqual(Array.from(selectOptions(["active"], "")), ["active"]);
  assert.deepEqual(Array.from(selectOptions(null, "active")), ["active"]);
});
