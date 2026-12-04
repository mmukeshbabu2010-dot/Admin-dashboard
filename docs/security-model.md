# Security Model and Production Requirements

The dashboard is a control plane for customer-owned websites. Treat every connected site as a separate security boundary.

## Trust boundaries

- **Browser:** untrusted. It may hold short-lived dashboard session state, but never provider API keys, CMS credentials or deployment tokens.
- **Dashboard API:** trusted enforcement point. It authenticates the actor, resolves tenant and site membership, checks permissions and records audit events.
- **Site adapter:** server-side integration installed and configured by the website owner. It accepts only authenticated, validated operations.
- **Upstream website services:** database, CMS, commerce platform, storage and deployment systems. Credentials remain server-side and access is scoped to the minimum required operations.

## Required controls

1. Tenant isolation: every site belongs to one tenant; every request checks membership for the requested site. Never trust a tenant or owner ID sent by the browser.
2. Authentication: use a production identity provider, secure cookies or short-lived tokens, session rotation and appropriate MFA.
3. Authorization: enforce role, site membership and operation capability on the server for every request. UI visibility is not authorization.
4. Secrets: store provider credentials in environment-backed secrets storage or a dedicated vault. Never expose them to JavaScript, local storage, logs or error responses.
5. Network safety: map opaque site IDs to server-owned adapter configurations. Reject arbitrary target URLs, unsafe redirects, private-network destinations and unapproved hosts.
6. Browser protections: use CSRF tokens for cookie-authenticated writes, strict CORS, secure cookie flags, CSP and rate limiting.
7. Input validation: validate schemas, identifiers, field allowlists, MIME types, file sizes and content before forwarding.
8. Auditability: record actor, tenant, site, action, timestamp, request ID and result. Avoid logging secrets or sensitive payloads.
9. High-impact actions: require explicit confirmation and stronger permission for deletion, refunds, account changes and production publishing.
10. Reliability: use idempotency keys for retryable writes, bounded timeouts, safe retries and clear partial-failure reporting.

## Demo warning

The current dashboard includes demo authentication and browser-local demo data. These are for interface exploration only. They do not provide real identity, tenant isolation, secure session management or production-grade authorization. Do not connect live write-capable website adapters until those controls exist and have been independently tested.
