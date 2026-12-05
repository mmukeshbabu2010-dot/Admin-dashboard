import test from "node:test";
import assert from "node:assert/strict";
import { encryptCredential, decryptCredential } from "../security/credential-encryption.mjs";

const keyEncryptionKey = new Uint8Array(32).fill(37);
const secret = "a-long-random-adapter-secret-value-with-at-least-32-bytes";
const identity = { siteId: "site_123", keyId: "site-key-v1", encryptionKeyId: "kek-v1" };

async function envelope(overrides = {}) {
  return encryptCredential({ secret, keyEncryptionKey, ...identity, ...overrides });
}

async function decrypt(encrypted, overrides = {}) {
  return decryptCredential({ encrypted, keyEncryptionKey, ...identity, ...overrides });
}

test("encrypts and decrypts a credential with AES-256-GCM", async () => {
  const encrypted = await envelope();
  assert.equal(encrypted.version, 1);
  assert.equal(encrypted.algorithm, "AES-256-GCM");
  assert.notEqual(encrypted.ciphertext, secret);
  assert.equal(await decrypt(encrypted), secret);
});

test("uses a fresh 96-bit IV for every encryption", async () => {
  const first = await envelope();
  const second = await envelope();
  assert.equal(first.iv.length, 16);
  assert.notEqual(first.iv, second.iv);
  assert.notEqual(first.ciphertext, second.ciphertext);
});

test("binds ciphertext to its site, key ID and encryption-key version", async () => {
  const encrypted = await envelope();
  await assert.rejects(decrypt(encrypted, { siteId: "site_other" }), /credential_decryption_failed/);
  await assert.rejects(decrypt(encrypted, { keyId: "other-key" }), /credential_decryption_failed/);
  const changedVersion = { ...encrypted, encryptionKeyId: "kek-v2" };
  await assert.rejects(decrypt(changedVersion), /credential_decryption_failed/);
});

test("rejects ciphertext and IV tampering", async () => {
  const encrypted = await envelope();
  const ciphertext = (encrypted.ciphertext[0] === "A" ? "B" : "A") + encrypted.ciphertext.slice(1);
  await assert.rejects(decrypt({ ...encrypted, ciphertext }), /credential_decryption_failed/);
  const iv = (encrypted.iv[0] === "A" ? "B" : "A") + encrypted.iv.slice(1);
  await assert.rejects(decrypt({ ...encrypted, iv }), /credential_decryption_failed/);
});

test("rejects invalid key material, undersized credentials and unpaired surrogates", async () => {
  await assert.rejects(encryptCredential({ secret, keyEncryptionKey: new Uint8Array(16), ...identity }), /exactly 32 bytes/);
  await assert.rejects(encryptCredential({ secret: "short", keyEncryptionKey, ...identity }), /at least 32 UTF-8 bytes/);
  await assert.rejects(encryptCredential({ secret: `${"a".repeat(32)}\ud800`, keyEncryptionKey, ...identity }), /unpaired UTF-16 surrogates/);
  await assert.rejects(encryptCredential({ secret: `${"a".repeat(32)}\udc00`, keyEncryptionKey, ...identity }), /unpaired UTF-16 surrogates/);
  const pairedSurrogateSecret = `${"a".repeat(32)}\ud83d\ude00`;
  const pairedSurrogateEnvelope = await envelope({ secret: pairedSurrogateSecret });
  assert.equal(await decrypt(pairedSurrogateEnvelope), pairedSurrogateSecret);
  await assert.rejects(encryptCredential({ secret, keyEncryptionKey, ...identity, siteId: "../site" }), /Invalid site ID/);
});

test("preserves a leading Unicode BOM through encryption and decryption", async () => {
  const bomSecret = `\ufeff${secret}`;
  const encrypted = await envelope({ secret: bomSecret });
  assert.equal(await decrypt(encrypted), bomSecret);
});

test("uses Node's built-in Web Crypto when the global crypto property is unavailable", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  try {
    Object.defineProperty(globalThis, "crypto", { configurable: true, writable: true, value: undefined });
    const encrypted = await envelope();
    assert.equal(await decrypt(encrypted), secret);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "crypto", descriptor);
    else delete globalThis.crypto;
  }
});
