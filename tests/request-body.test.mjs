import test from "node:test";
import assert from "node:assert/strict";
import { readLimitedBody } from "../supabase/functions/_shared/read-limited-body.mjs";

test("bounded reader accepts a body within its byte limit", async () => {
  const request = new Request("https://example.test", { method: "POST", body: '{"ok":true}' });
  assert.equal(await readLimitedBody(request, 32), '{"ok":true}');
});

test("bounded reader rejects an oversized stream without Content-Length", async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(6)); controller.enqueue(new Uint8Array(6)); },
    cancel() { cancelled = true; },
  });
  const request = new Request("https://example.test", { method: "POST", body: stream, duplex: "half" });
  await assert.rejects(readLimitedBody(request, 8), /request_too_large/);
  assert.equal(cancelled, true);
});

test("bounded reader rejects a declared oversized body before reading", async () => {
  const request = new Request("https://example.test", { method: "POST", headers: { "content-length": "9000" }, body: "{}" });
  await assert.rejects(readLimitedBody(request, 8192), /request_too_large/);
});
