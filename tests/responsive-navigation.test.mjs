import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appSource = fs.readFileSync(path.join(root, "js/app.js"), "utf8");
const cssSource = fs.readFileSync(path.join(root, "css/styles.css"), "utf8");

function extractFunction(source, name) {
  const start = source.indexOf("function " + name + "(");
  assert.notEqual(start, -1, name + " exists");
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    else if (source[i] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(name + " has balanced braces");
}

test("mobile navigation uses a labelled disclosure button and controlled nav landmark", () => {
  assert.match(appSource, /class="nav-toggle btn ghost" data-act="nav-toggle" aria-controls="primary-navigation" aria-expanded="false"/);
  assert.match(appSource, /<nav class="nav" id="primary-navigation" aria-label="Main">/);
  assert.match(appSource, /if \(act === "nav-toggle"\)/);
  assert.match(appSource, /setMobileNavOpen\(target\.getAttribute\("aria-expanded"\) !== "true"\)/);
});

test("the active destination is exposed with aria-current", () => {
  assert.match(appSource, /function currentAttr\(isCurrent\)/);
  assert.match(appSource, /currentAttr\(active === "overview"\)/);
  assert.match(appSource, /currentAttr\(active === "sites"\)/);
  assert.match(appSource, /currentAttr\(active === "analytics"\)/);
  assert.match(appSource, /currentAttr\(active === "settings"\)/);
  assert.match(appSource, /currentAttr\(on\)/);
});

test("Escape closes an expanded mobile menu and restores focus to its toggle", () => {
  assert.match(appSource, /if \(\$\("\.sidebar\.nav-open"\)\)[\s\S]*?setMobileNavOpen\(false, true\)/);
  const helper = extractFunction(appSource, "setMobileNavOpen");
  const elements = {
    sidebar: { classes: new Set(), classList: { toggle(name, on) { if (on) this.owner.classes.add(name); else this.owner.classes.delete(name); }, owner: null } },
    toggle: { attrs: { "aria-expanded": "false" }, focused: false, setAttribute(name, value) { this.attrs[name] = value; }, focus() { this.focused = true; } }
  };
  elements.sidebar.classList.owner = elements.sidebar;
  const context = { $: (selector) => selector === ".sidebar" ? elements.sidebar : elements.toggle };
  vm.runInNewContext(helper + "; globalThis.run = setMobileNavOpen;", context);
  context.run(true, false);
  assert.equal(elements.sidebar.classes.has("nav-open"), true);
  assert.equal(elements.toggle.attrs["aria-expanded"], "true");
  context.run(false, true);
  assert.equal(elements.sidebar.classes.has("nav-open"), false);
  assert.equal(elements.toggle.attrs["aria-expanded"], "false");
  assert.equal(elements.toggle.focused, true);
});

test("mobile navigation expands vertically instead of requiring horizontal sidebar scrolling", () => {
  assert.match(cssSource, /@media\(max-width:900px\)[\s\S]*?\.sidebar\.nav-open \.nav\{display:flex\}/);
  assert.match(cssSource, /\.nav\{\s*display:none;[\s\S]*?flex-direction:column/);
  const mobileRules = cssSource.slice(cssSource.lastIndexOf("/* Familiar, disclosure-based mobile navigation"));
  assert.doesNotMatch(mobileRules, /overflow-x:auto/);
});

test("primary mobile controls have at least 44px target dimensions", () => {
  assert.match(cssSource, /\.nav-item\{width:100%;min-height:44px/);
  assert.match(cssSource, /\.nav-toggle\{[\s\S]*?min-height:44px/);
  assert.match(cssSource, /\.icon-btn\{width:44px;height:44px\}/);
  assert.match(cssSource, /\.workspace-open,\.workspace-retry\{min-height:44px\}/);
});

test("authenticated shell provides a keyboard skip link and main landmark", () => {
  assert.match(appSource, /class="skip-link" href="#view">Skip to main content/);
  assert.match(appSource, /<main class="main" id="main-content">/);
  assert.match(appSource, /<section id="view" tabindex="-1" aria-label="Main content">/);
});


test("route navigation moves focus to the newly rendered main view", () => {
  const goFunction = extractFunction(appSource, "go");
  const events = [];
  let rendered = false;
  const mainView = {
    focus(options) {
      assert.equal(rendered, true, "focus happens after the new view is rendered");
      events.push(options);
    }
  };
  const context = {
    state: { view: "overview", resource: null, q: "search", page: 3, sort: "name" },
    renderApp() { rendered = true; },
    $: (selector) => selector === "#view" ? mainView : null,
    updateSub() {},
    loadCurrent() {},
    window: { scrollTo() {} }
  };
  vm.runInNewContext(goFunction + "; globalThis.run = go;", context);
  context.run("sites");
  assert.equal(context.state.view, "sites");
  assert.equal(context.state.resource, null);
  assert.equal(events.length, 1);
  assert.equal(events[0].preventScroll, true);
});
