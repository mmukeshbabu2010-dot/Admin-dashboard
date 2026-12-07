# Adapter Pairing, HMAC Key Provisioning and Lifecycle

**Status:** design only; not implemented end-to-end. This document summarizes the selected lifecycle. [`key-provisioning-design.md`](key-provisioning-design.md) is the canonical detailed sequence and security rationale. The implemented request-signing format is specified separately in [`signed-request-protocol.md`](signed-request-protocol.md).

The v1 request-signing algorithm is HMAC-SHA-256. Do not silently introduce another algorithm under the same protocol version.

## 1. Trust boundary

The dashboard is a standalone control plane. Each website owner installs an adapter in that site's server-side application. The dashboard browser calls only the dashboard's same-origin API; a trusted dashboard server signs requests to the paired adapter.

- The browser never receives the installation private key, HMAC signing secret, KEK or provider credentials.
- Provider credentials remain in the website owner's server-side secret store.
- Each site has its own adapter key and key ID. Never share a signing secret across sites.
- A valid signature authenticates the dashboard service request; the adapter must still resolve the actor/site and authorize the exact operation.

**HMAC trade-off:** the dashboard server and the paired site adapter both possess the per-site HMAC secret. A compromised adapter could forge requests for its own site, but a site-bound unique key must not authenticate another site. The installation identity key is a separate credential used for provisioning and control-plane polling.

## 2. Keep DNS ownership separate

The existing optional Supabase `site_pairings` flow proves domain ownership using DNS TXT. It does not install an adapter and is not adapter authentication. Keep domain ownership, bootstrap pairing, installation identity and HMAC request authentication as separate states and credentials.

## 3. Selected pairing sequence

1. An authenticated site owner/admin requests pairing. The control plane rechecks current owner/admin authority, workspace/site binding and verified site ownership.
2. The control plane creates a short-lived, single-use bootstrap token, stores only its hash, binds it to the site and initiating user, and shows it once to the owner.
3. The website server generates a persistent installation signing key pair (for example, Ed25519). Its private key never leaves that server. The server submits the public key and bootstrap token to the fixed HTTPS control-plane endpoint.
4. The control plane consumes the bootstrap token and records the public key as pending. It returns a fingerprint. The owner independently confirms that fingerprint in the dashboard after comparing it with the fingerprint printed by the website server's installation command.
5. The control plane issues a fresh challenge. The website server signs it with its installation private key. The control plane verifies proof of possession, rechecks owner/site authority and pairing state, and only then creates a unique per-site HMAC-SHA-256 key.
6. The control plane encrypts the HMAC key using the AES-256-GCM primitive and a server-held KEK, stores only the encrypted envelope and metadata, and returns the plaintext HMAC key once to the authenticated website server over TLS.
7. The website server stores the HMAC key in its own secret manager and sends a signed receipt using its installation identity. The control plane activates the key and writes audit records transactionally.

The bootstrap token alone, a submitted public key alone or an Origin header alone must never authorize release of a long-lived HMAC key. The browser must never receive the HMAC key or installation private key.

## 4. Key states and rotation

Use explicit states:

- `pending`: installation public key or adapter key awaits owner confirmation/proof of possession; not usable for request signing.
- `active`: installation and key receipt are confirmed; key may be used within its site scope and validity window.
- `retired`: no longer used for new signatures; may be accepted only during a defined short rotation drain window.
- `revoked`: rejected immediately.

Routine rotation provisions and confirms a new key before cutover. Stop signing with the old key at cutover, retain verification only for the documented maximum 10-minute drain window, then revoke it. Emergency revocation rejects the compromised key immediately.

The adapter also needs an independent installation-authenticated polling channel to receive rotation/revocation instructions. That channel must not depend on the HMAC key being rotated or revoked. Enforce a maximum 10-minute local HMAC-key acceptance lease; extend it only after a successful authenticated poll. Fail closed when the lease expires without a successful poll. The adapter acknowledges local removal; control-plane revocation alone is not proof that local key material has been removed.

The installation identity credential must itself have a separate owner-confirmed rotation/revocation process.

## 5. Storage and network requirements

- Store only hashes of bootstrap tokens and confirmation material.
- Store encrypted HMAC envelopes, key IDs, site IDs, KEK versions and lifecycle metadata; never store plaintext HMAC secrets in database rows.
- Keep KEKs in server-side secret storage or a KMS/HSM. Never reuse an HMAC key as a KEK.
- Restrict pairing/key/nonce tables and mutations to server-side service-role code or narrowly scoped RPCs. Deny direct `anon` and `authenticated` access.
- Prefer adapter-initiated HTTPS polling to a fixed control-plane origin. Do not fetch arbitrary user-supplied site URLs from the dashboard server; avoid an SSRF-capable proxy.
- Use a durable atomic nonce store for signed requests. The verifier's callback contract and expiry semantics are defined in `signed-request-protocol.md`.

## 6. Write idempotency is a separate protocol extension

The current Node adapter example is read-only. Do not add write routes until the transport includes an idempotency contract:

- A write includes a random idempotency key covered by a new version of the canonical request signature. Do not add an unsigned header to v1.
- Retries of the same logical write reuse the idempotency key but use a fresh timestamp, nonce and signature.
- Store idempotency state scoped by site, actor, operation and key, together with a hash of method, path and exact body bytes.
- Same key/same request returns the original result; same key/different request returns conflict; concurrent in-progress requests must not execute a second side effect.
- Use a durable job/outbox pattern for external side effects. If the result after a timeout is ambiguous and exactly-once behavior cannot be guaranteed, do not blindly retry; require reconciliation.
- Verify bounded raw request bytes before parsing. Keep uploads on a separately designed bounded flow.

## 7. Implementation status and remaining work

Implemented independently:

- HMAC-SHA-256 signer/verifier primitive with site-bound key records, freshness checks and mandatory atomic nonce callback contract.
- AES-256-GCM credential encryption/decryption primitive with site/key/KEK-version-bound additional authenticated data.
- Read-only Node adapter example that requires injected signature verification, site resolution and operation authorization.
- Design documentation for the installation identity, fingerprint confirmation, proof-of-possession, key lifecycle and independent poll channel.

Not implemented:

- Bootstrap/pairing endpoints and installation identity registration/confirmation.
- Database tables/RPCs for adapter keys, encrypted envelopes, activation challenges and durable nonces.
- Supabase Edge Function KEK integration and control-plane outbound signing.
- Adapter bootstrap client and installation-authenticated poll channel.
- Automated activation, rotation, emergency revocation, lease enforcement and acknowledgement.
- Live Supabase/provider integration tests and cross-site end-to-end tests.

Do not treat DNS verification or the existence of these primitives as a live adapter connection. No production pairing or website management is enabled by this design alone.

## Client platform boundary

The adapter protocol is independent of client OS. Web and the planned Windows 10/11 desktop client communicate with the dashboard server; only the trusted dashboard server may sign outbound adapter requests. Future Linux, macOS, Android and iOS clients must not implement or hold adapter signing keys. Never expose privileged signing capability to a client bundle.

## Multi-user and multi-site identity binding

The planned onboarding and website switcher do not change the signed-adapter trust model. A dashboard session authenticates a user to the dashboard; it does not by itself prove site ownership or authorize every operation.

For each signed request, the receiving adapter must bind the verified dashboard service identity, authenticated actor, trusted site/installation identity, timestamp, nonce, and exact operation. The site ID must come from trusted server-side pairing/registry context and must be checked against the adapter's own installation. Never accept a different site ID, actor ID, role or capability from untrusted content.

Website-type presets (blog, portfolio, e-commerce, custom) are presentation metadata. The adapter's explicit capability map and the actor's operation-level authorization remain authoritative.
