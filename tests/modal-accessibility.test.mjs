import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appSource = fs.readFileSync(path.join(root, "js/app.js"), "utf8");
const htmlSource = fs.readFileSync(path.join(root, "index.html"), "utf8");
const moduleSource = fs.readFileSync(path.join(root, "js/modal-accessibility.js"), "utf8");

function loadAccessibility() {
  const window = {};
  vm.runInNewContext(moduleSource, { window });
  return window.AdminModalAccessibility;
}

function loadFallback() {
  const start = appSource.indexOf("  function createModalAccessibilityFallback()");
  assert.notEqual(start, -1, "fallback factory exists");
  const open = appSource.indexOf("{", start);
  let depth = 0;
  let end = -1;
  for (let i = open; i < appSource.length; i += 1) {
    if (appSource[i] === "{") depth += 1;
    else if (appSource[i] === "}") {
      depth -= 1;
      if (depth === 0) { end = i + 1; break; }
    }
  }
  assert.notEqual(end, -1, "fallback factory is balanced");
  const context = {};
  vm.runInNewContext(appSource.slice(start, end) + "\nglobalThis.factory = createModalAccessibilityFallback;", context);
  return context.factory();
}

function element({ visible = true, hidden = false } = {}) {
  return {
    focused: false,
    attributes: {},
    getClientRects: () => visible ? [{}] : [],
    getAttribute(name) { return name in this.attributes ? this.attributes[name] : (name === "aria-hidden" && hidden ? "true" : null); },
    setAttribute(name, value) { this.attributes[name] = value; },
    focus() { this.focused = true; },
  };
}

function event(shiftKey = false) {
  return { key: "Tab", shiftKey, prevented: false, preventDefault() { this.prevented = true; } };
}

function overlayWith(items, dialog = element()) {
  return {
    items,
    dialog,
    querySelectorAll() { return this.items; },
    querySelector(selector) { return selector === '[role="dialog"]' ? this.dialog : null; },
    contains(target) { return this.items.includes(target) || target === this.dialog; },
  };
}

test("all four modal entry points use the shared activation helper", () => {
  for (const name of ["openSiteForm", "openSiteGuide", "openForm", "confirmDelete"]) {
    const start = appSource.indexOf(`function ${name}(`);
    assert.notEqual(start, -1, `${name} exists`);
    const next = appSource.indexOf("\n  function ", start + 1);
    const body = appSource.slice(start, next === -1 ? appSource.length : next);
    assert.match(body, /focusFirstIn\(\$\("\[data-overlay\]"\)\)/, `${name} activates its modal`);
  }
  assert.match(appSource, /function focusFirstIn\(overlay\)\s*\{\s*ModalAccessibility\.activate\(document\.body, overlay\);/);
  const closeStart = appSource.indexOf("function closeModal(");
  const closeEnd = appSource.indexOf("\n  function ", closeStart + 1);
  assert.match(appSource.slice(closeStart, closeEnd), /ModalAccessibility\.deactivate\(document\.body\)/);
  assert.match(appSource, /ModalAccessibility\.trapFocus\(event, overlay, document\.activeElement\)/);
  const helperPosition = htmlSource.indexOf('src="js/modal-accessibility.js"');
  const appPosition = htmlSource.indexOf('src="js/app.js"');
  assert.ok(helperPosition >= 0, "modal helper script exists");
  assert.ok(appPosition >= 0, "app script exists");
  assert.ok(helperPosition < appPosition, "helper loads before the app");
  assert.match(appSource, /window\.AdminModalAccessibility \|\| createModalAccessibilityFallback\(\)/);
  assert.match(appSource, /function createModalAccessibilityFallback\(\)/);
  for (const method of ["activate", "deactivate", "trapFocus"]) {
    assert.match(appSource, new RegExp(method + "\\("));
  }
});

test("activation locks page scrolling and focuses the first form control", () => {
  const api = loadAccessibility();
  const classes = new Set();
  const body = { classList: { add: (v) => classes.add(v), remove: (v) => classes.delete(v) } };
  const input = element();
  const overlay = { querySelector: (selector) => selector.startsWith("input") ? input : null };
  api.activate(body, overlay);
  assert.equal(classes.has("modal-open"), true);
  assert.equal(input.focused, true);
});

test("deactivation unlocks page scrolling", () => {
  const api = loadAccessibility();
  const classes = new Set(["modal-open"]);
  api.deactivate({ classList: { remove: (v) => classes.delete(v) } });
  assert.equal(classes.has("modal-open"), false);
});

test("app fallback keeps modal lifecycle and focus trapping available if helper loading fails", () => {
  const api = loadFallback();
  const classes = new Set();
  const body = { classList: { add: (v) => classes.add(v), remove: (v) => classes.delete(v) } };
  const first = element(); const last = element();
  const overlay = overlayWith([first, last]);
  api.activate(body, overlay);
  assert.equal(classes.has("modal-open"), true);
  const e = event();
  api.trapFocus(e, overlay, last);
  assert.equal(e.prevented, true);
  assert.equal(first.focused, true);
  api.deactivate(body);
  assert.equal(classes.has("modal-open"), false);
});

test("Tab wraps from the last visible control to the first", () => {
  const api = loadAccessibility();
  const first = element(); const last = element();
  const overlay = overlayWith([first, last]);
  const e = event();
  assert.equal(api.trapFocus(e, overlay, last), true);
  assert.equal(e.prevented, true);
  assert.equal(first.focused, true);
});

test("Shift+Tab wraps from the first control to the last", () => {
  const api = loadAccessibility();
  const first = element(); const last = element();
  const overlay = overlayWith([first, last]);
  const e = event(true);
  api.trapFocus(e, overlay, first);
  assert.equal(e.prevented, true);
  assert.equal(last.focused, true);
});

test("hidden and non-rendered controls are excluded from focus order", () => {
  const api = loadAccessibility();
  const hidden = element({ hidden: true });
  const invisible = element({ visible: false });
  const visible = element();
  const overlay = overlayWith([hidden, invisible, visible]);
  const e = event();
  api.trapFocus(e, overlay, visible);
  assert.equal(e.prevented, true);
  assert.equal(visible.focused, true);
});

test("focus outside the modal is returned to the first or last control", () => {
  const api = loadAccessibility();
  const first = element(); const last = element();
  const overlay = overlayWith([first, last]);
  const outside = element();
  const forward = event();
  api.trapFocus(forward, overlay, outside);
  assert.equal(forward.prevented, true);
  assert.equal(first.focused, true);
  const backward = event(true);
  api.trapFocus(backward, overlay, outside);
  assert.equal(backward.prevented, true);
  assert.equal(last.focused, true);
});

test("empty focus order moves focus to the dialog fallback", () => {
  const api = loadAccessibility();
  const dialog = element();
  const overlay = overlayWith([], dialog);
  const e = event();
  api.trapFocus(e, overlay, element());
  assert.equal(e.prevented, true);
  assert.equal(dialog.attributes.tabindex, "-1");
  assert.equal(dialog.focused, true);
});
