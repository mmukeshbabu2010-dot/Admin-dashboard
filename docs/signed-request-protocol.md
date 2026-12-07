# Signed Dashboard-to-Site Request Protocol v1

**Implementation:** `security/signed-requests.mjs` contains the tested HMAC-SHA-256 signer/verifier primitive. `examples/node-adapter/handler.mjs` uses an injected verification callback for read-only health/capability routes. The production control-plane signer, key provisioning and durable nonce-store deployment are not wired up.

This is a protocol foundation, not a complete production pairing or key-management system. Pairing and key lifecycle are specified in [`signed-adapter-protocol.md`](signed-adapter-protocol.md) and [`key-provisioning-design.md`](key-provisioning-design.md).

## Trust model

- The dashboard browser is untrusted and never receives an adapter signing secret.
- A trusted dashboard server signs requests.
- The website's server-side adapter verifies the signature, binds it to its configured site, consumes the nonce in durable storage, resolves the signed actor and authorizes the exact operation.
- Provider credentials remain in the website owner's server-side secret store.
- A valid dashboard signature does not bypass provider permissions.

## Required headers

| Header | Meaning |
|---|---|
| `x-dashboard-key-id` | Identifier for the per-site key version |
| `x-dashboard-site-id` | Site scope the request is allowed to reach |
| `x-dashboard-actor-id` | Actor asserted by the trusted dashboard control plane |
| `x-dashboard-timestamp` | Unix timestamp in seconds |
| `x-dashboard-nonce` | Fresh random 128-bit value, base64url encoded |
| `x-dashboard-signature` | Lowercase hexadecimal HMAC-SHA-256 signature |

## Canonical message

The signer and verifier hash the exact raw body bytes with SHA-256, then join these UTF-8 fields with newline characters:

```text
dashboard-request-v1
{keyId}
{siteId}
{actorId}
{timestamp}
{nonce}
{HTTP_METHOD}
{origin-relative-path-and-query}
{lowercase-hex-sha256-of-raw-body}
```

The signature is HMAC-SHA-256 over that canonical message. The method is uppercase. The path must be a canonical origin-relative path; absolute URLs, protocol-relative paths, fragments, backslashes, control characters, path traversal and ambiguous path encodings are rejected. The primitive caps the body at 64 KiB. Sign and verify the same raw bytes before JSON parsing or transformation.

## Verification requirements

1. Look up the key by key ID in a trusted server-side key ring. Each record must include its owning `siteId`, which must equal the signed site ID; enforce `notBefore` / `notAfter` validity windows.
2. Require the signed site ID to match the site selected by the adapter route and server configuration.
3. Reject timestamps outside the default 60-second clock-skew window. Integrations may configure a limit up to 300 seconds.
4. Verify the HMAC using Web Crypto's verification operation.
5. Recheck freshness after asynchronous signature verification. Then atomically consume `(siteId, keyId, nonce)` in a durable replay store.
6. The `consumeNonce` callback receives `verifiedAt`, an exclusive `expiresAt` and `storeClockToleranceSeconds`. It must use the store's own clock and atomically require `expiresAt > storeNow` plus a unique insert. Return `{ accepted: true, consumedAt: storeNowUnixSeconds }` only if both checks pass; otherwise return `{ accepted: false }`. The store clock must be within the supplied tolerance of `verifiedAt`.
7. Fail closed if the replay store is missing, unavailable, late or reports a duplicate. Never substitute an in-memory map in production.
8. After verification, resolve the actor and site and run operation-level authorization. A signed actor assertion is not blanket permission.

## Key management

Use a unique random secret of at least 32 bytes per site and keep it in server-side secret storage only. The key-ring record must bind the secret to that exact site ID. Use distinct key IDs for rotation; accept a previous key only for an explicit short overlap, then revoke it. Audit lifecycle changes without logging secret material.

The primitive uses global Web Crypto and falls back to Node's built-in `node:crypto` Web Crypto implementation on Node 18. The repository also includes an AES-256-GCM credential-encryption primitive. Neither is wired to production key provisioning or the optional Supabase Edge Function's outbound signer. See [`key-provisioning-design.md`](key-provisioning-design.md).

## Current adapter example

`examples/node-adapter/handler.mjs` requires an injected `verifyRequest` callback and exposes only GET health/capability routes. The host application must supply the per-site key lookup, durable nonce store, site resolver and authorization functions. The example signs an empty body for those GET routes. Future write routes must verify bounded raw bytes before parsing and must add a separately versioned idempotency contract; do not add unsigned idempotency headers to v1.

## Production readiness boundary

The v1 signer/verifier code and tests do not provide a live dashboard-to-site connection. Per-site key provisioning, encrypted database storage, installation proof-of-possession, durable nonce-store deployment, control-plane outbound signing, key rotation/revocation and live integration tests remain required.

## Client platform boundary

The HMAC request-signing primitive is for trusted server-to-server dashboard-to-site requests. It must never be used by the browser, Windows desktop client or future Linux/macOS/Android/iOS clients to sign privileged adapter requests. Initial client targets are web and Windows 10/11, but every client calls the dashboard API; the dashboard server performs adapter signing and verification. A desktop shell is not a trusted server.

## Account and website context

A successful dashboard login identifies the actor to the dashboard; it does not grant access to every registered website. The control plane must resolve workspace membership and site membership before creating a signed request. The adapter must independently verify its own site binding and authorize the exact requested operation.

The website switcher is a user-interface convenience only. The server must not trust a client-selected site ID without checking the authenticated actor's membership and the paired installation. Do not place user-supplied tenant/site identity in signed context as if it were trusted; resolve it from the authenticated control plane and configured key/site registry.
