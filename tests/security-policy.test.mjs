import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const security = await readFile(new URL("../docs/security-model.md", import.meta.url), "utf8");
const prompt = await readFile(new URL("../docs/prompt-injection-security.md", import.meta.url), "utf8");

test("static dashboard sets a baseline CSP and referrer policy", () => {
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /default-src 'self'/);
  assert.match(html, /object-src 'none'/);
  assert.match(html, /base-uri 'none'/);
  assert.match(html, /script-src 'self'/);
  assert.match(html, /connect-src 'self' https:\/\/api\.example\.com/);
  assert.match(html, /strict-origin-when-cross-origin/);
});

test("security docs accurately describe prompt-injection scope and residual risk", () => {
  assert.match(security, /no LLM agent or retrieval pipeline/);
  assert.match(prompt, /untrusted data/);
  assert.match(prompt, /Prompt injection cannot be eliminated/);
  assert.match(prompt, /explicit confirmation/);
});
