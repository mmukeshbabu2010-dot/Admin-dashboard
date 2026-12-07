import test from "node:test";
import assert from "node:assert/strict";
import { readJsonBody } from "../supabase/functions/dashboard-api/read-body.mjs";

function requestFromChunks(chunks, headers = {}) {
  const encoded = chunks.map((chunk) => new TextEncoder().encode(chunk));
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of encoded) controller.enqueue(chunk);
      controller.close();
    },
  });
  return new Request("https://dashboard.example.test/api", { method: "POST", headers, body: stream, duplex: "half" });
}

test("accepts a valid JSON body within the UTF-8 byte limit", async () => {
  const result = await readJsonBody(requestFromChunks(['{"ok":true,"name":"dashboard"}']));
  assert.deepEqual(result, { ok: true, name: "dashboard" });
});

test("rejects multibyte JSON payloads over the byte limit", async () => {
  const raw = JSON.stringify({ text: "😀".repeat(3000) });
  assert.ok(new TextEncoder().encode(raw).byteLength > 8192);
  assert.ok(raw.length < 8192);
  await assert.rejects(readJsonBody(requestFromChunks([raw])), { status: 413, code: "request_too_large" });
});

test("rejects oversized streamed bodies even without Content-Length", async () => {
  await assert.rejects(readJsonBody(requestFromChunks(["x".repeat(5000), "y".repeat(5000)])), { status: 413, code: "request_too_large" });
});

test("rejects an oversized declared body before reading it", async () => {
  await assert.rejects(readJsonBody(requestFromChunks(["{}"], { "content-length": "9000" })), { status: 413, code: "request_too_large" });
});


test("rejects malformed Content-Length values", async () => {
  await assert.rejects(readJsonBody(requestFromChunks(["{}"], { "content-length": "unknown" })), { status: 400, code: "invalid_content_length" });
});
