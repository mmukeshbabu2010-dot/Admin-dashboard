import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../js/reload-state.js", import.meta.url), "utf8");
const context = { window: {} };
vm.runInNewContext(source, context);
const reloadState = context.window.AdminReloadState;

test("reload notifications are suppressed when any result was superseded", () => {
  assert.equal(reloadState.shouldNotify([{ name: "pages", ok: true }, { name: "media", ok: false, stale: true }]), false);
});

test("reload notifications remain enabled for current success and failure results", () => {
  assert.equal(reloadState.shouldNotify([{ name: "pages", ok: true }]), true);
  assert.equal(reloadState.shouldNotify([{ name: "pages", ok: false, error: "offline" }]), true);
  assert.equal(reloadState.shouldNotify([]), true);
});

test("resource completions rerender data views but not resource-independent Settings", () => {
  assert.equal(reloadState.shouldRerenderView("overview"), true);
  assert.equal(reloadState.shouldRerenderView("analytics"), true);
  assert.equal(reloadState.shouldRerenderView("settings"), false);
  assert.equal(reloadState.shouldRerenderView("sites"), false);
  assert.equal(reloadState.shouldRerenderView("resource"), false);
});
