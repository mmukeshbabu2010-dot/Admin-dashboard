/** Server-only AES-256-GCM envelope encryption for per-site adapter credentials. */
if (typeof window !== "undefined") throw new Error("Credential encryption utilities are server-only");

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { ignoreBOM: true });
const VERSION = 1;
const ALGORITHM = "AES-256-GCM";

async function cryptoApi(provider) {
  const value = provider ?? globalThis.crypto;
  if (value && value.subtle && typeof value.getRandomValues === "function") return value;
  if (provider == null && typeof process !== "undefined" && process.versions && process.versions.node) {
    const nodeCrypto = await import("node:crypto");
    const fallback = nodeCrypto.webcrypto;
    if (fallback && fallback.subtle && typeof fallback.getRandomValues === "function") return fallback;
  }
  throw new TypeError("Web Crypto is required for credential encryption");
}

function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value) || value.length % 4 === 1) {
    throw new TypeError("Invalid base64url credential value");
  }
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  let binary;
  try { binary = atob(padded); } catch { throw new TypeError("Invalid base64url credential value"); }
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  if (bytesToBase64Url(bytes) !== value) throw new TypeError("Non-canonical base64url credential value");
  return bytes;
}

function encryptionKeyBytes(value) {
  const bytes = typeof value === "string" ? base64UrlToBytes(value)
    : value instanceof Uint8Array ? value
    : value instanceof ArrayBuffer ? new Uint8Array(value)
    : null;
  if (!bytes || bytes.byteLength !== 32) throw new TypeError("Credential encryption key must be exactly 32 bytes");
  return bytes;
}

function credentialBytes(value) {
  if (typeof value !== "string") {
    throw new TypeError("Credential must be a string containing at least 32 UTF-8 bytes");
  }
  for (let index = 0; index < value.length; index += 1) {
    const unit = value.charCodeAt(index);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) {
        throw new TypeError("Credential must not contain unpaired UTF-16 surrogates");
      }
      index += 1;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) {
      throw new TypeError("Credential must not contain unpaired UTF-16 surrogates");
    }
  }
  const bytes = encoder.encode(value);
  if (bytes.byteLength < 32) {
    throw new TypeError("Credential must be a string containing at least 32 UTF-8 bytes");
  }
  return bytes;
}

function validateIdentity(siteId, keyId, encryptionKeyId) {
  if (typeof siteId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(siteId)) throw new TypeError("Invalid site ID");
  if (typeof keyId !== "string" || !/^[A-Za-z0-9._-]{1,64}$/.test(keyId)) throw new TypeError("Invalid credential key ID");
  if (typeof encryptionKeyId !== "string" || !/^[A-Za-z0-9._-]{1,64}$/.test(encryptionKeyId)) throw new TypeError("Invalid encryption key ID");
}

function associatedData(siteId, keyId, encryptionKeyId) {
  return encoder.encode(`universal-admin:site-adapter-credential:v${VERSION}\n${siteId}\n${keyId}\n${encryptionKeyId}`);
}

async function importAesKey(value, crypto, usage) {
  return crypto.subtle.importKey("raw", encryptionKeyBytes(value), { name: "AES-GCM" }, false, [usage]);
}

export async function encryptCredential({
  secret, keyEncryptionKey, siteId, keyId, encryptionKeyId = "kek-v1", cryptoProvider,
}) {
  validateIdentity(siteId, keyId, encryptionKeyId);
  const crypto = await cryptoApi(cryptoProvider);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const key = await importAesKey(keyEncryptionKey, crypto, "encrypt");
  const ciphertext = await crypto.subtle.encrypt({
    name: "AES-GCM", iv, additionalData: associatedData(siteId, keyId, encryptionKeyId), tagLength: 128,
  }, key, credentialBytes(secret));
  return Object.freeze({
    version: VERSION,
    algorithm: ALGORITHM,
    encryptionKeyId,
    iv: bytesToBase64Url(iv),
    ciphertext: bytesToBase64Url(new Uint8Array(ciphertext)),
  });
}

export async function decryptCredential({
  encrypted, keyEncryptionKey, siteId, keyId, cryptoProvider,
}) {
  if (!encrypted || encrypted.version !== VERSION || encrypted.algorithm !== ALGORITHM) {
    throw new TypeError("Unsupported encrypted credential envelope");
  }
  validateIdentity(siteId, keyId, encrypted.encryptionKeyId);
  const iv = base64UrlToBytes(encrypted.iv);
  const ciphertext = base64UrlToBytes(encrypted.ciphertext);
  if (iv.byteLength !== 12 || ciphertext.byteLength < 16) throw new TypeError("Invalid encrypted credential envelope");
  const crypto = await cryptoApi(cryptoProvider);
  const key = await importAesKey(keyEncryptionKey, crypto, "decrypt");
  try {
    const plaintext = await crypto.subtle.decrypt({
      name: "AES-GCM", iv, additionalData: associatedData(siteId, keyId, encrypted.encryptionKeyId), tagLength: 128,
    }, key, ciphertext);
    return decoder.decode(plaintext);
  } catch {
    throw new Error("credential_decryption_failed");
  }
}
