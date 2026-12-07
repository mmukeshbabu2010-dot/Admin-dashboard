# Security Model — Standalone Dashboard and Per-Site Adapters

**Status:** security building blocks exist, but the end-to-end control plane and live adapter transport are not implemented. This document describes both the current code and the production boundary still required.

## 1. Trust boundaries

- **Dashboard browser:** untrusted. It renders data and calls the dashboard API. It must not hold provider-admin credentials, adapter HMAC keys, KEKs or service-role keys.
- **Dashboard control plane:** authenticates dashboard users, resolves workspace/site membership, stores pairing state and signs requests server-side. The static UI can call the optional Supabase reference's cookie login/session/logout endpoints when configured; the workspace/site registry and pairing routes are not yet wired to the UI.
- **Website adapter:** trusted server component installed by the website owner. It verifies the dashboard request, binds it to its configured site, resolves the actor, checks the exact operation permission and calls the site's provider.
- **Website provider:** the owner's existing Supabase, Firebase, Cloudflare or custom service. Provider credentials remain in that owner's server-side secret store.
- **Audit/replay storage:** trusted server-side durable services. Replay nonce consumption must be atomic and shared across adapter instances.

## 2. Implemented safeguards

### Provider connector layer

- Finite, explicit operation registry and namespaced operation identifiers.
- Actor and resolved-site context required before execution.
- Operation-level authorization hook before the provider handler runs.
- Bounded JSON input and rejection of unregistered operations and prototype-related keys.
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

These are static/code-level reference controls. The migration and Edge Function have not been deployed and tested against a live Supabase project. The cookie-session lifecycle has local unit/contract tests and a Deno type-check only; it has not been verified against real Supabase Auth or browser cookie policies. The current capability/health endpoints explicitly return `connected: false` / `not_connected` until an adapter is configured.

## 3. Browser prototype limitations

- `js/api.js` demo mode uses sample data in browser `localStorage`.
- The local website registry in `js/site-registry.js` stores display metadata in `localStorage`; it is not authenticated, private per user, synced or a real connection.
- Live browser authentication uses server-managed cookies only. The optional Supabase Edge Function now implements password login, access/refresh cookie issuance, session restoration/refresh, local-session logout/revocation, exact-origin credentialed CORS and HMAC-bound CSRF tokens. The dashboard keeps only the CSRF token in memory; access/refresh tokens are HttpOnly cookies and never enter browser storage or the DOM. Custom backends must implement the same contract independently.
- `js/app.js` uses the legacy `AdminApi` path. `sdk/client.js` is loaded but is not yet the active application transport.
- The static UI can call the optional Supabase authentication endpoints when configured, but does not yet call its workspace/site registry or pairing routes and does not provision adapter credentials.

Do not connect production provider credentials or real customer sites to the static preview.

## 4. Not yet implemented / not proven

- Live PostgreSQL integration, real remote TLS certificate verification, backup/restore and production deployment exercises for the new self-hosted authentication/session and registry runtime.

- Live deployment and verification of the Supabase cookie-session lifecycle, plus a persistent per-user site registry.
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
8. The Supabase reference enforces CSRF on POST routes, secure host-only cookies, CSP guidance and exact-origin CORS. Configure platform rate limits and test the deployment; do not assume the static reference is deployed.
9. Audit sensitive operations without recording secrets or unnecessary personal data. Keep promised state changes and audit events atomic.
10. Require confirmation and elevated permission for destructive or high-impact actions.
11. Use idempotency keys for writes, bounded timeouts, safe retries and explicit partial-failure reporting.
12. Test tenant isolation, credential rotation/revocation, replay behavior, failure recovery and deployment configuration against real test services.

## 6. Demo warning

A passing unit test or a visible provider choice does not make the platform production-safe. Until the missing control-plane and adapter lifecycle pieces are integrated and independently tested, the repository is a prototype/reference foundation, not a live website-management service.

See [`key-provisioning-design.md`](key-provisioning-design.md), [`signed-request-protocol.md`](signed-request-protocol.md) and [`signed-adapter-protocol.md`](signed-adapter-protocol.md).

## Client platform security boundary

The current client targets are the web application and planned Windows 10/11 desktop application. Linux, macOS, Android and iOS are future targets. Treat every client as untrusted: authentication, authorization, tenant isolation, audit and provider-secret access remain server-enforced. Never package service credentials, database URLs, adapter signing keys or bootstrap tokens in web assets, desktop binaries, mobile packages or client logs. A native wrapper does not create a trusted security boundary. Use platform secure storage only for user-scoped session material where appropriate; privileged provider credentials stay exclusively on the server.

## Tenant isolation and write validation

- Supabase, Firebase and D1 reference drivers require a configured siteField for every resource. Reads and mutations are scoped using the trusted site.id; creates inject that ID and reject client-supplied tenant fields. Firebase updates/deletes verify ownership inside a Firestore transaction.
- Custom REST write routes must declare an explicit bodyFields allowlist. Unknown fields (including role/admin flags) are rejected before the upstream request.
- These filters are defense in depth; the host application's authorization callback and provider/database policies remain mandatory.

## Prompt-injection boundary

The current product has no LLM agent or retrieval pipeline. See prompt-injection-security.md for mandatory trust boundaries and regression tests before any model-driven tools or retrieval feature is added. Website content, uploaded files, repository text, API responses and model outputs are untrusted data, never authority.

## Browser and deployment protections

- Live API requests require HTTPS on the default port and an exact hostname allowlist; configured endpoints are fixed paths, authenticated fetches reject redirects, and cookies are sent only in cookie-auth mode. Keep the meta CSP connect-src origin synchronized with the configured allowlist.
- index.html supplies a baseline meta CSP and referrer policy. A meta CSP cannot enforce frame-ancestors; deployments should add HTTP response headers for frame-ancestors, X-Content-Type-Options, Permissions-Policy and any stricter CSP where the host supports them. GitHub Pages does not provide arbitrary custom response headers.


## Repository security monitoring (2026-12-07)

- GitHub Dependabot vulnerability alerts are enabled for this repository.
- GitHub CodeQL default setup is configured for JavaScript/TypeScript with the default query suite and remote threat model. The initial analysis of the current main commit completed with zero findings across 87 rules.
- Dependabot version updates are configured weekly for GitHub Actions and npm manifests in .github/dependabot.yml. The pinned Deno/Supabase URL import is not an npm manifest dependency and still requires separate version review.


## Cookie-session contract (optional Supabase reference)

- `POST /auth/login` accepts bounded email/password JSON over HTTPS, checks an exact allowlisted Origin and delegates password validation/rate limiting to Supabase Auth.
- `GET /auth/session` validates the access cookie with `getUser`; if expired, it rotates the refresh token server-side and resets both cookies. The CSRF token is HMAC-SHA-256 bound to the current access token using `DASHBOARD_SESSION_SECRET`.
- `POST /auth/logout` requires both an allowlisted Origin and valid `X-CSRF-Token`, revokes the current Supabase session with `local` scope, and clears the cookies.
- Access and refresh cookies use `__Host-` names, `Secure`, `HttpOnly`, `Path=/`, no `Domain`, and configurable `SameSite` (default `Lax`). Cross-site mode uses `SameSite=None; Partitioned` (CHIPS) and must be tested in target browsers.
- Supabase gateway `verify_jwt` is disabled only because the login route has no existing user JWT. Every non-login route authenticates the cookie in the handler. The gateway endpoint is therefore publicly reachable; never bypass the handler's authentication or CSRF checks. CORS uses exact allowlisted origins and only the required `content-type` and `x-csrf-token` request headers; CORS is not treated as authorization.
- Unpartitioned cross-site cookies are blocked by many browsers. Cross-site mode uses partitioned cookies (CHIPS), but support is not uniform; prefer a same-site dashboard/API deployment and test Chrome, Firefox and Safari privacy settings. Logout revokes the refresh session; an already-issued access JWT may remain valid until its configured expiry.
- `DASHBOARD_SESSION_SECRET` must be at least 32 random bytes and must remain in Supabase server-side secrets. Rotating it invalidates outstanding CSRF tokens; clients obtain a new token through `/auth/session`.

The optional Supabase Edge Function and the cookie helpers have unit/contract tests only. No live Auth, browser cookie, CORS, session rotation, or logout-revocation test has been run.


## Account, workspace and website isolation for the planned multi-site product

The planned sign-in and website-switching experience adds a clear authorization hierarchy:

authenticated user → workspace membership → site membership → capability → operation

Every API request must resolve this hierarchy on the server. Never rely on hidden navigation, client-side user/site filters, browser storage, route IDs or a selected website in the UI as authorization. Enforce RLS or equivalent database policies and test both cross-user and cross-site access denial.

### Hosted and self-hosted trust boundaries

- Hosted mode uses the product's managed identity/control plane, with private per-user/workspace/site records.
- Self-hosted mode is an independent operator-controlled deployment with its own database, auth provider, session secrets and provider credentials. It must not call the maintainer's private Supabase project or use their credits by default.
- Website content remains in the website owner's backend. Store only the minimum control-plane metadata needed to manage identities, memberships, site connections and consented configuration.
- Google/email login is an authentication option, not proof of ownership of a website. Ownership verification and adapter pairing remain separate checks.
- Terms/Privacy acknowledgement records must be designed deliberately and must not be treated as authorization or legal approval by themselves.

### UI isolation requirements

A portfolio/blog/e-commerce/custom preset changes presentation only. The server-provided capabilities and the current actor's permissions determine which modules and operations are available. On site switch, isolate or invalidate cached records, pending requests and mutation state so one site's data cannot flash or be submitted in another site's context.

The proposed first-time setup popup must be shown once per authenticated account/deployment and persisted safely; it is not a security control. The website switcher must provide an accessible Add Website action beyond long-press.
