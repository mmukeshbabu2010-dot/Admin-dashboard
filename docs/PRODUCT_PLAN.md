# Universal Admin Dashboard — Product Plan & Engineering Handoff

> Canonical source of truth for the product, architecture, current implementation, known gaps and next work. Verify live GitHub state before relying on branch/PR notes.

**Repository:** `mmukeshbabu2010-dot/Admin-dashboard`
**Reviewed snapshot:** 2026-12-06
**Code baseline for this documentation branch:** merged `main` after PR #7 and PR #8, commit `a798d21a2bbacd18538f0e5f2b678890b41260f9`
**Product status:** working prototype and server-side foundation; **not production-ready**.

## 1. Product vision

Build a standalone, reusable platform through which a person or team can manage multiple websites/apps from one dashboard, even when those sites use different frameworks, hosting providers and data backends.

**Core principle: Integrate once, manage independently.**

The dashboard is a separate application. It is not injected into a customer site. Each site owner/developer installs and configures an adapter in that site's trusted server environment. The dashboard communicates with the adapter through authenticated, site-scoped APIs. Each site keeps its own data and backend.

### Product rules

- Provider choice is per site; no mandatory database or backend.
- Self-hosted dashboard owners must be able to use a database running on their own server/infrastructure for the dashboard control plane; Supabase is optional, never mandatory.
- Keep the dashboard control-plane database distinct from each connected website's own application database. Store only the minimum workspace/site registry, membership, permissions, connection references and audit metadata in the control plane; website content remains in that website's backend.
- Database support is adapter-based and explicit: never claim every database engine is supported until its adapter, migrations, connection validation, TLS handling and isolation tests exist.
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
- The Overview is now a generic workspace summary driven by the local `viewResources.overview` configuration. Shipped sample resources remain demo-shaped (`users`, `orders`, `posts`, `products`, `portfolio`, `tickets`), and Analytics still has content/e-commerce assumptions. Navigation and Analytics are not yet capability-driven.

### 3.2 View-scoped loading (merged in PR #7)

PR #7 (`fix/view-scoped-resource-loading`) is merged into `main` and provides:

- `js/view-load-plan.js`: chooses the configured resource set for the active view and filters it against available resource definitions.
- `js/resource-state.js`: invalidates cached data and advances request IDs so late responses from an old credential cannot repopulate the cache.
- `js/reload-state.js`: suppresses obsolete reload notifications and keeps resource-independent Settings views from being rebuilt after resource reads.
- A view-to-resource map in `js/config.js` for the preview UI.
- Routine navigation/refresh loads only the resources needed by the current view.
- Settings has an explicit recovery action to reload all configured resources; a pending flag is held in application state so rerendering cannot re-enable duplicate reloads.
- Changing/clearing the API token invalidates old cache and reloads with the new token.
- Regression tests cover view selection, cache invalidation, stale-result feedback and Settings rerender policy.

This is **local preview configuration**, not live adapter capability discovery. The changes are merged, but they do not make the preview registry or adapter transport production-ready.

### 3.3 Universal workspace overview (merged in PR #8)

PR #8 (`feature/universal-workspace-overview`) is merged into `main`. It replaces the e-commerce-oriented Overview with a generic workspace summary and module cards driven by `viewResources.overview`, with loading/ready/error/empty states, retry actions, responsive styling and honest demo/API labels.

The Overview is now generic at the UI-model level, but its resource list still comes from local configuration. This is not live adapter capability discovery, multi-site switching or a verified production connection.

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

### 3.8 Independent deployment configuration foundation (feature branch)

The `foundation/deployment-auth-abstraction` branch adds:

- `server/config.mjs`: server-only validation for hosted/self-hosted deployment mode, public/allowed origins, session-secret strength, and independent identity/control-plane provider selection.
- `server/provider-contracts.mjs`: explicit method contracts for injected identity and workspace/site control-plane adapters.
- `server/config.mjs`: server-only validation for deployment mode, origins, session secrets, identity/control-plane providers, and owner database provider/URL/TLS/pool settings.
- `server/database-contracts.mjs` and `server/providers/postgres.mjs`: a dedicated dashboard database contract and an injected-Pool PostgreSQL adapter with URL validation, health checks, transactions, migration locking and pool shutdown.
- `server/migrations/202612070001_dashboard_control_plane.sql`: provider-neutral starter schema for workspaces, memberships, sites and audit events; user IDs are opaque identity-provider subjects, not Supabase Auth foreign keys.
- `.env.example` and `docs/deployment-modes.md`: owner-controlled configuration and deployment guidance.

The PostgreSQL adapter and its migration runner have focused unit coverage, including remote-production TLS enforcement. This remains a partial backend foundation: it does not yet start an HTTP server, dynamically load adapters, wire the database into a persistent control-plane service, create or verify sessions, connect the dashboard UI, or prove connectivity against a live PostgreSQL server. Supabase remains optional.

## 4. What is not implemented or not proven

- Real dashboard account/session lifecycle in the static UI; demo auth is not production auth.
- Live, runtime-wired owner-managed database connectivity is not yet proven. The initial PostgreSQL adapter, health-check/migration primitives and provider-neutral starter schema exist, but a live PostgreSQL integration, deployment-level TLS verification, control-plane service wiring and backup/restore runbook remain outstanding.
- Persistent, authenticated, per-user/per-workspace site registry connected to the UI.
- Live provider connection wizard, adapter installation onboarding and connection health.
- Production per-site key provisioning, installation identity, proof-of-possession, encrypted key storage, activation and key rotation/revocation.
- Durable shared replay nonce storage deployed and tested.
- Dashboard server-side signing/transport connected to the Node adapter and control plane.
- Live adapter operation transport for generic read/write CRUD.
- Live capability discovery and permission-aware navigation. The merged view-to-resource mapping is local preview configuration only.
- Production CMS, media, products/orders, enquiries, SEO, analytics, deployment or automation modules.
- Real Supabase migration/Edge Function execution, provider integration tests, cross-tenant end-to-end tests, browser/device testing, penetration testing or production operations.

Do not enter real provider credentials into the static preview or describe a site as connected based on its local registry record.

## 5. Roadmap and build order

### Milestone 0 — Independent deployment foundation

- [x] Define explicit `hosted` and `self-hosted` server configuration modes.
- [x] Define independent, provider-neutral identity and control-plane adapter contracts.
- [x] Validate origin allowlists, production HTTPS, session-secret strength, and production demo-auth rejection.
- [ ] Add the actual server bootstrap and runtime adapter loading.
- [ ] Implement cookie-backed session lifecycle and persistent authenticated workspace/site registry.

### Milestone 1 — Complete the independent backend foundation (next)

This milestone must be completed and tested before building the first-run onboarding UI.

- [ ] Add the actual server bootstrap and safe runtime loading of configured providers.
- [x] Define a dedicated dashboard control-plane database contract, separate from website content adapters.
- [x] Implement the first PostgreSQL adapter slice: server-side connection-string validation, health check, transaction helper, migration ledger/lock and provider-neutral starter schema (focused unit tests only; no live PostgreSQL verification yet).
- [x] Validate owner database provider selection, PostgreSQL URL/database name, TLS policy, pool size and connection timeout in server-only configuration.
- [ ] Wire the PostgreSQL adapter into the server runtime and prove a clean self-hosted install against an owner-managed database. Add MySQL/MariaDB/SQLite only through separately tested adapters.
- [ ] Keep Supabase as an optional control-plane provider; do not require the maintainer's project, credentials, server or quota.
- [ ] Verify live server-side database connections, migrations, safe failure handling and remote production TLS in deployment/integration tests.
- [ ] Keep database URLs/passwords and privileged credentials in server environment/secret storage only; never expose them to browser code or logs.
- [ ] Implement cookie-backed login/session creation, verification, renewal and revocation through the selected identity provider.
- [ ] Add tests for custom database providers, connection failures, migration safety, session lifecycle and production configuration.
- [ ] Document owner-controlled backups, restore, upgrades and least-privilege database permissions.

**Exit gate:** a clean self-hosted installation can boot using the owner's own server, own database and own authentication provider; no maintainer infrastructure or credentials are needed. Secrets stay server-side and automated tests pass.

### Milestone A — Stabilise the current dashboard UI

- [x] Resolve PR #7's reload-state, stale-result feedback and Settings-edit preservation findings; merge view-scoped loading and recovery behavior.
- [x] Reconcile and merge PR #8's generic workspace Overview onto `main`.
- [ ] Make navigation and Analytics capability/configuration-driven; remove remaining assumptions that every site has orders, revenue or products. Overview is generic but still uses local preview configuration.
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

### Milestone 2 — First-run onboarding (backend exit gate required)

Do not begin this UI until Milestone 1 is complete and its exit gate has passed.

- [ ] Introduction screen explaining hosted and self-hosted ownership, including use of the owner's own server and database.
- [ ] Terms and Privacy acceptance with explicit consent state and accessible controls.
- [ ] Hosted versus self-hosted selection, with clear infrastructure/credential responsibilities.
- [ ] First-login setup wizard for workspace and website registration; show only until setup is completed.
- [ ] Website-type selection and capability-aware website switcher/Add Website flow.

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

For merged `main` after PR #7 and PR #8 (2026-12-06):

- `node --test tests/*.mjs`: **86 passed, 0 failed**.
- Direct `node --check` syntax checks: **17 passed** (including the view-load, resource-state, reload-state and workspace-overview helpers).
- `git diff --check`: clean for the reviewed merged feature changes.
- `npm` was unavailable in the remote environment, so `npm test` and `npm run check` were not invoked as npm commands; the equivalent Node test and syntax commands were run directly.
- No browser/device, Mobile Agent Testers, live Supabase, live provider or production deployment tests were performed. Mobile Agent Testers documentation was checked; its web workflow requires a configured compatible model credential, which was not available in this run.


For `foundation/deployment-auth-abstraction` (2026-12-07), `node --test tests/*.mjs` passed **109 tests, 0 failed**. All **21** commands in the package-defined syntax-check script passed via direct `node --check`. `npm` was unavailable, so npm scripts were not invoked as npm commands. The PostgreSQL adapter tests use an injected fake Pool; live PostgreSQL/TLS integration, backup/restore, cross-tenant database integration, browser/device tests and production deployment tests remain unverified.

## 8. Engineering and documentation workflow

1. Read this file and root `AGENTS.md` before coding.
2. Check current branch, working tree, latest `main`, open PRs, their exact head/base SHAs and review/check status.
3. Read the relevant code and tests; do not rely on stale conversation summaries.
4. Make the smallest coherent change and add regression tests.
5. Run actual tests and syntax checks; state exactly what was not tested.
6. Update the relevant Markdown file(s) and this plan when behavior, architecture or roadmap status changes.
7. Keep docs explicit about `implemented`, `pending PR`, `design only`, `not deployed` and `not tested`.
8. Do not merge, deploy, connect real customer sites or perform destructive actions without explicit owner approval.

## 9. Current PR handoff (2026-12-06)

- PR #7: [Improve view-scoped dashboard data loading](https://github.com/mmukeshbabu2010-dot/Admin-dashboard/pull/7) — merged into `main` as `82bdf54`. The three inline findings and two related architecture concerns were addressed in the merged implementation. Automated browser/device validation remains outstanding.
- PR #8: [Build a universal workspace overview](https://github.com/mmukeshbabu2010-dot/Admin-dashboard/pull/8) — merged into `main` as `a798d21` after reconciling its branch with the merged PR #7 history. The Overview is configuration-driven; live capability discovery remains future work.
- PR #9: [Refresh architecture, implementation status and roadmap docs](https://github.com/mmukeshbabu2010-dot/Admin-dashboard/pull/9) — documentation-only PR being retargeted/reconciled onto current `main`. It must not contain stale pending-merge notes for PR #7 or #8.

**Decision log:** standalone product; BYOB per website; no automatic universal compatibility; separate dashboard identity/control plane; capability-driven UI; server-only secrets; no live writes until security exit criteria pass; clean, accessible, responsive SaaS UI.
