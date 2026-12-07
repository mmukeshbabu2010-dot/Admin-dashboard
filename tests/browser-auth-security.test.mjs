import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const api = await readFile(new URL("../js/api.js", import.meta.url), "utf8");
const app = await readFile(new URL("../js/app.js", import.meta.url), "utf8");
const config = await readFile(new URL("../js/config.js", import.meta.url), "utf8");

test("live browser auth does not persist or render bearer/API-key tokens", () => {
  assert.match(api, /token: function \(\) \{ return ""; \}/);
  assert.match(api, /Browser-managed API tokens are disabled/);
  assert.doesNotMatch(api, /sessionStorage\.setItem|localStorage\.setItem\(API\.auth\.tokenKey/);
  assert.doesNotMatch(app, /token-input|save-token|clear-token/);
  assert.match(config, /type: "cookie"/);
  assert.match(api, /X-CSRF-Token/);
  assert.match(api, /restoreSession: function/);
  assert.match(app, /Api\.restoreSession\(\)/);
  assert.match(app, /admin\.signOut|logout/);
});

test("authenticated browser requests validate HTTPS host and reject redirects", () => {
  assert.match(api, /base\.protocol !== "https:"/);
  assert.match(api, /allowedHosts\.includes\(base\.hostname\.toLowerCase\(\)\)/);
  assert.match(api, /redirect: "error"/);
  assert.match(api, /credentials: API\.auth\.type === "cookie"/);
});
