/**
 * Server-only dashboard-to-site request signing and verification.
 * Secrets and replay storage must be supplied by the server integration.
 */
if (typeof window !== "undefined") throw new Error("Signed request utilities are server-only");

const encoder = new TextEncoder();
export const SIGNED_REQUEST_MAX_BODY_BYTES = 64 * 1024;
export const SIGNED_REQUEST_CLOCK_SKEW_SECONDS = 60;
export const SIGNED_REQUEST_STORE_CLOCK_TOLERANCE_SECONDS = 5;
export const SIGNED_REQUEST_HEADERS = Object.freeze({
  keyId: "x-dashboard-key-id",
  siteId: "x-dashboard-site-id",
  actorId: "x-dashboard-actor-id",
  timestamp: "x-dashboard-timestamp",
  nonce: "x-dashboard-nonce",
  signature: "x-dashboard-signature",
});

export class SignedRequestError extends Error {
  constructor(code = "invalid_signed_request") {
    super(code);
    this.name = "SignedRequestError";
    this.code = code;
    this.status = code === "replay_store_unavailable" || code === "replay_store_clock_invalid" ? 503 : 401;
  }
}

async function cryptoApi(provider) {
  const value = provider ?? globalThis.crypto;
  if (value && value.subtle && typeof value.getRandomValues === "function") return value;
  if (provider == null && typeof process !== "undefined" && process.versions && process.versions.node) {
    const nodeCrypto = await import("node:crypto");
    const fallback = nodeCrypto.webcrypto;
    if (fallback && fallback.subtle && typeof fallback.getRandomValues === "function") return fallback;
  }
  throw new TypeError("Web Crypto is required for signed requests");
}

function secretBytes(secret) {
  const bytes = typeof secret === "string" ? encoder.encode(secret)
    : secret instanceof Uint8Array ? secret
    : secret instanceof ArrayBuffer ? new Uint8Array(secret)
    : null;
  if (!bytes || bytes.byteLength < 32) throw new TypeError("Signing secrets must contain at least 32 bytes");
  return bytes;
}

function bodyBytes(body) {
  if (body === undefined || body === null) return new Uint8Array();
  if (typeof body === "string") return encoder.encode(body);
  if (body instanceof Uint8Array) return body;
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  throw new TypeError("Signed request body must be raw bytes or a string");
}

function hex(bytes) {
  return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
}

function fromHex(value) {
  if (typeof value !== "string" || !/^(?:[a-f0-9]{2}){32}$/i.test(value)) return null;
  const bytes = new Uint8Array(value.length / 2);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = parseInt(value.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

function validatePath(path) {
  if (typeof path !== "string" || path.length < 1 || path.length > 2048 || !path.startsWith("/") ||
      path.startsWith("//") || path.includes("\\") || path.includes("#") || /[\u0000-\u0020\u007f]/.test(path)) {
    throw new TypeError("Signed request path must be a safe origin-relative path");
  }
  let url;
  try { url = new URL(path, "https://signed-request.invalid"); }
  catch { throw new TypeError("Invalid signed request path"); }
  if (url.origin !== "https://signed-request.invalid" || url.pathname + url.search !== path || url.hash) {
    throw new TypeError("Signed request path is not canonical");
  }
  for (const segment of url.pathname.split("/")) {
    let decoded;
    try { decoded = decodeURIComponent(segment); }
    catch { throw new TypeError("Invalid path encoding"); }
    if (decoded === "." || decoded === ".." || decoded.includes("/") || decoded.includes("\\") || /[\u0000-\u001f\u007f]/.test(decoded)) {
      throw new TypeError("Unsafe path segment");
    }
  }
  return path;
}

function validateIdentity({ keyId, siteId, actorId, method, path, timestamp, nonce }) {
  if (typeof keyId !== "string" || !/^[A-Za-z0-9._-]{1,64}$/.test(keyId)) throw new TypeError("Invalid signing key ID");
  if (typeof siteId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(siteId)) throw new TypeError("Invalid site ID");
  if (typeof actorId !== "string" || !/^[A-Za-z0-9._:@-]{1,128}$/.test(actorId)) throw new TypeError("Invalid actor ID");
  if (typeof method !== "string" || !/^[A-Z]{3,10}$/.test(method)) throw new TypeError("HTTP method must be uppercase and valid");
  validatePath(path);
  if (!Number.isSafeInteger(timestamp) || timestamp < 1) throw new TypeError("Invalid signed request timestamp");
  if (typeof nonce !== "string" || !/^[A-Za-z0-9_-]{20,64}$/.test(nonce)) throw new TypeError("Invalid signed request nonce");
}

async function bodyDigest(body, crypto) {
  const bytes = bodyBytes(body);
  if (bytes.byteLength > SIGNED_REQUEST_MAX_BODY_BYTES) throw new RangeError("Signed request body is too large");
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
}

function canonicalRequest({ keyId, siteId, actorId, timestamp, nonce, method, path, bodyHash }) {
  return ["dashboard-request-v1", keyId, siteId, actorId, String(timestamp), nonce, method, path, bodyHash].join("\n");
}

function randomNonce(crypto) {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const value of bytes) binary += String.fromCharCode(value);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function readHeader(headers, name) {
  if (headers && typeof headers.get === "function") return headers.get(name);
  if (!headers || typeof headers !== "object") return null;
  const entry = Object.entries(headers).find(([key]) => key.toLowerCase() === name);
  return entry ? String(entry[1]) : null;
}

function keyRecord(keys, keyId) {
  if (keys instanceof Map) return keys.get(keyId);
  if (keys && typeof keys === "object" && Object.hasOwn(keys, keyId)) return keys[keyId];
  return null;
}

export async function signDashboardRequest({
  secret, keyId, siteId, actorId, method, path, body = new Uint8Array(),
  timestamp = Math.floor(Date.now() / 1000), nonce, cryptoProvider,
}) {
  const crypto = await cryptoApi(cryptoProvider);
  const requestNonce = nonce || randomNonce(crypto);
  validateIdentity({ keyId, siteId, actorId, method, path, timestamp, nonce: requestNonce });
  const bodyHash = await bodyDigest(body, crypto);
  const canonical = canonicalRequest({ keyId, siteId, actorId, timestamp, nonce: requestNonce, method, path, bodyHash });
  const key = await crypto.subtle.importKey("raw", secretBytes(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(canonical)));
  return Object.freeze({
    [SIGNED_REQUEST_HEADERS.keyId]: keyId,
    [SIGNED_REQUEST_HEADERS.siteId]: siteId,
    [SIGNED_REQUEST_HEADERS.actorId]: actorId,
    [SIGNED_REQUEST_HEADERS.timestamp]: String(timestamp),
    [SIGNED_REQUEST_HEADERS.nonce]: requestNonce,
    [SIGNED_REQUEST_HEADERS.signature]: hex(signature),
  });
}

export async function verifyDashboardRequest({
  headers, method, path, body = new Uint8Array(), expectedSiteId, keys,
  now, clock = () => (now ?? Math.floor(Date.now() / 1000)),
  maxClockSkewSeconds = SIGNED_REQUEST_CLOCK_SKEW_SECONDS,
  consumeNonce, cryptoProvider,
}) {
  if (typeof consumeNonce !== "function") throw new TypeError("A durable atomic consumeNonce callback is required");
  if (typeof clock !== "function" || !Number.isSafeInteger(maxClockSkewSeconds) || maxClockSkewSeconds < 1 || maxClockSkewSeconds > 300) {
    throw new TypeError("Invalid signed request clock configuration");
  }
  const initialNow = clock();
  if (!Number.isSafeInteger(initialNow)) throw new TypeError("Invalid signed request clock value");
  const crypto = await cryptoApi(cryptoProvider);
  const keyId = readHeader(headers, SIGNED_REQUEST_HEADERS.keyId);
  const siteId = readHeader(headers, SIGNED_REQUEST_HEADERS.siteId);
  const actorId = readHeader(headers, SIGNED_REQUEST_HEADERS.actorId);
  const timestampText = readHeader(headers, SIGNED_REQUEST_HEADERS.timestamp);
  const nonce = readHeader(headers, SIGNED_REQUEST_HEADERS.nonce);
  const signatureText = readHeader(headers, SIGNED_REQUEST_HEADERS.signature);
  if (!timestampText || !/^[0-9]{1,12}$/.test(timestampText)) throw new SignedRequestError("invalid_timestamp");
  const timestamp = Number(timestampText);
  if (String(timestamp) !== timestampText) throw new SignedRequestError("invalid_timestamp");
  try { validateIdentity({ keyId, siteId, actorId, method, path, timestamp, nonce }); }
  catch { throw new SignedRequestError("invalid_signed_request"); }
  if (siteId !== expectedSiteId) throw new SignedRequestError("site_mismatch");
  if (Math.abs(initialNow - timestamp) > maxClockSkewSeconds) throw new SignedRequestError("request_expired");
  const record = keyRecord(keys, keyId);
  const secret = record && typeof record === "object" ? record.secret : null;
  if (!record || typeof record !== "object" || record.siteId !== siteId || !secret ||
      (record.notBefore !== undefined && (!Number.isSafeInteger(record.notBefore) || initialNow < record.notBefore)) ||
      (record.notAfter !== undefined && (!Number.isSafeInteger(record.notAfter) || initialNow > record.notAfter))) {
    throw new SignedRequestError("unknown_or_inactive_key");
  }
  const signature = fromHex(signatureText);
  if (!signature) throw new SignedRequestError("invalid_signature");
  let bodyHash;
  try { bodyHash = await bodyDigest(body, crypto); }
  catch { throw new SignedRequestError("invalid_signed_request"); }
  const canonical = canonicalRequest({ keyId, siteId, actorId, timestamp, nonce, method, path, bodyHash });
  let valid = false;
  try {
    const key = await crypto.subtle.importKey("raw", secretBytes(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    valid = await crypto.subtle.verify("HMAC", key, signature, encoder.encode(canonical));
  } catch { valid = false; }
  if (!valid) throw new SignedRequestError("invalid_signature");
  // Recheck after asynchronous cryptography so a request cannot age out while being verified.
  const verifiedAt = clock();
  if (!Number.isSafeInteger(verifiedAt)) throw new TypeError("Invalid signed request clock value");
  if (Math.abs(verifiedAt - timestamp) > maxClockSkewSeconds) throw new SignedRequestError("request_expired");
  if ((record.notBefore !== undefined && verifiedAt < record.notBefore) ||
      (record.notAfter !== undefined && verifiedAt > record.notAfter)) throw new SignedRequestError("unknown_or_inactive_key");

  // expiresAt is exclusive. Keep a small clock-skew buffer for the atomic replay-store decision.
  const expiresAt = Math.max(verifiedAt, timestamp) + maxClockSkewSeconds + SIGNED_REQUEST_STORE_CLOCK_TOLERANCE_SECONDS + 1;
  let consumed;
  try {
    consumed = await consumeNonce({
      siteId, keyId, nonce, expiresAt, verifiedAt,
      storeClockToleranceSeconds: SIGNED_REQUEST_STORE_CLOCK_TOLERANCE_SECONDS,
    });
  } catch { throw new SignedRequestError("replay_store_unavailable"); }
  if (!consumed || consumed.accepted !== true) throw new SignedRequestError("replayed_request");
  if (!Number.isSafeInteger(consumed.consumedAt) || consumed.consumedAt >= expiresAt ||
      Math.abs(consumed.consumedAt - verifiedAt) > SIGNED_REQUEST_STORE_CLOCK_TOLERANCE_SECONDS) {
    throw new SignedRequestError("replay_store_clock_invalid");
  }
  return Object.freeze({ siteId, actorId, keyId, issuedAt: timestamp, nonce });
}
