# Security Model — Standalone Dashboard and Per-Site Adapters

**Status:** security building blocks exist, but the end-to-end control plane and live adapter transport are not implemented. This document describes both the current code and the production boundary still required.

## 1. Trust boundaries

- **Dashboard browser:** untrusted. It renders data and calls the dashboard API. It must not hold provider-admin credentials, adapter HMAC keys, KEKs or service-role keys.
- **Dashboard control plane:** authenticates dashboard users, resolves workspace/site membership, stores pairing state and signs requests server-side. The optional Supabase reference is not connected to the static UI.
- **Website adapter:** trusted server component installed by the website owner. It verifies the dashboard request, binds it to its configured site, resolves the actor, checks the exact operation permission and calls the site's provider.
- **Website provider:** the owner's existing Supabase, Firebase, Cloudflare or custom service. Provider credentials remain in that owner's server-side secret store.
- **Audit/replay storage:** trusted server-side durable services. Replay nonce consumption must be atomic and shared across adapter instances.

## 2. Implemented safeguards

### Provider connector layer

- Finite, explicit operation registry and namespaced operation identifiers.
- Actor and resolved-site context required before execution.
- Operation-level authorization hook before the provider handler runs.
- Bounded JSON input measured in UTF-8 bytes and rejection of unregistered operations and prototype-related keys.
- Explicit provider resource/field/writable-field maps.
- Audit metadata records actor, site, provider, operation, outcome and duration; payloads/secrets are not included by the core connector.
- Audit failure after a committed provider operation is surfaced as `AUDIT_FAILED_AFTER_OPERATION` with the result and `operationCommitted`; callers must not blindly retry.
- D1 uses configured/validated SQL identifiers and bound values.
- Custom REST uses a fixed configured HTTPS origin, allowlisted hosts/routes, server-held token and redirect rejection. It is not an arbitrary URL proxy.

### Signed request primitive

`security/signed-requests.mjs` implements HMAC-SHA-256 signing and verification. The canonical message binds key ID, site ID, actor ID, timestamp, nonce, HTTP method, exact origin-relative path/query and SHA-256 digest of the raw body. The verifier checks key/site binding and validity window, request freshness and signature, then requires a durable atomic nonce-consumption callback. It fails closed if the replay store is missing, unavailable, late or reports a duplicate.

The read-only Node adapter example requires an injected `verifyRequest` callback and checks the verified site/actor before resolving the site and authorizing `capabilities.read` or `health.read`.

### Self-hosted dashboard API runtime

The Node backend now provides server-only provider loading, a PostgreSQL-backed identity/session provider and workspace/site control plane. The built-in first-owner bootstrap is one-time and token-protected; passwords use scrypt; sessions are persisted, signed and issued in HttpOnly/SameSite cookies (Secure in production), with expiry, renewal and revocation handling. Mutating requests require an exact configured Origin, credentialed CORS headers are emitted only from configured allowlist entries, JSON bodies are bounded, authentication attempts are rate-limited in-process, and unexpected errors are returned generically.

The permission evaluator enforces active workspace/site memberships, selected-site scope, a finite supported action catalog (including when wildcard grants are used), owner-only resources and fail-closed handling for malformed stored policies. Empty site policies inherit workspace custom grants; explicit site policies can narrow those grants. Site listings use the same site-level authorization checks as site-scoped operations.

These controls have automated unit/route regression coverage and Node 20/22 CI. They have not yet been exercised against a live PostgreSQL server or real remote TLS endpoint, and the static dashboard UI is not connected to this runtime.

### Credential encryption primitive

`security/credential-encryption.mjs` implements AES-256-GCM envelope encryption with a fresh 96-bit IV, authentication tag and additional authenticated data bound to site ID, adapter key ID and KEK version. The KEK must be provided by server-side secret storage. The primitive is independently tested but is not connected to a key database or live pairing flow.

### Optional Supabase control plane

The migration and Edge Function reference include Auth identity, workspace/site memberships, RLS, DNS TXT ownership challenges, transactional pairing creation/verification, per-user pairing limits, site-scoped audit visibility and privileged owner-offboarding preparation. The Edge Function restricts browser origins to configured dashboard origins and checks the authenticated user and site membership.

These are static/code-level reference controls. The migration and Edge Function have not been deployed and tested against a live Supabase project. The current capability/health endpoints explicitly return `connected: false` / `not_connected` until an adapter is configured.

## 3. Untrusted content and prompt-injection boundary

- The current repository does not implement an LLM, retrieval-augmented generation pipeline, or autonomous agent that can invoke dashboard tools. A live prompt-injection execution path was therefore not identified in this code snapshot.
- Website content, API responses, connector payloads, logs and other externally authored text must nevertheless be treated as untrusted data. Instruction-like strings inside those values must never grant roles, select privileged operations, alter tenant scope or bypass server-side authorization.
- Connector authorization is deterministic and occurs on the server before payload validation or provider dispatch. Provider handlers are selected from a finite configured operation registry; untrusted text is not interpreted as executable instructions by this layer.
- If an AI assistant or agent is added later, retrieved/site content must be isolated as quoted data with provenance. Tool permissions, target IDs, schemas, tenant checks and consequential-action approvals must be enforced independently by application code, never by model instructions alone.
- Regression tests include hostile instruction-like connector content and assert that denied operations remain denied. This is not evidence that a future LLM integration is injection-resistant; that integration will require a separate end-to-end review.

## 3. Browser prototype limitations

- `js/api.js` demo mode uses sample data in browser `localStorage`.
- The local website registry in `js/site-registry.js` stores display metadata in `localStorage`; it is not authenticated, private per user, synced or a real connection.
- In non-demo mode, a user-entered API token is stored in tab-scoped `sessionStorage`. It is still accessible to page JavaScript and is not a secure server-side session.
- `js/app.js` uses the legacy `AdminApi` path. `sdk/client.js` is loaded but is not yet the active application transport.
- The static UI does not call the optional Supabase control plane or provision adapter credentials.

Do not connect production provider credentials or real customer sites to the static preview.

## 4. Not yet implemented / not proven

- Live PostgreSQL integration, real remote TLS certificate verification, backup/restore and production deployment exercises for the new self-hosted authentication/session and registry runtime.
- One-time adapter bootstrap pairing, installation identity, owner-confirmed fingerprint and proof-of-possession.
- Service-role-only storage for pairing sessions and encrypted per-site adapter key envelopes.
- Control-plane outbound signer and live adapter transport.
- Durable shared nonce-store implementation deployed and integrated with the verifier.
- Independent installation-authenticated polling channel for rotation/revocation.
- Automated key activation, rotation, emergency revocation and adapter acknowledgement.
- Live capability discovery, live provider operations and write idempotency.
- Live migration/RLS/Edge Function tests, cross-tenant integration tests, browser/device tests and penetration tests.

## 5. Required production controls

1. Authenticate dashboard users and adapter requests server-side. Never trust a role or user ID supplied only in JSON.
2. Resolve site IDs to trusted server-side configuration; enforce workspace/site membership and exact operation permission on every request.
3. Treat capability visibility as UI guidance only, never as authorization.
4. Keep provider keys, adapter HMAC keys and KEKs in server-side secret storage; never in browser storage, URLs, bundles or logs.
5. Use HTTPS, exact origin allowlists and fixed provider routes. Never expose an arbitrary URL proxy or user-controlled upstream host.
6. Sign requests with timestamp, nonce and site scope; use durable atomic replay protection and fail closed on store failure.
7. Validate schemas, field allowlists, identifiers, content types and payload sizes. Use prepared statements for SQL values.
8. Add CSRF protection for cookie-authenticated writes, secure cookies, CSP, CORS allowlists and rate limits.
9. Audit sensitive operations without recording secrets or unnecessary personal data. Keep promised state changes and audit events atomic.
10. Require confirmation and elevated permission for destructive or high-impact actions.
11. Use idempotency keys for writes, bounded timeouts, safe retries and explicit partial-failure reporting.
12. Test tenant isolation, credential rotation/revocation, replay behavior, failure recovery and deployment configuration against real test services.

## 6. Demo warning

A passing unit test or a visible provider choice does not make the platform production-safe. Until the missing control-plane and adapter lifecycle pieces are integrated and independently tested, the repository is a prototype/reference foundation, not a live website-management service.

See [`key-provisioning-design.md`](key-provisioning-design.md), [`signed-request-protocol.md`](signed-request-protocol.md) and [`signed-adapter-protocol.md`](signed-adapter-protocol.md).

## Client platform security boundary

The current client targets are the web application and planned Windows 10/11 desktop application. Linux, macOS, Android and iOS are future targets. Treat every client as untrusted: authentication, authorization, tenant isolation, audit and provider-secret access remain server-enforced. Never package service credentials, database URLs, adapter signing keys or bootstrap tokens in web assets, desktop binaries, mobile packages or client logs. A native wrapper does not create a trusted security boundary. Use platform secure storage only for user-scoped session material where appropriate; privileged provider credentials stay exclusively on the server.
