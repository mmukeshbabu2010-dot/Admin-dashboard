# Adapter Pairing, HMAC Key Provisioning and Lifecycle

**Status: design only; not implemented.** This document complements `security/signed-requests.mjs` and `docs/signed-request-protocol.md`. The v1 signing algorithm is HMAC-SHA-256, matching the implemented verifier. Do not introduce a second algorithm under the same protocol version.

## 1. Scope and security boundary

The dashboard is a standalone control plane. Each website owner installs an adapter in their own server-side application. The dashboard browser calls only the dashboard's same-origin API; the dashboard server calls the configured site adapter.

- A distinct random HMAC secret and key ID are provisioned for each site.
- The dashboard control plane and that site's adapter hold the shared secret in server-side secret storage.
- The browser never receives the HMAC secret, confirmation token, provider credentials or a long-lived adapter credential.
- The adapter verifies the signed request, resolves the actor and site, and independently authorizes the exact operation.
- Provider credentials remain in the website owner's existing server-side secret store.

**HMAC trade-off:** both the dashboard server and the paired site adapter possess the per-site secret. A compromised adapter could therefore forge dashboard signatures for its own site. Unique per-site keys prevent that secret from authenticating requests to other sites. Never share one key across sites. If a future threat model requires asymmetric signing, introduce it as a separately versioned protocol rather than silently mixing algorithms into v1.

The current PR #4 implementation remains a reference signing/verifying primitive and a read-only Node adapter example. This document does not claim that production pairing, secret provisioning, or live connections exist.

## 2. Keep DNS verification separate

The existing `site_pairings` flow proves domain ownership using DNS TXT. It is not adapter authentication and must not be reused as the long-lived request-signing secret.

Use separate control-plane records (names are illustrative):

- `adapter_pairing_sessions`: site/workspace/creator binding, pairing-code hash, expiry, consumed time, confirmation-token hash and lifecycle status.
- `site_adapter_keys`: site ID, key ID, encrypted-secret reference, status, creation time, prepared expiry, activation/rotation/revocation timestamps.

Persist hashes and metadata only. Do not store plaintext pairing codes, confirmation tokens or HMAC secrets in database rows, logs or source control. The secret itself must be held in a server-side KMS/Vault or an equivalent envelope-encrypted secret store.

## 3. Pairing and installation confirmation

### Start and redeem

1. An authenticated workspace owner/admin starts pairing for a site that has already passed the configured domain-ownership check.
2. The control plane creates a cryptographically random 256-bit pairing code. It stores only the hash. Bind the session to one workspace, one site and the initiating actor. Expire it within 10 minutes and rate-limit creation and redemption.
3. Show the code to the owner once so they can place it in the website server's environment/secret store. It is a temporary bootstrap capability, not the HMAC key. Never put it in a URL, source control, browser storage or logs.
4. The website adapter generates a fresh 256-bit challenge and sends the pairing code, pairing ID, site ID, configured site origin, adapter version and challenge to the control-plane pairing endpoint over HTTPS. This is a server-to-server call; the browser does not relay the HMAC secret.
5. The control plane checks the code hash, expiry, unconsumed state, current owner/admin authority, exact site/workspace binding and verified site origin. It atomically consumes the pairing code and creates a new per-site key ID plus a random HMAC secret of at least 32 bytes.
6. Before returning anything, the control plane stores the HMAC secret in protected server-side secret storage and creates the key in **prepared** state. It returns the key ID, HMAC secret, site ID, echoed adapter challenge and a separate random 256-bit confirmation token to the adapter over the authenticated TLS connection.
7. The adapter checks the returned site ID and challenge, durably stores the secret and key ID in its own server-side secret store, and only then sends the confirmation token, key ID and challenge to the control plane's confirmation endpoint.
8. The control plane verifies the confirmation-token hash, session, key ID, site binding and challenge, then atomically marks the key **active** and records the audit event. The dashboard signer may use only active keys. The adapter accepts only active keys configured for that exact site.

The confirmation token is generated separately from the pairing code, stored only as a hash by the control plane, and expires within 10 minutes. It is sent only to the adapter server, never to the browser. Confirmation must be idempotent: retrying the same confirmation for the same pairing, key ID and challenge after a lost response returns the already-confirmed result; it must not activate a different key.

### Interrupted pairing and recovery

The key must never become usable merely because it was created.

- **Pairing response lost before the adapter receives the key:** the control plane leaves the key prepared and unusable. It expires and is revoked after 10 minutes. Start a new pairing; do not reuse the consumed code.
- **Adapter cannot persist the returned secret:** it must not confirm. Retry installation while the confirmation token is valid; otherwise remove the prepared secret and start a new pairing.
- **Adapter persisted the key but confirmation response was lost:** retry the same confirmation token and challenge. The control plane returns the same confirmed state.
- **A new pairing starts while an older key is still prepared:** atomically mark the older unconfirmed key/session abandoned or revoked. Do not disturb an already-active key.
- **Prepared-key cleanup:** a scheduled control-plane cleanup job revokes any prepared key whose confirmation deadline has passed. A prepared key is never eligible for signing or verification.

These states prevent the dashboard from signing with a key the adapter has not confirmed installing.

## 4. Key states, storage and rotation

Use explicit key states:

- `prepared`: generated and returned to the adapter, but not yet confirmed; never accepted for requests and never used by the dashboard signer.
- `active`: installation confirmed; may be used for signing and verification.
- `retired`: no longer used for new signing; may be accepted only during a defined rotation overlap.
- `revoked`: rejected immediately by both sides.

Every key record and key-ring lookup must be bound to one site ID. Load a site's key ring from trusted server-side configuration using the resolved site context. Never pass one unscoped global key ring to a multi-site adapter. The PR #4 verifier checks the key record's `siteId`; keep that check.

Routine rotation:

1. Create a new prepared key with a new key ID and secret.
2. Install it in the adapter's server-side key store and complete the same confirmation flow.
3. Only after confirmation, switch the dashboard signer to the new key.
4. Keep the previous active key accepted for at most 10 minutes to drain in-flight requests, but do not create new signatures with it.
5. Revoke the old key after the overlap. Record the actor and timestamps.

For suspected compromise, revoke immediately on both sides; do not use an overlap window. Revocation must not rely on a long-lived cache. If key status is cached, the maximum cache lifetime and emergency invalidation mechanism must be explicitly documented and tested.

## 5. Write idempotency is a separate protocol extension

PR #4 exposes only read-only health and capability routes. Do not enable writes until the request protocol and adapter implement the following write extension.

- A write request must include `X-Dashboard-Idempotency-Key`, generated with at least 128 bits of randomness.
- The idempotency key must be covered by the request signature. Add it to a new canonical-message version (for example, `dashboard-request-v2`); do not add an unsigned header to the existing v1 canonical message.
- A retry of the same logical write reuses the idempotency key but gets a fresh timestamp, nonce and request ID, and therefore a fresh signature.
- Store idempotency state under the tuple (site ID, actor ID, operation, idempotency key), together with a hash of method, path and exact body bytes.
- Same key and same request hash returns the original completed result. Same key with a different request hash returns a conflict (409). A concurrent in-progress request returns a documented conflict/retry response without executing a second side effect.
- Default result-retention/retry window: 24 hours after completion. An operation may define a longer period; it must not silently shorten the published retry window.
- Persist the idempotency decision and side effect transactionally where possible. For external side effects, use a durable job/outbox pattern and operation-specific idempotency. If exactly-once behavior cannot be guaranteed, do not automatically retry after an ambiguous timeout; report the outcome as unknown and require reconciliation.

The current v1 HMAC canonical message binds the exact raw body hash but does not include an idempotency header. That is acceptable only while the adapter remains read-only. Before adding JSON write routes, require `Content-Type: application/json`, reject other media types, verify the signature over raw bytes before parsing, and implement the v2 idempotency binding. Binary uploads should use a separate bounded upload flow rather than bypassing request verification.

## 6. Required tests before live pairing

Pairing and key-management tests must cover:

- Pairing-code expiry, wrong site/workspace, wrong owner, reuse and concurrent redemption.
- Confirmation-token expiry, wrong key/challenge, duplicate confirmation and retry after a lost response.
- A prepared key is never accepted by the adapter or selected by the dashboard signer.
- Prepared-key cleanup after timeout and replacement pairing while an older key is pending.
- Secret delivery only to the server-side adapter; no secret in browser responses, logs or URLs.
- Per-site key-ring isolation: a key from site A cannot authenticate a request for site B.
- Rotation overlap, signer switch only after confirmation, old-key retirement and emergency revocation.
- Durable shared nonce-store concurrency, restart behavior and fail-closed behavior.
- For v2 writes: missing idempotency key, signed-key tampering, same-key/same-body retry, same-key/different-body conflict, concurrent duplicate requests and 24-hour result retention.
- Two isolated test sites using different providers, with cross-site authorization and replay tests.

Unit tests are not sufficient for production. The Phase 1 exit criteria still require two independently owned test sites, verified pairing, signed requests, replay rejection, key rotation/revocation, capability discovery and tenant isolation. No provider secret may reach the browser.

## 7. Implementation order

1. Add the distinct adapter-pairing session and per-site key metadata to the optional control plane.
2. Implement start/redeem/confirm endpoints with atomic one-time transitions and rate limits.
3. Add server-side encrypted HMAC-secret custody and a server-to-server adapter pairing client.
4. Add a durable shared replay-store implementation and test its atomic expiry/clock contract.
5. Implement key rotation, retirement, emergency revocation and prepared-key cleanup.
6. Add the v2 signed idempotency extension before any write route.
7. Run cross-site integration tests against two isolated test sites before enabling live traffic.

Until these steps pass, keep the adapter limited to the read-only health/capability reference. DNS verification or a successful health response alone does not mean that a site is securely paired. Do not connect real sites or enable CMS/commerce writes from this document or PR #4 alone.
