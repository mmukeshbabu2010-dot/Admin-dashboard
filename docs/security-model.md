# Security Model and Current Implementation

The dashboard is a control plane for customer-owned websites. Every workspace and connected site is a separate authorization boundary.

## Implemented in this repository

- Supabase Auth access tokens are verified by the Edge Function.
- Organizations, organization memberships, sites and site memberships are represented in Postgres.
- New accounts receive a starter workspace through an Auth trigger.
- Authenticated users can read only their own membership-scoped records through RLS.
- Client-side direct mutations are revoked; the Edge Function performs privileged writes after checking the actor's workspace and site membership.
- Site ownership is checked with a DNS TXT challenge. Only public HTTPS hostnames are accepted.
- Pairing token hashes, not plaintext tokens, are stored in Postgres.
- Audit rows record pairing start and domain verification events.
- The Node adapter example validates capability names and boolean values and returns generic errors.
- The browser SDK rejects external paths and traversal segments.
- The legacy generic API bearer token, when used, is kept in `sessionStorage` for the current tab rather than persistent `localStorage`; this does not protect it from same-origin script/XSS access.

## Not yet implemented

- The static dashboard UI is not wired to Supabase Auth or the Edge Function.
- Browser-local site entries are not cloud registrations.
- Domain verification does not confirm that a compatible adapter is installed.
- There is no signed adapter handshake, adapter credential vault, upstream dispatch protocol, per-operation capability authorization, or production module writes.
- The Edge Function has no application-level distributed rate limiter yet; add gateway-level limits before public launch.
- No production deployment, penetration test, cross-tenant integration test or independent review has been completed.

## Required controls

1. **Tenant isolation:** every site belongs to one organization; every request checks organization and site membership. Never trust tenant or owner IDs from the browser.
2. **Authentication:** verify access tokens server-side; configure short sessions, refresh-token rotation and MFA where appropriate.
3. **Authorization:** enforce role, site membership and operation capability on the server for every request. UI visibility is never authorization.
4. **Secrets:** provider credentials and adapter secrets must remain in server-side secret storage. Never expose service-role keys or provider tokens to JavaScript, local storage, logs or error responses.
5. **Network safety:** map opaque site IDs to server-owned adapter configurations. Reject arbitrary target URLs, unsafe redirects, private-network destinations and unapproved hosts.
6. **Browser protections:** configure an explicit CORS origin allowlist, CSRF protection for cookie-authenticated writes, secure cookies, CSP and rate limiting.
7. **Input validation:** validate schemas, identifiers, field allowlists, MIME types, file sizes and content before forwarding.
8. **Auditability:** record actor, organization, site, action, timestamp, request ID and result. Avoid logging secrets or sensitive payloads.
9. **High-impact actions:** require explicit confirmation and stronger permission for deletion, refunds, account changes and production publishing.
10. **Reliability:** use idempotency keys for retryable writes, bounded timeouts, safe retries and clear partial-failure reporting.

## Demo warning

The current dashboard includes demo authentication and browser-local sample data. These are for interface exploration only. They do not provide real identity, tenant isolation, secure session management or production-grade authorization. The new Supabase backend is not yet connected to the static UI and does not make demo mode production-safe.
