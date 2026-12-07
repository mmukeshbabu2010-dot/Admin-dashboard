/**
 * Read a JSON request body with a hard UTF-8 byte limit enforced while streaming.
 * @param {Request} request
 * @param {(status: number, code: string) => Error} makeError
 */
export async function readJsonBody(request, makeError = (status, code) => {
  const error = new Error(code);
  error.status = status;
  error.code = code;
  return error;
}) {
  const maxBytes = 8192;
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader !== null) {
    if (!/^\d+$/.test(contentLengthHeader)) {
      throw makeError(400, "invalid_content_length");
    }
    const contentLength = Number(contentLengthHeader);
    if (!Number.isSafeInteger(contentLength)) {
      throw makeError(400, "invalid_content_length");
    }
    if (contentLength > maxBytes) throw makeError(413, "request_too_large");
  }

  const reader = request.body?.getReader();
  if (!reader) return {};
  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        try { await reader.cancel(); } catch { /* preserve the size-limit error */ }
        throw makeError(413, "request_too_large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  if (bytes.byteLength === 0) return {};
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw makeError(400, "invalid_json");
  }
}
