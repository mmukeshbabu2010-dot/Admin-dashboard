# Signed Adapter Pairing and Request Authentication

**Status: protocol design; not implemented.** This document defines the v1 security boundary for the standalone dashboard calling a website owner's server-side adapter. It does not claim that the current prototype is production-ready.

## 1. Goals and trust boundaries

- The dashboard remains a standalone application. Each website owner installs and operates its own server-side adapter.
- The dashboard browser never receives a provider credential, dashboard signing private key, or long-lived adapter secret.
- The dashboard server authenticates the dashboard user, checks workspace/site membership and the requested operation, then signs a site-scoped request.
- The website adapter verifies the dashboard signature, binds the request to the intended site and actor, rejects replays, and independently authorizes the operation against the website owner's policy.
- A site may use any supported backend. Provider credentials remain in that site's server-side secret store.

A valid dashboard signature proves that the request came from the paired dashboard control plane and was not modified. **It does not, by itself, grant the actor permission to perform the requested operation.** The adapter must still enforce operation-level authorization.

## 2. Separate DNS ownership verification from adapter pairing

The existing `site_pairings` flow is a DNS TXT ownership challenge. It must not be reused as the signed-adapter credential or treated as proof that an adapter is installed.

Adapter pairing uses a separate, one-time pairing session:

1. An authenticated workspace owner/admin starts pairing for a site that has already passed the configured domain-ownership check.
2. The control plane creates a cryptographically random 256-bit pairing code. Only its hash is persisted. The code is bound to one site, one workspace, the initiating actor and a short expiry (10 minutes maximum). It is single-use and rate-limited.
3. The website owner places the code in the website server's environment/secret store and runs the adapter's pairing command. The code is never placed in a URL, source control, browser storage or logs.
4. The adapter generates a fresh 256-bit challenge and sends the code, site ID, configured site origin, adapter version and challenge to the control-plane pairing endpoint over HTTPS.
5. The control plane verifies the code hash, expiry, one-time state, initiating authority, verified site origin and exact site binding. It atomically consumes the pairing session and creates a per-site Ed25519 signing key pair.
6. The control plane stores the private key only in a server-side KMS/HSM or an envelope-encrypted secret store. It returns the key ID, public key, issuer, site ID and the adapter challenge over the authenticated TLS connection.
7. The adapter checks that the returned site ID and challenge match its request, stores the public key in trusted server-side configuration, and discards the pairing code. The control plane records the key ID and pairing audit event.

The pairing code is a temporary bootstrap capability, not a provider credential or a request-signing key. Show it to the owner only when necessary, never persist it in browser storage, and expire it promptly. If pairing is interrupted, revoke the session and start again.

Suggested control-plane records (names are illustrative):
- `adapter_pairing_sessions`: site/workspace/creator binding, pairing-code hash, expiry, consumed timestamp and status.
- `site_adapter_keys`: site ID, key ID, public-key fingerprint, KMS key reference, status, creation/rotation/revocation timestamps.

Do not store plaintext private keys or pairing codes in database rows. Keep DNS verification records and adapter pairing records distinct.

## 3. Per-site signing keys

- Use Ed25519 for v1 request signatures.
- Generate a distinct key pair for each paired site. Never reuse one site's private key for another site.
- The dashboard signing private key is server-only and protected by KMS/HSM or an equivalent encrypted secret store. It is never returned to the browser or site adapter.
- The matching public key is pinned in the website adapter's server-side configuration. A public key is not confidential, but its integrity is security-critical.
- Key IDs are opaque, non-secret identifiers. The adapter accepts only explicitly configured, active key IDs for the requested site.
- Do not allow the browser to choose a key ID, key, site origin, upstream URL or signing algorithm.

## 4. Signed request format

The dashboard server sends requests directly to the configured website adapter over HTTPS. The browser calls only the dashboard's same-origin API; it does not sign or call a customer's adapter directly.

Required headers:

- `Authorization: Dashboard-Ed25519 keyId="<key-id>", signature="<base64url-signature>"`
- `X-Dashboard-Site: <site-id>`
- `X-Dashboard-Actor: <opaque-dashboard-user-id>`
- `X-Dashboard-Timestamp: <unix-seconds>`
- `X-Dashboard-Nonce: <base64url-encoded-192-bit-random-value>`
- `X-Dashboard-Request-Id: <request-uuid>`

The signature is Ed25519 over the UTF-8 bytes of this exact newline-delimited canonical message, with no trailing newline:

```text
dashboard-adapter-v1
<key-id>
<site-id>
<actor-id>
<timestamp>
<nonce>
<request-id>
<UPPERCASE-METHOD>
<origin-form-path>
<lowercase-hex-sha256-of-raw-body>
```

Canonicalization rules:

- Header values are validated and trimmed before constructing the message. Reject duplicate or malformed security headers.
- The method is uppercase ASCII.
- V1 paths are origin-form paths only. Reject query strings, fragments, backslashes, control characters, dot segments, encoded path separators and ambiguous/non-canonical encodings. Put filters and pagination in a validated JSON request body rather than a query string.
- Hash the exact raw request-body bytes before JSON parsing. An empty request body uses the SHA-256 hash of the empty byte sequence.
- The site ID in the signed headers must match the site ID resolved from the adapter route. Never accept a body-supplied site ID as the authority.
- Reject unsupported signature versions and algorithms. Do not silently downgrade.

The dashboard server creates a fresh nonce and request ID for every attempt. The signature covers the actor, site, method, path and body hash, so those values cannot be changed without invalidating it.

## 5. Adapter verification sequence

The adapter must fail closed and perform these checks before dispatching an operation:

1. Enforce HTTPS at the deployment boundary, request-size limits and a bounded request timeout.
2. Parse the route and strictly validate the required headers and canonical path. Reject query strings for v1.
3. Resolve the site from trusted adapter configuration and verify that it matches the signed site ID.
4. Resolve the public key by the pair `(site ID, key ID)`. Reject unknown, inactive or revoked keys.
5. Recompute the canonical message from the raw body bytes and verify the Ed25519 signature.
6. Check that the timestamp is within the configured clock-skew window (60 seconds in v1).
7. Atomically consume the nonce in a shared replay store, uniquely scoped by site and key ID. Reject an already-used nonce. Retain it for at least 180 seconds.
8. Resolve the dashboard actor to a site-local identity or permission mapping. Do not trust roles, permissions or capability claims supplied only in the request.
9. Derive the operation from the fixed route/operation registry and run the adapter's exact operation-level authorization callback.
10. Validate the input schema and bounds, execute the operation, and write an audit event containing metadata only.

The replay store must provide an atomic insert-if-absent operation across all adapter instances. An in-memory map is insufficient for a multi-instance deployment. If replay storage is unavailable, reject the request rather than bypassing replay protection.

## 6. Expiry, rotation, revocation and retries

- Pairing codes expire after at most 10 minutes and can be consumed once.
- Signed requests use a 60-second timestamp-skew allowance. Nonces remain reserved for at least 180 seconds.
- Rotate by creating a new per-site key ID, securely installing its public key at the adapter, confirming that the adapter recognizes it, then switching the dashboard signer. Permit a short, explicit overlap window (at most 10 minutes) only to complete the transition; revoke the old key afterward.
- Revocation disables signing at the dashboard and removes/blocks the key at the adapter. Emergency revocation must not depend on a long-lived cache. Record who revoked the key and when.
- A fresh nonce prevents replay of the same signed request, but it does not make a retried write idempotent. Mutating operations must also use an idempotency key bound to site, actor and operation, with the original result retained for the documented retry window.
- Do not automatically retry a write after an ambiguous timeout unless the operation's idempotency contract makes that safe.

## 7. Network, browser and audit requirements

- The dashboard server calls only the site origin stored in the verified site record. Never accept an arbitrary upstream URL from browser input.
- Require HTTPS, reject redirects, re-check DNS resolution at connection time, and block loopback, private, link-local and reserved network destinations. Defend against DNS rebinding and unsafe IPv4/IPv6 representations.
- Browser-to-dashboard mutations use an authenticated server session (secure, HttpOnly, SameSite cookies where cookies are used) and CSRF protection. CORS is not an authentication mechanism.
- Keep provider credentials, dashboard private signing keys and long-lived secrets out of browser JavaScript, local/session storage, URLs, client-visible errors and logs.
- Audit pairing, key creation, rotation, revocation and operation outcomes with actor, site, key ID, request ID, operation and timestamp. Never log pairing codes, signatures as reusable credentials, private keys or sensitive request bodies.

## 8. Required regression and integration tests

The request-authentication module must test at least:

- Valid signature and matching site/actor/path/body.
- Tampered method, path, site ID, actor ID, request ID or body.
- Unknown, inactive and revoked key IDs.
- Expired and future timestamps outside the allowed skew.
- Replayed nonce, including concurrent duplicate requests.
- Missing, duplicate and malformed security headers.
- Non-canonical paths, encoded separators, dot segments and query strings.
- Oversized bodies and malformed JSON after signature verification.
- Replay-store outage (must fail closed).
- Unauthorized actor/operation despite a valid signature.
- Pairing-code expiry, wrong-site binding, wrong owner, reuse and concurrent consumption.
- Rotation overlap and old-key revocation.
- Idempotent retry of a write without duplicate side effects.

Unit tests do not replace end-to-end tests. The Phase 1 exit criteria still require two independently owned test sites using different providers, verified pairing, signed requests, replay rejection, key rotation/revocation, capability discovery and tenant isolation. No real provider secret may reach the browser.

## 9. Implementation order

1. Implement and test a small, dependency-free Ed25519 canonical-sign/verify module and an adapter-side verifier interface.
2. Add an atomic replay-store interface and a test implementation; production adapters must supply a durable shared implementation.
3. Add the distinct adapter-pairing session and per-site key metadata to the control plane, with private-key custody outside plaintext database storage.
4. Wire the dashboard server to sign requests only after authenticating the user and checking workspace/site/operation permissions.
5. Add key rotation/revocation and idempotency behavior.
6. Run cross-site integration tests against two isolated test sites before enabling any write operation.

Until these steps and tests are complete, the existing adapter remains a health/capability reference only. Do not label a site as securely connected or enable CMS/commerce writes based only on DNS verification or a successful health response.
