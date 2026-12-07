# Site Adapter Key Provisioning Design

**Reviewed:** 2026-12-06
**Status:** Selected design plus an independently tested AES-256-GCM encryption primitive. Pairing endpoints, installation identity/proof-of-possession, key tables, bootstrap client, control-plane signing and live Supabase tests are not implemented.

This is the canonical key-lifecycle design. [`signed-adapter-protocol.md`](signed-adapter-protocol.md) is aligned to this document; older pairing-code/confirmation-token sketches are superseded.

## Goal

Provision a unique HMAC-SHA-256 key for each site without ever exposing the long-lived key to dashboard browser JavaScript. The browser may display a short-lived, single-use bootstrap token, but only the website's server receives the long-lived signing key.

## Pairing sequence

1. An authenticated site owner/admin requests an adapter pairing from the control plane. Before issuing anything, the control plane verifies current owner/admin membership, workspace and site binding, the site's verified ownership challenge/origin, and the exact requested site. It creates a cryptographically random bootstrap token, stores only its SHA-256 hash, binds it to that site and user, and gives it a short expiry (target: 10 minutes).
2. The dashboard displays the bootstrap token once. It is a temporary bearer credential, not an authentication factor and not the long-lived adapter key. The owner copies it into the website's server-side environment/secret store.
3. The website server generates a persistent installation signing key pair locally (for example, Ed25519); its private key never leaves that server. It submits the public key and bootstrap token to the fixed HTTPS control-plane endpoint. The endpoint validates and atomically consumes the token, records the public key as pending, and returns a fingerprint. A browser-Origin check is only a supplementary browser restriction, never server authentication.
4. The authenticated site owner separately confirms the pending public-key fingerprint in the dashboard after comparing it with the fingerprint printed by the website server's installation command. This out-of-band confirmation binds the intended server identity to the site. The bootstrap token alone, a submitted public key alone, or an Origin header alone must never authorize release of a long-lived HMAC key.
5. After owner confirmation, the control plane issues a fresh challenge. The website server signs it with its installation private key. The control plane verifies proof of possession against the confirmed public key, rechecks that the owner/site authorization and pairing are still valid, and atomically marks the bootstrap exchange as consumed. Only then does it create the per-site HMAC key, encrypt it with `security/credential-encryption.mjs`, and store only ciphertext, IV, encryption-key ID and key metadata. The plaintext HMAC key is returned once to the authenticated website server over TLS; the server stores it in its own secret store.
6. The website server confirms receipt using the installation identity and a signed acknowledgement. The control plane activates the HMAC key and writes audit events transactionally. The dashboard can then report that an adapter key is paired. This is not proof that every future operation is healthy or authorized; every operation still requires site, actor and capability authorization.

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
- Installation identity public keys, pending fingerprint confirmation, one-time activation challenges and proof-of-possession acknowledgements.
- A separate installation-authenticated control-plane poll channel that remains independent of the adapter HMAC signing key.
- Atomic key activation/rotation, revocation and audit events.

RLS must deny `anon` and `authenticated` clients all access to pairing tokens, encrypted key material and replay nonces. Mutations go through the Edge Function after user/site/role checks or through a narrowly scoped service-role RPC.

## Network direction and SSRF boundary

Prefer adapter-initiated HTTPS communication to the fixed control-plane origin (bootstrap, proof-of-possession, then polling/long-poll for commands). Polling authenticates with the separately registered installation identity key, not the adapter HMAC key being rotated or revoked. This allows an adapter to receive revocation and rotation instructions even after its HMAC key is no longer accepted by the control plane. Do not turn a user-supplied site URL into an arbitrary dashboard-side fetch target. This avoids making the control plane an SSRF-capable proxy to customer domains or internal addresses.

The current Node adapter example still needs a bootstrap client, installation identity integration and durable replay-store implementation. The signed-request verifier requires an atomic nonce callback that returns its commit timestamp and checks its own store clock against the supplied tolerance.

## Rotation and revocation

- Create a new pending key while the current key remains active. Use the same owner-confirmed installation identity process for key delivery; do not treat a bootstrap token as sufficient authentication.
- Require proof of possession with the new key before activation.
- For routine rotation, stop issuing new signatures with the previous key at cutover but retain its verification eligibility for the existing protocol's bounded 10-minute drain window. Then reject it. Do not confuse routine rotation with compromise response.
- For emergency revocation, immediately reject the compromised key at the control plane and notify the adapter over the independent installation-authenticated poll channel. The adapter must also enforce a maximum 10-minute local acceptance lease for each HMAC key; a lease cannot be extended without a successful poll over the independent channel. If the channel is unavailable, the adapter fails closed when the lease expires, without relying on a poll authenticated by the revoked HMAC key.
- The adapter acknowledges removal over the installation channel. Control-plane revocation is not evidence of local removal until that acknowledgement is received. Keep the installation identity credential separately revocable and rotate it through its own owner-confirmed process.

## Current scope boundary

The DNS TXT challenge in the existing Supabase control plane proves domain ownership only. It is not the adapter bootstrap token, installation identity or HMAC credential. Keep these separate.

This repository currently contains the tested AES-256-GCM encryption/decryption primitive and the signed-request primitive. It does not yet contain the pairing endpoints, key tables/RPCs, production KEK secret, bootstrap client, control-plane signing integration or live Supabase tests. Do not deploy this design as a live connection until those parts are implemented and verified together.

## Client platform implications

Key provisioning is a server-to-server trust concern, not a desktop/mobile client feature. Web and the planned Windows 10/11 desktop client must never receive per-site adapter secrets or signing keys. Future Linux, macOS, Android and iOS clients follow the same rule. Signing and key lookup remain on the trusted dashboard server; clients call the authenticated dashboard API only.

## Deployment ownership and onboarding boundary

The planned hosted/self-hosted choice must preserve the key ownership model:

- Hosted mode may use the managed control plane to coordinate registered workspaces and sites.
- A self-hosted deployment is operated independently and must generate/configure its own server-side secrets, database and authentication provider. It must never reuse the maintainer's session-signing secret, provider service-role key or customer-site signing keys.
- Website owners provision credentials for their own adapters. A dashboard account login is not itself proof that a user owns every website they enter.
- Each website pairing/key remains bound to one verified site and installation identity. A website switcher or site-type preset cannot broaden that binding.
- Revocation, rotation and audit remain scoped to the relevant installation/site and authorized owner.

The welcome screen, consent gate, deployment chooser and first-time website setup are planned UX only. Consent or successful account login is not a substitute for site ownership verification, key provisioning or authorization.
