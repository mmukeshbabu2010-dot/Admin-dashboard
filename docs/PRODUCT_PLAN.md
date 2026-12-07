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
- Non-demo API path for a configured REST API. Live browser authentication uses server-managed HttpOnly cookies; bearer/API-key tokens are not stored in browser storage or rendered into the DOM. The optional Supabase Edge Function now implements cookie issuance, refresh, CSRF and local logout, but it remains undeployed and unverified. Other backends must implement the same contract.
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

### 3.8 Independent backend runtime foundation (feature branch)

The `foundation/deployment-auth-abstraction` branch now adds:

- `server/config.mjs`: server-only validation for hosted/self-hosted mode, exact origin allowlists, session-secret strength, provider selection, owner PostgreSQL URL/TLS/pool settings and one-time bootstrap token requirements.
- `server/index.mjs` and `server/runtime.mjs`: Node HTTP bootstrap, server-only provider loading, startup health check and migrations, safe JSON/Origin handling, graceful pool shutdown and non-sensitive health responses.
- `server/providers/postgres.mjs`: injected-Pool PostgreSQL adapter with URL/TLS validation, parameterized queries, transactions, advisory-locked migration ledger and pool shutdown.
- `server/providers/postgres-control-plane.mjs`: persistent workspace/site registry, membership-scoped reads, owner/admin site creation and transactional audit events.
- `server/providers/postgres-identity.mjs`: one-time first-owner bootstrap, scrypt password hashing, credential verification and persistent PostgreSQL sessions. Public signup, password reset, email verification and team invitations are not included.
- Signed HttpOnly/SameSite session cookies, production Secure flag, expiry validation/renewal/revocation, allowed-Origin checks, bounded JSON bodies and a process-local auth attempt limiter.
- Forward-only migrations for dashboard workspace/site data and PostgreSQL users/sessions.
- `package.json`, `.env.example`, `README.md` and `docs/deployment-modes.md` now document the server start command and owner-managed setup.

Focused automated tests cover the configuration, PostgreSQL adapter, identity provider, control-plane SQL boundaries and HTTP routes. They use fake/injected database providers; live PostgreSQL connectivity, remote TLS and production deployment are still unverified. The static dashboard UI is not yet connected to these APIs. Supabase configuration validation remains, but Supabase runtime adapters are not yet implemented. The backend authorization layer also enforces the supported action catalog even for wildcard grants, fails closed on malformed stored policies, applies site membership restrictions to site listings, inherits workspace grants when a site policy is empty, and allows an explicit site policy to narrow workspace grants. Credentialed CORS responses emit only an origin matched from the configured allowlist. The regression suite includes these boundaries.

## 4. What is not implemented or not proven

- The static dashboard UI is not yet wired to the new authenticated API; the existing browser demo/token path is not a production session.
- Live owner-managed PostgreSQL connectivity and remote TLS are not yet proven. Runtime wiring and migrations exist, but a real PostgreSQL integration, deployment-level TLS verification and backup/restore runbook remain outstanding.
- Browser UI integration for the persistent authenticated workspace/site registry; backend routes and membership checks exist on the feature branch.
- Live provider connection wizard, adapter installation onboarding and connection health.
- Production per-site key provisioning, installation identity, proof-of-possession, encrypted key storage, activation and key rotation/revocation.
- Durable shared replay nonce storage deployed and tested.
- Dashboard server-side signing/transport connected to the Node adapter and control plane.
- Live adapter operation transport for generic read/write CRUD.
- Live capability discovery and permission-aware navigation. The merged view-to-resource mapping is local preview configuration only.
- Production CMS, media, products/orders, enquiries, SEO, analytics, deployment or automation modules.
- Supabase runtime adapters, live provider integration tests, cross-tenant tests against a real database, browser/device testing, penetration testing or production operations.

Do not enter real provider credentials into the static preview or describe a site as connected based on its local registry record.

## 5. Roadmap and build order

### Milestone 0 — Independent deployment foundation

- [x] Define explicit `hosted` and `self-hosted` server configuration modes.
- [x] Define independent, provider-neutral identity and control-plane adapter contracts.
- [x] Validate origin allowlists, production HTTPS, session-secret strength, and production demo-auth rejection.
- [x] Add the actual Node server bootstrap and safe runtime loading of built-in/custom providers.
- [x] Implement the backend cookie-backed session lifecycle and persistent authenticated workspace/site registry (UI connection remains pending).

### Milestone 1 — Complete the independent backend foundation (next)

This milestone must be completed and tested before building the first-run onboarding UI.

- [x] Add the actual server bootstrap and safe runtime loading of configured providers.
- [x] Define a dedicated dashboard control-plane database contract, separate from website content adapters.
- [x] Implement the first PostgreSQL adapter slice: server-side connection-string validation, health check, transaction helper, migration ledger/lock and provider-neutral starter schema (focused unit tests only; no live PostgreSQL verification yet).
- [x] Validate owner database provider selection, PostgreSQL URL/database name, TLS policy, pool size and connection timeout in server-only configuration.
- [x] Wire the PostgreSQL adapter into the server runtime and add the PostgreSQL control-plane service. A clean self-hosted install against a real owner-managed database remains to be proven. Add MySQL/MariaDB/SQLite only through separately tested adapters.
- [ ] Keep Supabase as an optional control-plane provider; do not require the maintainer's project, credentials, server or quota.
- [ ] Verify live server-side database connections, migrations, safe failure handling and remote production TLS in deployment/integration tests.
- [ ] Keep database URLs/passwords and privileged credentials in server environment/secret storage only; never expose them to browser code or logs.
- [x] Implement cookie-backed login/session creation, verification, renewal and revocation through the built-in PostgreSQL identity provider and custom identity contract.
- [x] Add focused tests for PostgreSQL configuration, migration safety, identity/session lifecycle, control-plane authorization and HTTP runtime behavior. Custom provider integration and live connection failure tests remain pending.
- [ ] Document owner-controlled backups, restore, upgrades and least-privilege database permissions.

**Exit gate: not yet passed.** The runtime and built-in PostgreSQL providers are implemented, but a clean install against a real owner-managed PostgreSQL server, remote TLS verification, backup/restore and deployment-level tests are still required before first-run onboarding UI begins.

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


Historical validation for the earlier `foundation/deployment-auth-abstraction` snapshot (2026-12-07): **109 tests passed** and 21 package syntax commands passed.

For the current backend-runtime implementation (2026-12-07), **60 focused tests passed, 0 failed** across server config, PostgreSQL adapter, control-plane, identity/session, HTTP runtime, provider contracts and the existing Supabase migration regression. **14 targeted `node --check` commands passed.** These checks ran in the isolated Node 24.22.1 workbench with fake/injected database providers. The full repository suite, `npm install`, `npm run start`, live PostgreSQL/TLS, browser/device and production deployment were not run.

## 8. Engineering and documentation workflow

1. Read this file and root `AGENTS.md` before coding.
2. Check current branch, working tree, latest `main`, open PRs, their exact head/base SHAs and review/check status.
3. Read the relevant code and tests; do not rely on stale conversation summaries.
4. Make the smallest coherent change and add regression tests.
5. Run actual tests and syntax checks; state exactly what was not tested.
6. Update the relevant Markdown file(s) and this plan when behavior, architecture or roadmap status changes.
7. Keep docs explicit about `implemented`, `pending PR`, `design only`, `not deployed` and `not tested`.
8. Do not merge, deploy, connect real customer sites or perform destructive actions without explicit owner approval.

## 9. Current PR handoff (2026-12-07)

- PR #7: [Improve view-scoped dashboard data loading](https://github.com/mmukeshbabu2010-dot/Admin-dashboard/pull/7) — merged.
- PR #8: [Build a universal workspace overview](https://github.com/mmukeshbabu2010-dot/Admin-dashboard/pull/8) — merged.
- PR #9: [Refresh architecture, implementation status and roadmap docs](https://github.com/mmukeshbabu2010-dot/Admin-dashboard/pull/9) — merged.
- PR #10 and PR #11 — open draft security-remediation work; do not modify as part of the backend runtime branch.
- PR #12: [Build independent deployment and auth provider foundation](https://github.com/mmukeshbabu2010-dot/Admin-dashboard/pull/12) — open draft, base `main`, head `foundation/deployment-auth-abstraction`. This branch contains the runtime implementation; do not merge until reviewed and the backend exit gate is satisfied.

**Decision log:** standalone product; BYOB per website; no automatic universal compatibility; separate dashboard identity/control plane; capability-driven UI; server-only secrets; no live writes until security exit criteria pass; clean, accessible, responsive SaaS UI.


For the current backend-runtime work on `foundation/deployment-auth-abstraction` (2026-12-07), **60 focused tests passed, 0 failed** across server config, PostgreSQL provider, PostgreSQL control-plane, PostgreSQL identity and HTTP runtime tests. These were run in the isolated Node 24.22.1 workbench with injected fake database providers. The full repository suite, npm install/start, live PostgreSQL/TLS, browser/device and production deployment were not run in this validation pass.

## Client platform strategy and roadmap

### Single-repository requirement

All clients, shared UI/domain code, server code, platform packaging, tests and documentation remain in this repository: `mmukeshbabu2010-dot/Admin-dashboard`. Platform-specific folders and CI workflows can be introduced as implementation begins; separate platform repositories are not part of the plan.

### Platform target matrix

| Client | Target | Status |
|---|---|---|
| Web | Responsive browser experience | Current priority; UI prototype exists, backend integration pending |
| Windows desktop | Windows 10 and Windows 11 | Current priority after web/API integration; no packaged app or OS verification yet |
| Linux desktop | Supported distributions to be selected | Future |
| macOS desktop | Supported versions to be selected | Future |
| Android | Supported versions/devices to be selected | Future |
| iOS | Supported versions/devices to be selected | Future |

Do not claim native platform availability until packaging, signing/update path where applicable, and real OS/device test evidence exist. Define exact Windows editions/builds and minimum requirements before the first Windows installer.

### Architecture principles

- One backend and API contract serves every client. Clients never connect directly to customer-site databases.
- Identity, sessions, workspace/site authorization, tenant isolation, audit and provider-secret access remain server-enforced.
- Share web UI and domain logic where practical; use thin platform shells for windowing and OS integration.
- The browser client remains independently usable; a native wrapper is not required for web access.
- Evaluate Tauri 2 as a candidate, not a selected dependency. Validate build tooling, supported OS versions, plugin security, packaging and update behavior before adoption. Electron is a desktop alternative but does not alone cover Android/iOS.
- Detect platform capabilities and provide graceful web fallbacks where possible.
- Never place server secrets in client bundles, browser storage, logs or release artifacts.

### Ordered delivery roadmap

1. **Web foundation:** connect the responsive app to the real authenticated backend; verify login/logout, session expiry and workspace/site isolation.
2. **Windows desktop:** package the shared client for Windows 10 and 11; test clean install, launch, API connectivity, secure session handling, upgrades, uninstall and accessibility on each OS.
3. **Linux and macOS:** add explicit distribution/version support matrices and CI builds.
4. **Android and iOS:** design mobile navigation/lifecycle, secure user-session storage, deep links and permission handling; test physical devices and follow store distribution requirements if applicable.

### Release policy

A GitHub Release may include only artifacts actually produced and tested for the named platform. Label source-only releases, experimental builds and unsupported platforms accurately. Do not attach placeholder installers or describe a web build as a native app. The current `v0.1.0-alpha` source release does not mean backend integration or native clients are complete.

## 12. New product requirements: onboarding, deployment choice and multi-site UX

**Status: proposed / documentation only.** These requirements were captured from product planning on 2026-12-07. They are not implemented features and must remain marked planned until the UI, backend contracts, tests and deployment behavior are complete.

### 12.1 First-run welcome screen

On first launch, show the product name (Universal Admin Dashboard) and a short set of highlighted points:

- Use your own database/backend where supported.
- Download the source and run it in your own GitHub/GitLab-based workflow, local environment or server.
- Use a supported login provider or configure your own authentication system.
- Website content stays in the website owner's backend; the dashboard coordinates access through adapters.

The welcome screen must not describe the product's backend as a mandatory customer database. The control plane and each website's content backend are distinct.

### 12.2 Consent gate

Show separate Terms & Conditions and Privacy Policy links/acknowledgements. Continue remains disabled and visually neutral until all required boxes are selected; then it becomes the active blue primary action. Continue only after the user explicitly accepts.

The actual legal text, age/privacy obligations, data retention, controller/processor roles, and evidence required for acceptance must be reviewed before public release. Do not present placeholder legal copy as approved terms or claim legal compliance.

### 12.3 Hosted versus self-hosted choice

After the consent step, ask whether the user wants to:

- **Use Hosted Dashboard:** continue to the managed product sign-in/setup flow.
- **Download & Self-Host:** open the official repository/download instructions and explain that the user must deploy and configure the application themselves.

Self-hosting means an independent deployment. The operator chooses and controls their hosting, database, authentication provider and server-side secrets. It must not silently call the maintainer's Supabase project, consume the maintainer's credits, or store the operator's customer data in the maintainer's control plane. GitHub/GitLab hosting of source code alone is not a running backend.

### 12.4 Flexible authentication and account isolation

Hosted mode may provide Google and email sign-in when configured. Self-hosted deployments must be able to configure a supported auth provider (for example, Supabase Auth, Firebase Authentication or a compatible custom/OIDC provider) through a documented server-side adapter/contract.

The selected trusted auth provider issues and validates sessions. The dashboard must not generate ad-hoc client-side identity tokens. Enforce authorization on the server across the hierarchy:

user → workspace → site → capability/operation

Every query and mutation must enforce the authenticated user's membership and the selected site boundary. UI filtering alone is not security. Use database RLS or equivalent server-side enforcement and test cross-user and cross-site denial.

### 12.5 First-time setup

After a user's first successful sign-in, show a one-time setup popup/wizard. Persist completion against the authenticated account and deployment so it does not appear on every login. Include a settings action to reopen setup or update the choices. Do not rely only on browser storage for security-sensitive completion or authorization state.

The wizard should ask for the user's initial website count/intent (for example, one, two, three or more/future additions) and collect a display name, URL, website type and intended backend/integration approach for each initial site. This is an onboarding estimate, not a permanent limit. Users can add, remove or reconnect sites later subject to permissions.

### 12.6 Website types and tailored dashboards

Initial website presets:

- **Blog:** posts, categories, comments/moderation and content publishing, only when the adapter supports them.
- **Portfolio:** projects, case studies, profile/about content, galleries and contact enquiries, only when supported.
- **E-commerce:** products, inventory, orders, customers and fulfilment, only when supported and authorized.
- **Custom:** owner-configured modules/capabilities.

A website's type selects a starting layout and terminology; it does not grant permissions or imply that a connector implements every listed feature. The dashboard must render from the selected site's verified capabilities and the current user's permissions. Different sites may therefore have visibly different dashboard navigation, summaries and editing workflows.

### 12.7 Website switcher and Add Website

Provide an account/workspace website switcher inspired by familiar profile switchers. Selecting a site opens only that site's dashboard context. Offer an Add Website action from the switcher. A long-press gesture may be supported on touch devices, but it must not be the only way to discover or activate the action; provide an accessible click/tap/menu alternative for keyboard and pointer users.

The overview may summarize the user's own registered sites, but content, cached records, selection state and mutations must remain scoped to the active site. Switching sites must invalidate or isolate stale requests and cached data.

### 12.8 Data ownership and possible future plans

- The hosted control plane stores identity references and the minimum workspace, site, membership, connection and plan metadata needed to coordinate the service.
- Customer website content remains in the customer's chosen backend. Avoid copying content into the central control plane unless a clearly documented feature requires it and the owner consents.
- Provider credentials and signing keys remain encrypted/server-side; never expose them to browser code or source repositories.
- Future managed-hosting credits, quotas or paid plans may be explored. Pricing, credit grants, usage metering and consent UX are undecided and must not be implied as existing behavior.
- A customer's permission to connect a site is scoped and revocable; it is not blanket permission to access unrelated sites, accounts or data.

### 12.9 Implementation sequence

1. Finalize product language, consent/legal review and hosted-versus-self-hosted boundary.
2. Define deployment configuration and supported auth-provider contract for self-hosted installations.
3. Implement hosted identity, workspace membership and private website registry with server-side tenant isolation.
4. Build the first-run consent/deployment chooser and one-time setup flow.
5. Implement Add Website and accessible website switching.
6. Add site-type presets backed by verified adapter capabilities and permissions.
7. Add cross-user/cross-site security tests, session lifecycle tests, browser accessibility tests and live disposable-environment validation.
8. Only then consider public launch, managed usage credits or paid tiers.

### 12.10 Acceptance criteria

- User A cannot list, read, edit or infer User B's workspaces/sites through API calls, identifiers, caches or browser navigation.
- A self-hosted installation can run with its own database and auth configuration and has no hidden dependency on the maintainer's cloud credentials.
- The consent Continue action is disabled until all required acknowledgements are selected.
- First-time setup appears once per account/deployment and can be reopened intentionally.
- A user can add more sites after initial onboarding and switch between them without leaking stale data.
- Portfolio, blog, e-commerce and custom layouts show only supported and authorized modules.
- Long-press is optional enhancement, not the only Add Website interaction.
