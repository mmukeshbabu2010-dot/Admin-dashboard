# Site adapter key provisioning design

**Status:** Design decision and encryption primitive only. The Supabase Edge Function routes, database migration and bootstrap client are not implemented yet.

## Goal

Provision a unique HMAC-SHA-256 key for each site without ever exposing the long-lived key to dashboard browser JavaScript. The browser may display a short-lived, single-use bootstrap token, but only the website's server receives the long-lived signing key.

## Pairing sequence

1. An authenticated site owner/admin requests an adapter pairing from the control plane. The control plane creates a cryptographically random bootstrap token, stores only its SHA-256 hash, binds it to one site and user, and gives it a short expiry (target: 10 minutes).
2. The dashboard displays the bootstrap token once. It is a temporary bearer credential, not the long-lived adapter key. The owner copies it into the website's server-side environment/secret store.
3. The website server calls a fixed HTTPS control-plane activation endpoint with the site ID and bootstrap token. The endpoint rejects browser-origin requests, validates and atomically consumes the token, and creates a fresh per-site HMAC key.
4. The control plane encrypts the key with `security/credential-encryption.mjs` and stores only the ciphertext, IV, encryption-key ID and key metadata. It returns the plaintext HMAC key directly to the website server over TLS.
5. The website server saves the key in its own secret store and sends a signed proof-of-possession confirmation. The control plane verifies the signature and replay nonce, then atomically activates the key and audits the transition.
6. The dashboard can then report that an adapter key is paired. This is not proof that every future operation is healthy or authorized; each operation still requires site and actor authorization.

The browser must never receive the long-lived HMAC key. Do not place it in `localStorage`, browser config, a static site's JavaScript bundle, screenshots, logs or source control.

## Credential encryption

`security/credential-encryption.mjs` provides AES-256-GCM envelope encryption:

- A 32-byte Key Encryption Key (KEK) is supplied only by the server environment (planned Supabase Edge Function secret: `DASHBOARD_ADAPTER_KEK_V1`, base64url encoded).
- Each encryption uses a fresh random 12-byte IV and a 128-bit GCM authentication tag.
- Additional authenticated data binds ciphertext to the envelope version, site ID, adapter key ID and KEK version. Copying ciphertext to another site/key context fails decryption.
- The database stores ciphertext, IV, encryption-key ID, key ID, site ID, lifecycle timestamps and status. It never stores the plaintext HMAC key.
- KEK rotation uses a new encryption-key ID. Old KEKs remain available only to decrypt existing records until those records have been re-encrypted and the old KEK can be retired.

The initial design uses one project-level KEK protected as a Supabase Edge Function secret. A KEK compromise could expose all stored site keys; a future KMS/HSM or per-environment key hierarchy would reduce that blast radius. Never reuse the HMAC key as the KEK.

## Database/API work still required

The follow-up implementation needs service-role-only tables and transactional RPCs for:

- Short-lived, hashed, single-use adapter bootstrap pairings.
- Per-site adapter key records with `pending`, `active` and `revoked` states and key validity windows.
- Durable control-plane nonce consumption with a unique `(site_id, key_id, nonce)` constraint and a database-clock expiry check.
- Atomic key activation/rotation, revocation and audit events.

RLS must deny `anon` and `authenticated` clients all access to pairing tokens, encrypted key material and replay nonces. Mutations go through the Edge Function after user/site/role checks or through a narrowly scoped service-role RPC.

## Network direction and SSRF boundary

Prefer adapter-initiated HTTPS communication to the fixed control-plane origin (bootstrap, proof-of-possession, then polling/long-poll for commands). Do not turn a user-supplied site URL into an arbitrary dashboard-side fetch target. This avoids making the control plane an SSRF-capable proxy to customer domains or internal addresses.

The current Node adapter example still needs a bootstrap client and durable replay-store implementation. The signed-request verifier requires an atomic nonce callback that returns its commit timestamp and checks its own store clock against the supplied tolerance.

## Rotation and revocation

- Create a new pending key while the current key remains active.
- Deliver the new key to the site server through a fresh one-time bootstrap token.
- Require proof of possession with the new key.
- In one database transaction, activate the new key, revoke the previous key and write audit events.
- Revocation immediately prevents future control-plane verification/signing with that key. The site adapter should remove the revoked key from its secret store during its next authenticated control-plane poll.

## Current scope boundary

This repository currently contains the tested AES-256-GCM encryption/decryption primitive and the signed-request primitive. It does not yet contain the pairing endpoints, key tables/RPCs, production KEK secret, bootstrap client, control-plane signing integration or live Supabase tests. Do not deploy this design as a live connection until those parts are implemented and verified together.
