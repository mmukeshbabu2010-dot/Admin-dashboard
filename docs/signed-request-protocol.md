# Signed dashboard-to-site request protocol v1

This document specifies the server-to-server request authentication primitive in `security/signed-requests.mjs`. It is a protocol foundation, not a complete production pairing or key-management system.

## Trust model

- The dashboard browser is untrusted and never receives an adapter signing secret.
- The trusted dashboard control-plane server signs requests.
- The website's server-side adapter verifies the signature, binds it to its configured site, consumes the nonce in durable storage, resolves the signed actor, and authorizes the exact operation.
- Provider credentials remain in the website owner's server-side secret store. A valid dashboard signature does not bypass provider permissions.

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

The signature is HMAC-SHA-256 over that canonical message. The method is uppercase. The path must be a canonical origin-relative path; absolute URLs, protocol-relative paths, fragments, backslashes, control characters, path traversal and ambiguous path encodings are rejected. The body is capped at 64 KiB by this primitive. The body must be signed and verified as the same raw bytes, before JSON parsing or transformation.

## Verification requirements

1. Look up the key by `key-id` in the server-side key ring. Each key record must include its owning `siteId`, which must equal the signed site ID; then enforce its `notBefore` / `notAfter` validity window.
2. Require the signed `site-id` to match the site selected by the adapter route and server configuration.
3. Reject timestamps outside the default 60-second clock-skew window. Integrations may lower or raise the limit up to 300 seconds.
4. Verify the HMAC using Web Crypto's verification operation.
5. After HMAC verification, recheck freshness using the verifier clock. Then atomically consume `(siteId, keyId, nonce)` in a durable replay store. The callback receives `verifiedAt`, an exclusive `expiresAt`, and `storeClockToleranceSeconds`. It must use the store's own clock and atomically require `expiresAt > storeNow` plus a unique insert. Return `{ accepted: true, consumedAt: storeNowUnixSeconds }` only if both checks pass; otherwise return `{ accepted: false }`. The store clock must be within the supplied tolerance of `verifiedAt`. The verifier rejects a late or clock-skewed acknowledgement.
6. Fail closed if the replay store is missing, unavailable, or reports a duplicate. Never substitute an in-memory map in production.
7. After verification, resolve the actor and site and run operation-level authorization. Never treat a signed actor assertion as permission to perform every operation.

## Key management

Use a unique random secret of at least 32 bytes per site. Keep it in server-side secret storage only. The key-ring record must bind the secret to that exact site ID; do not reuse an unscoped key ring across sites. Use distinct key IDs for rotation; allow the previous key only for a short, explicit overlap window, then revoke it. Audit key creation, activation, rotation and revocation without logging secret material.

The default crypto provider uses global Web Crypto and falls back to Node's built-in `node:crypto` Web Crypto implementation on Node 18. The repository now includes a separate AES-256-GCM credential-encryption primitive; see `key-provisioning-design.md`. It does not yet provide per-site key provisioning, a bootstrap-token exchange, encrypted credential database storage, a durable nonce-store implementation, or outbound signing in the optional Supabase Edge Function. Those are required before live adapter traffic can be enabled. Do not copy a development secret into browser configuration or source control.

## Current adapter example

`examples/node-adapter/handler.mjs` requires an injected `verifyRequest` callback and currently exposes only GET health/capability routes. For those routes it signs an empty body. Future write routes must read bounded raw bytes, verify them before parsing, and pass the exact bytes to `verifyDashboardRequest`.
