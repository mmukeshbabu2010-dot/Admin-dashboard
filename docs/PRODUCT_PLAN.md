# Universal Admin Dashboard — Product Plan & Engineering Handoff

> Canonical source of truth for the product, architecture, current implementation, known gaps and next work. Verify live GitHub state before relying on branch/PR notes.

**Repository:** `mmukeshbabu2010-dot/Admin-dashboard`
**Reviewed snapshot:** 2026-12-06
**Code baseline for this documentation branch:** PR #7 head `ab90d783200672d9e75c0cb2e0858c6435dcd24e` (based on `main` `bf144fae2d2e85112efb7f186c7ba9fbd4451a0b`)
**Product status:** working prototype and server-side foundation; **not production-ready**.

## 1. Product vision

Build a standalone, reusable platform through which a person or team can manage multiple websites/apps from one dashboard, even when those sites use different frameworks, hosting providers and data backends.

**Core principle: Integrate once, manage independently.**

The dashboard is a separate application. It is not injected into a customer site. Each site owner/developer installs and configures an adapter in that site's trusted server environment. The dashboard communicates with the adapter through authenticated, site-scoped APIs. Each site keeps its own data and backend.

### Product rules

- Provider choice is per site; no mandatory database or backend.
- No founder/customer websites are hardcoded as default targets.
- Do not promise automatic compatibility with every site. Each target needs a supported adapter, permissions and a compatible server/runtime.
- Never connect browser JavaScript directly to a provider-admin database using privileged credentials.
- A website saved in the local registry, a DNS TXT ownership proof, or a provider label is not a live connection.
- A capability indicates supported functionality; it is not an authorization grant.
- Do not expose write operations until authentication, site/actor authorization, signed transport, durable replay protection, audit, idempotency/recovery and end-to-end tests are in place.

## 2. How the intended system works

```text
Owner / team
    |
    v
Dashboard web app (future mobile client uses same control plane)
    |
    v
Dashboard control plane
  - identity and sessions
  - workspaces and memberships
  - site registry and ownership proof
  - pairing, key lifecycle and audit
  - capability/health discovery
    |
    | server-to-server, authenticated, site-scoped request
    v
Site owner's adapter
  - verify signature / freshness / nonce
  - resolve actor and site
  - authorize exact operation
  - validate input and audit
    |
    v
Site owner's existing backend/provider
```

The dashboard browser should call only the dashboard's same-origin API. The dashboard server signs requests to the configured adapter. The adapter verifies the signature, binds it to its own site, consumes a nonce in durable shared storage, resolves the actor and independently authorizes the exact operation before calling a provider driver. Provider credentials remain in the website owner's server-side secret store.

## 3. What is implemented

### 3.1 Browser dashboard prototype

- Static HTML/CSS/JavaScript shell, configurable branding/theme and resource field definitions in `js/config.js`.
- Generic table/form CRUD shell driven by resource configuration and REST endpoint templates.
- Demo mode with sample data in browser `localStorage`; this is for interface exploration, not real authentication.
- Website registration scratchpad in `js/site-registry.js`: HTTPS URL, display name, provider label and optional repository reference. Metadata is stored in browser `localStorage`, not in an authenticated multi-user registry.
- Non-demo API path in `js/api.js` for a configured REST API. A user-entered bearer/API token is stored in tab-scoped `sessionStorage`; it remains accessible to page JavaScript and is not a secure server-side session. The API client does not implement the platform's production identity/control plane.
- Modal focus handling, page scroll lock, keyboard focus trapping, responsive navigation and reduced-motion CSS.
- Current `main` UI still has demo-shaped resources (`users`, `orders`, `posts`, `products`, `portfolio`, `tickets`) and e-commerce-oriented Overview/Analytics assumptions. It is not yet a capability-driven universal workspace.

### 3.2 View-scoped loading work in PR #7 (pending merge in this snapshot)

PR #7 (`fix/view-scoped-resource-loading`) adds:

- `js/view-load-plan.js`: chooses the configured resource set for the active view and filters it against available resource definitions.
- `js/resource-state.js`: invalidates cached data and advances request IDs so late responses from an old credential cannot repopulate the cache.
- A view-to-resource map in `js/config.js` for the preview UI.
- Routine navigation/refresh loads only the resources needed by the current view.
- Settings has an explicit recovery action to reload all configured resources; changing/clearing the API token invalidates old cache and reloads with the new token.
- Regression tests for view selection and cache invalidation.

This is **local preview configuration**, not live adapter capability discovery. PR #7 is open and must be merged before this work is considered part of `main`.

### 3.3 Universal workspace overview work in PR #8 (pending and stacked)

PR #8 (`feature/universal-workspace-overview`) replaces the e-commerce-oriented Overview with a generic workspace summary and module cards driven by configuration, with tests for loading/ready/error/empty states and honest demo/API labels.

PR #8 is based on an earlier PR #7 head (`2bcc97e`), not the latest PR #7 head (`ab90d78`). It is open and must be reconciled/rebased after PR #7 is integrated. Its code is not part of the reviewed baseline for this documentation branch. Do not claim it is merged or deployed.

### 3.4 Provider-neutral server connector foundation

- `connectors/core.mjs`: registers explicit namespaced operations; requires actor/site context and an authorization callback; bounds and validates JSON input; invokes an audit callback. If the provider operation commits but audit fails, it reports `AUDIT_FAILED_AFTER_OPERATION` and the result so callers do not blindly retry.
- `connectors/providers/supabase.mjs`: configured Postgres tables/fields via a server-created Supabase JS client.
- `connectors/providers/firebase-admin.mjs`: configured Firestore collections/fields via Firebase Admin.
- `connectors/providers/cloudflare-d1.mjs`: configured D1 tables using validated identifiers and bound values.
- `connectors/providers/custom-rest.mjs`: fixed HTTPS origin, host allowlist, server-defined routes and server-held token; not an arbitrary URL proxy.

These are reference drivers, not one-click integrations. The website owner must supply the SDK client/binding, resource maps, secret storage, identity, authorization and server deployment. KV/R2, provider OAuth and other provider services are not included just because a provider has a driver here.

### 3.5 Node adapter example and browser SDK

- `examples/node-adapter/handler.mjs` is framework-neutral and currently exposes only GET health and capability routes. It requires injected `verifyRequest`, `resolveSite`, `authorize`, `getCapabilities` and `dispatch` functions. It checks signature verification before actor/site resolution and operation authorization.
- `sdk/client.js` provides a same-origin dashboard API client with path traversal, origin and base-path checks. It is loaded by `index.html`, but `js/app.js` still uses the older `AdminApi` client; the SDK is not yet the active app transport.
- The Node adapter is a reference example. Its callbacks, durable nonce store, site registry and provider integration are supplied by the hosting application, not by this repository.

### 3.6 Optional Supabase control plane

`supabase/` contains a reference migration and Edge Function for dashboard identity/workspaces/sites:

- Supabase Auth user identity, organization/workspace and site membership records, RLS policies and audit records.
- DNS TXT ownership challenge creation and verification.
- Transactional pairing creation/verification, rate limits and site-scoped audit access.
- Privileged owner-transfer preparation before Auth-user offboarding.
- Authenticated site listing and placeholder capability/health endpoints.

The Edge Function's current capability/health response explicitly says the adapter is not configured (`connected: false`, empty capabilities / `not_connected`). The control plane is optional, has not been deployed/tested against a live Supabase project in this work, and is not connected to the static dashboard UI. DNS verification proves domain control only; it does not install or authenticate an adapter.

### 3.7 Security primitives and designs

- `security/signed-requests.mjs`: HMAC-SHA-256 signing/verification. The canonical message binds key ID, site ID, actor ID, timestamp, nonce, HTTP method, exact origin-relative path/query and raw-body digest. Verification checks key/site binding, freshness, signature and a mandatory atomic nonce-consumption callback. It fails closed if the replay store is missing or unavailable.
- `security/credential-encryption.mjs`: AES-256-GCM envelope encryption with fresh IV and additional authenticated data bound to site ID, adapter key ID and KEK version. It includes input validation and Node Web Crypto fallback.
- `docs/signed-request-protocol.md`, `docs/signed-adapter-protocol.md` and `docs/key-provisioning-design.md` describe protocol and pairing/key lifecycle requirements.

These primitives are independently tested. The production key lifecycle, persistent encrypted key storage, durable replay-store implementation/deployment and dashboard-side outbound signer are **not** integrated. No real site adapter is paired by this repository today.

## 4. What is not implemented or not proven

- Real dashboard account/session lifecycle in the static UI; demo auth is not production auth.
- Persistent, authenticated, per-user/per-workspace site registry connected to the UI.
- Live provider connection wizard, adapter installation onboarding and connection health.
- Production per-site key provisioning, installation identity, proof-of-possession, encrypted key storage, activation and key rotation/revocation.
- Durable shared replay nonce storage deployed and tested.
- Dashboard server-side signing/transport connected to the Node adapter and control plane.
- Live adapter operation transport for generic read/write CRUD.
- Live capability discovery and permission-aware navigation. Current PR #7 mapping is local configuration only.
- Production CMS, media, products/orders, enquiries, SEO, analytics, deployment or automation modules.
- Real Supabase migration/Edge Function execution, provider integration tests, cross-tenant end-to-end tests, browser/device testing, penetration testing or production operations.

Do not enter real provider credentials into the static preview or describe a site as connected based on its local registry record.

## 5. Roadmap and build order

### Milestone A — Stabilise the current dashboard UI

- [ ] Resolve the five CodeRabbit findings on PR #7 (reload guard lifetime, stale-result feedback, and preserving unsaved Settings edits); then rerun tests and browser validation before merge.
- [ ] Reconcile/rebase PR #8 onto the integrated PR #7/main; review and browser-test the generic overview.
- [ ] Make navigation, Overview and Analytics capability/configuration-driven; remove assumptions that every site has orders, revenue or products.
- [ ] Add real browser interaction checks for desktop and mobile navigation, refresh, token change, empty/error/loading states, modal keyboard behavior and responsive layouts.
- [ ] Modularise the large `js/app.js` incrementally; do not rewrite it wholesale.

### Milestone B — Complete secure control plane and adapter pairing

- [ ] Connect the UI to a persistent authenticated registry and workspace/site permissions.
- [ ] Implement one-time bootstrap pairing and owner-confirmed installation identity.
- [ ] Add service-role-only pairing/key tables and narrowly scoped transactional RPCs.
- [ ] Wire AES-GCM encryption to a server-held KEK and persist only encrypted key envelopes.
- [ ] Implement installation-authenticated proof-of-possession and an independent adapter polling channel.
- [ ] Deploy a durable, atomic replay nonce store and connect the signer/verifier.
- [ ] Implement routine rotation, emergency revocation, adapter acknowledgement and fail-closed leases.
- [ ] Run live tests against a disposable Supabase project and at least one different provider; verify cross-site isolation.

### Milestone C — Live provider-neutral operations

- [ ] Connect the same-origin SDK to the actual dashboard server API.
- [ ] Define a versioned capability/operation schema and stable error contract.
- [ ] Implement server-side adapter transport for bounded reads first; then idempotent writes after security exit criteria pass.
- [ ] Add audit, pagination, safe retries, timeouts, idempotency, confirmation and recovery semantics.
- [ ] Validate Supabase, Firebase/Firestore, D1 and custom REST adapters against real test services.

### Milestone D — Website-management modules

- [ ] CMS pages/posts, drafts, revisions, preview and publishing.
- [ ] Media library and safe upload pipeline.
- [ ] Enquiries/contacts and permission-aware workflows.
- [ ] Products/catalogue/inventory and orders only for adapters that expose them.
- [ ] SEO metadata and analytics integrations.
- [ ] Deployments, logs, monitoring and alerts through explicit integrations.

### Milestone E — Intelligence and ecosystem

- [ ] Permission-scoped AI assistant for search, explanation, summaries and drafts.
- [ ] Approved multi-step agent actions with per-action confirmation and audit.
- [ ] Automation workflows with bounded triggers, retries and run history.
- [ ] Public SDKs, connector compatibility/version policy and extension review/sandboxing.
- [ ] Team collaboration, production observability, backup, support and upgrade policies.

## 6. Production security exit criteria

A production pilot is not acceptable until all of these are demonstrated:

1. Two independently owned test sites can pair through a one-time, owner-confirmed process.
2. Each site uses its own provider and unique site-bound adapter key.
3. The browser never receives provider secrets, HMAC secrets or KEKs.
4. The adapter verifies signed request freshness and consumes nonces in durable shared storage.
5. Actor/site/operation authorization is independently checked by the adapter for every operation.
6. Rotation and emergency revocation work when the normal adapter key is compromised or unavailable.
7. Audit events are reliable and sensitive values are not logged.
8. Cross-tenant tests prove one site's identity/key/records cannot access another site's data.
9. Browser/device and failure-recovery tests pass against a deployed test environment.

## 7. Validation snapshot

For the PR #7 head used as this documentation branch's base:

- `node --test tests/*.mjs`: **76 passed, 0 failed**.
- Direct `node --check` syntax checks: **15 passed** (13 package-check targets plus the two PR #7 helper files).
- `git diff --check`: clean at the PR #7 change review.
- `npm` was unavailable in the remote environment, so `npm test` and `npm run check` were not invoked as npm commands; the equivalent Node test and syntax commands were run directly.
- No browser/device, live Supabase, live provider or deployment tests were performed as part of this review.

The `main` baseline before PR #7 had 69 passing Node tests. Do not mix test counts from different branch heads.

## 8. Engineering and documentation workflow

1. Read this file and root `AGENTS.md` before coding.
2. Check current branch, working tree, latest `main`, open PRs, their exact head/base SHAs and review/check status.
3. Read the relevant code and tests; do not rely on stale conversation summaries.
4. Make the smallest coherent change and add regression tests.
5. Run actual tests and syntax checks; state exactly what was not tested.
6. Update the relevant Markdown file(s) and this plan when behavior, architecture or roadmap status changes.
7. Keep docs explicit about `implemented`, `pending PR`, `design only`, `not deployed` and `not tested`.
8. Do not merge, deploy, connect real customer sites or perform destructive actions without explicit owner approval.

## 9. Current PR handoff (review snapshot)

- PR #7: [Improve view-scoped dashboard data loading](https://github.com/mmukeshbabu2010-dot/Admin-dashboard/pull/7). Open at head `ab90d783`; base `main` at `bf144fa`. Includes explicit reload-all recovery and token-change cache invalidation. Tests on this head: 76 passed. CodeRabbit completed a review on this exact head and reported five outstanding findings: three inline findings (keep the reload-pending guard outside replaced DOM, do not report superseded reads as failures, and do not discard unsaved Settings edits during automatic reload) plus two related architecture findings (scope reload feedback to the active credential change and preserve in-progress token edits). These must be resolved and browser-tested before merge.
- PR #8: [Build a universal workspace overview](https://github.com/mmukeshbabu2010-dot/Admin-dashboard/pull/8). Open at head `8797f3c`; based on the earlier PR #7 head `2bcc97e`. It needs reconciliation/rebase after PR #7 is integrated; do not merge it against an outdated base.
- Documentation refresh branch: based on PR #7 head. Its docs PR should target PR #7 first; after PR #7 merges, retarget/rebase the docs PR onto `main` as appropriate.

**Decision log:** standalone product; BYOB per website; no automatic universal compatibility; separate dashboard identity/control plane; capability-driven UI; server-only secrets; no live writes until security exit criteria pass; clean, accessible, responsive SaaS UI.
