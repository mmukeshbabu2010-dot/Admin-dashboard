# Security Model — Provider-Neutral, Per-Site Backends

The dashboard is a control plane for independently owned websites. Each website may use a different backend provider. Provider choice does not weaken the authorization boundary: every operation must be authenticated, scoped to one site, authorized server-side and audited.

## Trust boundaries

- Dashboard browser: untrusted. It may display capabilities and send requests, but it must never hold provider-admin credentials.
- Website adapter: trusted server component owned/deployed by the website owner. It authenticates the dashboard request, resolves the actor and site, applies permissions, and invokes the configured provider driver.
- Provider backend: the owner's existing Supabase, Firebase, Cloudflare or custom service. Its credentials remain in that owner's server secret store.
- Optional dashboard control plane: stores workspace/site metadata and identity if the operator chooses one. The Supabase implementation in this repo is optional, not mandatory.

## Implemented connector safeguards

- A common provider-neutral operation contract with a finite operation registry.
- Actor and resolved-site context required for execution.
- Operation-level authorization hook before handlers run.
- Bounded JSON input and rejection of unregistered operations.
- Audit metadata includes actor, site, provider, operation, outcome and duration; input payloads and secrets are not included.
- Supabase/Firebase/Cloudflare drivers use server-supplied SDK clients/bindings and explicit resource/field maps.
- D1 identifiers are validated and values are passed through prepared-statement bindings.
- Custom REST routes use a fixed configured HTTPS origin, static route map, server-side token and redirect rejection. Request data cannot choose a host or arbitrary path.

## Optional control-plane safeguards now in the reference migration

- Pending DNS challenges do not reserve a domain globally; only verified/connected/disabled domains are unique.
- Pairing creation uses a transaction for site, membership, challenge and audit rows. Per-user advisory locking makes pending and hourly pairing limits reliable under concurrent requests.
- Pairing verification rechecks current workspace/site owner-or-admin authority and commits pairing status, site status and audit event atomically. A previously verified challenge can repair the legacy partial state where the site remained pending.
- Site-specific audit rows require both workspace membership and site membership.
- Existing Auth users without a workspace are backfilled by the migration.
- `prepare_user_offboarding` is restricted to `service_role`; it transfers creator references and owner roles to an already-authorized replacement before an operator deletes the Auth user.
- The Edge Function rejects browser origins not present in `DASHBOARD_ALLOWED_ORIGINS`; configure the exact dashboard origin.

These controls are defined in the optional SQL/Edge Function reference and have static contract tests, but have not yet been executed against a live Supabase database. Review and test the migration in a disposable project before production use.

## Adapter credential encryption primitive

`security/credential-encryption.mjs` provides server-only AES-256-GCM envelope encryption for per-site adapter secrets. It uses a fresh 96-bit IV, a 128-bit authentication tag and additional authenticated data bound to the site ID, adapter key ID and KEK version. The 32-byte Key Encryption Key must come from server environment/secret storage (planned Supabase Edge Function secret `DASHBOARD_ADAPTER_KEK_V1`), never from the browser or database. This primitive is not yet wired into the control plane; the one-time bootstrap-token exchange and encrypted database storage are still future work. See `docs/key-provisioning-design.md`.

## Signed dashboard-to-adapter request protocol (reference primitive)

`security/signed-requests.mjs` provides server-side HMAC-SHA-256 signing and verification for dashboard-to-site requests. The versioned canonical message binds the key ID, site ID, actor ID, timestamp, nonce, HTTP method, exact origin-relative path (including query), and SHA-256 digest of the raw request body. The signature is sent in the `x-dashboard-*` headers defined by the module.

- Generate a unique secret of at least 32 random bytes per site and keep it only in server-side secret storage. The dashboard browser must never receive it. Each key-ring record must carry the site ID it belongs to; the verifier checks that binding before accepting the key.
- The signer runs only in the trusted dashboard server/control plane. The website adapter verifies the signature before resolving the actor or dispatching an operation.
- The default clock-skew window is 60 seconds (configurable up to 300 seconds). Request bodies are capped at 64 KiB by the signing primitive.
- Key IDs allow an active key and a time-bounded previous key to overlap during rotation. Revoke old keys after the overlap period.
- Verification requires a `consumeNonce` callback. The store must atomically insert a unique `(siteId, keyId, nonce)` only while `expiresAt > storeNow`, then return `{ accepted: true, consumedAt: storeNowUnixSeconds }`; duplicates or expired decisions return `{ accepted: false }`. `expiresAt` is exclusive, and the store clock must be within the supplied five-second tolerance of `verifiedAt`. The verifier rechecks freshness after asynchronous cryptography and rejects late or clock-skewed store acknowledgements. Production implementations must use a durable shared store; an in-memory `Set` or process-local map is not sufficient across instances or restarts. The verifier fails closed if the replay store is unavailable.
- A valid signature authenticates the dashboard service request; it does not grant provider permissions. The adapter must still resolve the signed actor and site and authorize the exact operation on every request.

The signed-request primitive uses global Web Crypto and falls back to Node's built-in `node:crypto` Web Crypto implementation on Node 18. It is wired into the read-only Node adapter example. The separate AES-256-GCM credential-encryption primitive is also tested, but neither primitive is wired into the optional Supabase Edge Function yet. The repository does **not** yet provision per-site keys, persist encrypted key material in Supabase, or make the control plane sign/verify live adapter requests. Until those pieces are implemented and tested, the reference dashboard is not connected to live site adapters.

## Not yet implemented

- Dashboard UI provider-connection wizard and secure connection storage.
- Production per-site key provisioning, encrypted credential database storage, control-plane signing integration and automated key-rotation workflow.
- Full HTTP operation transport connecting the browser dashboard to provider drivers.
- Provider-specific OAuth onboarding, Cloudflare KV/R2 drivers and provider credential rotation UI.
- Production deployment, penetration testing and cross-tenant end-to-end tests.

## Required production controls

1. **Authentication:** verify the dashboard user and the adapter request server-side. Never trust a user ID or role sent in JSON.
2. **Tenant/site isolation:** resolve site IDs to server-owned adapter configuration; verify membership on every request.
3. **Authorization:** check exact role and operation capability for every read/write. Do not use UI visibility or broad prefix matching as authorization.
4. **Secrets:** provider keys, Supabase service-role keys, Firebase Admin credentials and Cloudflare API tokens stay in server-side secret storage. Never place them in browser JavaScript, local/session storage, URLs or logs.
5. **Network safety:** no arbitrary URL proxy. Use configured provider clients and fixed route maps; reject private-network targets, unsafe redirects and unapproved destinations.
6. **Request integrity:** sign adapter requests; include timestamp, nonce and site scope; reject replays; rotate credentials.
7. **Input safety:** validate schemas, field allowlists, identifiers, MIME types and payload sizes. Use prepared statements for SQL values and validated identifiers for SQL names.
8. **Browser protections:** explicit CORS allowlist, CSRF defenses for cookie writes, secure cookies, CSP and rate limiting.
9. **Auditability:** record actor, site, provider, operation, request ID, result and timestamp without logging secrets or sensitive payloads.
10. **High-impact actions:** require elevated permissions and explicit confirmation for deletion, refunds, account changes and production publishing.
11. **Reliability:** use idempotency keys for writes, bounded timeouts, safe retries and clear partial-failure reporting.

## Optional Supabase control plane

The included Supabase migration and Edge Function are one optional implementation for dashboard identity and workspace/site metadata. They are not required for the provider connector layer or for customer sites to keep their existing backend. If deployed, its service-role key remains server-only and its RLS policies must be independently tested.

## Demo warning

The current dashboard preview still uses demo authentication and browser-local sample data. The connector libraries do not make demo mode production-safe. Do not connect real provider credentials to the static preview.
