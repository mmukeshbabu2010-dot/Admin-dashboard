/**
 * Read a request body with a hard byte cap before buffering the complete payload.
 * @param {Request} request
 * @param {number} [maxBytes]
 * @returns {Promise<string>}
 */
export async function readLimitedBody(request, maxBytes = 8192) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new TypeError("invalid_body_limit");
  const declared = Number(request.headers.get("content-length") || "0");
  if (Number.isFinite(declared) && declared > maxBytes) throw new RangeError("request_too_large");
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel("request_too_large");
        throw new RangeError("request_too_large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}
