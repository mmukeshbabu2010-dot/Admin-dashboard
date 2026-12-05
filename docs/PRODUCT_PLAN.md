# Universal Admin Dashboard — Product Plan & Agent Handoff

> Canonical product brief for human contributors and AI coding agents. Read this before changing architecture, UI, APIs, connectors or roadmap scope.

**Repository:** `mmukeshbabu2010-dot/Admin-dashboard`  
**Known development branch:** `feature/encrypted-adapter-credentials`  
**Last updated:** 2026-12-05  
**Status:** Prototype / foundation; not production-ready.

## 1. Vision

Build a standalone, reusable **Universal Website Management Platform** that lets a person or team manage multiple websites from one dashboard, even when those websites use different frameworks, hosting platforms, databases and backend providers.

**Core principle: Integrate once, manage independently.**

The dashboard is a separate application. It is not automatically embedded in, injected into or added to a customer's website. Each website owner/developer independently installs and configures an adapter in that website's own trusted server codebase. The dashboard then manages the site through an authenticated, site-scoped API.

Target audience: developers, creators, bloggers, agencies, businesses, stores, educational platforms and SaaS operators.

### Non-negotiable rules
- Never hardcode the founder's personal websites or any customer's websites as defaults.
- Bring Your Own Backend (BYOB): provider selection is per website; no mandatory provider.
- Never connect browser JavaScript directly to customer databases with privileged credentials.
- A locally saved site/provider selection is not a live connection.
- Never advertise a module as functional until its adapter, permissions, UI and tests exist.
- Never expose arbitrary upstream URL proxying.
- No production writes before authentication, authorization, signed transport, audit logging and recovery controls are in place.

## 2. Architecture

```text
Owner / Team
    |
    v
Standalone Universal Admin Dashboard
    | authenticated, site-scoped API
    +---- Site A server adapter -> owner's Supabase project
    +---- Site B server adapter -> owner's Firebase / Firestore
    +---- Site C server adapter -> owner's Cloudflare Worker / D1
    +---- Site D server adapter -> custom / self-hosted backend
```

- One dashboard account may manage multiple sites using different providers.
- Each adapter runs in its website's trusted server environment.
- Adapters map provider-specific resources to a provider-neutral capability/operation contract.
- Every request checks actor, workspace, site, role and operation permission on the server.
- UI modules are shown only when supported by the adapter and permitted for the current user. A capability is not an authorization grant.
- Dashboard identity/control plane is separate from each site's data backend. The `supabase/` folder is an optional reference control plane, not a mandatory provider.

### Existing reference connector drivers
- `connectors/core.mjs`: provider-neutral contract, operation authorization hook, bounded input validation and audit hook. Audit failure after a committed operation is surfaced as `AUDIT_FAILED_AFTER_OPERATION` with `operationCommitted` and the result, so callers must not blindly retry.
- `connectors/providers/supabase.mjs`: server-side Supabase database driver with explicit table/field maps.
- `connectors/providers/firebase-admin.mjs`: server-side Firestore Admin driver; canonical document IDs are protected.
- `connectors/providers/cloudflare-d1.mjs`: D1 driver with validated/quoted SQL identifiers and bound values.
- `connectors/providers/custom-rest.mjs`: fixed-origin HTTPS REST driver with allowlisted host, fixed routes and explicit query-parameter mappings.

These are server-side building blocks, not one-click integrations. Owners still configure SDK clients/bindings, secrets, authentication, authorization and resource maps in their own server. Cloudflare KV/R2, Firebase Auth/Storage and Supabase Auth/Storage are not implemented by the above database drivers.

### Optional Supabase control plane
The reference implementation includes Supabase Auth integration, organization/site membership tables, RLS, DNS TXT ownership challenges, an Edge Function API and transactional database RPCs for pairing creation/verification. It backfills starter workspaces for existing Auth users, scopes site-specific audit rows to site members, serializes per-user pairing limits, and provides a service-role-only ownership-transfer preparation step before Auth-user offboarding. This control plane is not yet wired into the static dashboard UI and DNS verification does not mean an adapter is installed.

### Security primitives (not yet wired into the live control plane)
- `security/signed-requests.mjs`: HMAC-SHA-256 signing/verification with site-bound key records, freshness checks and a strict durable replay-store callback contract.
- `security/credential-encryption.mjs`: AES-256-GCM envelope encryption with a fresh IV and site/key/KEK-version-bound additional authenticated data.
- `docs/key-provisioning-design.md`: one-time bootstrap-token exchange, server-only key custody, rotation/revocation and adapter-initiated network direction.

These primitives are tested independently. They do not yet provision real keys, store them in Supabase, or make live adapter requests.

### Security requirements
- Provider secrets stay server-side; never send them to the browser or localStorage.
- Use HTTPS, authenticated, site-scoped requests; the HMAC signing/verifier primitive is implemented, but production key provisioning and live transport are not.
- Verify site ownership; support credential rotation, revocation and suspension.
- Enforce actor/workspace/site/role/operation authorization on every request.
- Use explicit capability and operation allowlists; validate bounded input.
- Protect against cross-tenant access, CSRF, SSRF, replay and confused-deputy access.
- Audit sensitive reads and writes without logging secrets; keep state transition and audit event atomic where promised.
- Require confirmation for destructive, publishing, deployment and other high-impact actions.
- Provide preview, revision history and rollback where supported.
- Treat website content and connector responses as untrusted data.

## 3. Target capability map

These are product goals, not claims that all modules exist. A website only sees modules supported by its adapter and the current user's permissions.

### Workspace
1. Dashboard overview and cross-site health.
2. Multi-website registry, site switcher and environments.
3. Connection onboarding, pairing, health and capability discovery.
4. Activity feed and unified notifications.

### Website management
5. CMS: pages, articles, categories, tags, drafts, revisions and scheduled publishing.
6. Media library: uploads, folders, search, metadata, alt text and storage usage.
7. E-commerce: products, variants, inventory, pricing, discounts, orders and fulfilment.
8. Customers/enquiries: profiles, contact submissions, leads, assignment and internal notes.
9. SEO: titles, descriptions, canonical URLs, Open Graph, sitemap, robots and structured data.
10. Analytics: traffic, popular pages/products, sources, conversions, sales and exports.

### Operations
11. Deployments, environments and release history.
12. Monitoring: uptime, errors, logs, health and diagnostics.
13. Automation center: permission-aware triggers, conditions and actions.
14. Security center: site verification, access history, token rotation/revocation and audit logs.

### Platform ecosystem
15. Team/workspace/site roles and invitations.
16. Developer center: SDKs, API docs, webhooks, connector versions and diagnostics.
17. AI assistant: search, explain, summarise, draft and perform approved tasks through scoped tools.
18. Visual editor for supported page structures, with preview and revisions.
19. Connector/module ecosystem for third-party extensions.

## 4. Phased roadmap

Work in small, reviewable increments. Do not skip security prerequisites to reach visible features.

### Phase 1 — Secure platform foundation (current priority)
- [x] Define initial domain model: users, organizations, memberships, sites, pairings and audit events.
- [x] Add optional Supabase Auth integration and workspace/site membership checks.
- [x] Add DNS TXT domain ownership verification for the optional control plane.
- [x] Make pairing creation/verification and their audit events transactional; serialize per-user pairing rate limits.
- [x] Restrict site-specific audit reads to members of that site.
- [x] Add service-role-only owner transfer preparation for Auth-user offboarding.
- [ ] Connect the static dashboard to a persistent authenticated registry.
- [x] Add a server-only HMAC-SHA-256 request-signing/verifier primitive with site/actor/method/path/body binding, timestamp checks, key IDs and mandatory durable nonce-consumption callback.
- [x] Wire the read-only Node adapter example to require signed request verification and reject replayed requests.
- [x] Add server-only AES-256-GCM credential encryption with site/key-bound additional authenticated data and a Node 18 Web Crypto fallback.
- [x] Document the one-time bootstrap-token flow and server-side key custody design.
- [ ] Implement production site-scoped key provisioning, encrypted credential database storage, control-plane activation/proof-of-possession endpoints, durable nonce storage, rotation and revocation.
- [ ] Complete end-to-end tenant-isolation tests against a real Supabase project and a second provider.
- [ ] Implement live adapter capability discovery and health checks.

**Exit criteria:** Two independently owned test websites pair securely, use different backend providers, report capabilities and remain isolated. No provider secret reaches the browser. This phase is not complete yet.

### Phase 2 — Essential website management
- [ ] Complete generic operation transport and adapter SDK.
- [ ] CMS/page management with drafts, validation, revisions and safe publishing.
- [ ] Media library and safe upload flow.
- [ ] Enquiries/customer module where the adapter supports those records.
- [ ] Site settings and integration diagnostics.
- [ ] Audit history and permission-aware UI.
- [ ] Preview/confirmation and rollback/recovery for supported writes.

### Phase 3 — Business and operational management
- [ ] E-commerce products, variants and inventory.
- [ ] Orders and fulfilment.
- [ ] Analytics and reporting integrations.
- [ ] SEO metadata and technical SEO controls.
- [ ] Deployment/environment integrations.
- [ ] Uptime, logs, errors and alerting.
- [ ] Additional provider drivers based on validated demand (Cloudflare KV/R2 where needed).

### Phase 4 — Intelligence and automation
- [ ] AI copilot for search, explanation, summaries and drafts.
- [ ] Permission-controlled AI agent for approved multi-step tasks.
- [ ] Tool allowlists, per-action confirmation and audit trail for AI operations.
- [ ] Workflow builder with triggers, conditions, actions, retries and run history.
- [ ] Smart alerts and AI-assisted SEO/content suggestions.

### Phase 5 — Ecosystem and extensibility
- [ ] Public SDKs and integration documentation.
- [ ] Connector/module developer specifications.
- [ ] Versioned connector compatibility contract.
- [ ] Connector/module catalogue and installation lifecycle.
- [ ] Third-party extension review, permission model and sandboxing strategy.
- [ ] Team collaboration and agency workflows.
- [ ] Production deployment, observability, support and upgrade policies.

## 5. Current implementation baseline

### Implemented in this branch
- Generic dashboard UI foundation and provider-neutral website setup screen.
- Browser-local site registry with unique IDs and provider-choice metadata. It is a **local demo scratchpad**, not authenticated, private per user, synced or a real ownership record.
- Provider-neutral connector contract and four reference provider drivers.
- Framework-neutral Node adapter example with signed-request verification, site-scoped actor resolution and operation-level authorization for capabilities and health.
- Server-only HMAC-SHA-256 signing/verifier primitive with timestamp, site, actor, method, path and raw-body binding; key-ID validity windows and mandatory durable nonce-consumption callback.
- Same-origin SDK client with origin/base-path and encoded traversal protections.
- Optional Supabase control plane: schema/RLS, Auth account bootstrap, DNS TXT challenge flow, atomic pairing RPCs, audit access scoping and offboarding preparation.
- Integration, signed-request protocol, security and provider documentation; Node regression tests.

### Not implemented / not proven
- Production identity/session lifecycle and persistent registry connected to the static UI.
- Production key provisioning/encrypted credential database storage, Supabase Edge Function bootstrap/confirmation/signing routes, durable replay-store deployment and automated rotation/revocation. The signing/verifier and AES-GCM encryption primitives and their design docs exist, but they are not yet wired into the control plane.
- Live provider connection wizard and secure credential configuration.
- Full live operation transport and production write endpoints.
- Working CMS, media, e-commerce, analytics, SEO and deployment modules.
- Live end-to-end tests against real provider projects; SQL migration/RPCs have not been run against a real Supabase database in this environment.
- Production hosting, monitoring, backups and incident response.

### Validation baseline for this update
Node.js v24.22.1 is available in the remote workbench. The complete Node suite passed after the signed-request, adapter and credential-encryption changes (68 tests, 0 failures). Every JavaScript file listed by the package `check` script passed `node --check` individually. The remote workbench did not have the `npm` executable, so `npm test` and `npm run check` were not invoked as npm commands. This does not validate PostgreSQL execution, Supabase Edge Function deployment, browser UI behavior or live provider connectivity.

## 6. UI/UX direction

- Modern, clean SaaS interface.
- Indigo primary accent; soft white/subtle lavender surfaces; deep navy typography and structure.
- Restrained semantic status colours. Avoid dominant gold, metallic or overly luxurious styling.
- Responsive desktop-first layout that works on tablet and mobile.
- Clear hierarchy and a concise sidebar.
- Show only capabilities supported by the selected site and current user.
- Explicit states: local demo, not connected, pairing, connected, degraded and revoked.
- Clearly distinguish sample/demo data from live data.
- Preserve accessibility, contrast, reduced motion and performance.

Suggested navigation: Overview (Dashboard, Websites, Activity); Website Management (Content, Media, Products & Orders, Customers & Enquiries, Analytics, SEO); Operations (Automations, Deployments, Logs, Alerts); Platform (AI Assistant, Integrations, Developer Center, Security & Audit, Settings & Team). Hide unsupported modules or mark them clearly as planned.

## 7. Engineering workflow for every agent

1. Read this file and root `AGENTS.md` before coding.
2. Inspect current branch, git status, recent commits and relevant files; do not assume another agent's workspace persists.
3. Work incrementally; do not rebuild the repository or replace working architecture without evidence.
4. Preserve the standalone-dashboard and per-site BYOB boundaries.
5. Keep provider SDKs and privileged credentials in website server runtimes only.
6. Prefer small testable modules and explicit interfaces.
7. Add/update tests for every behavior change, especially authorization, tenant isolation, validation and connector boundaries.
8. Run actual repository checks and report exact commands/results. Never invent test results.
9. Update this brief when architecture or roadmap status materially changes. Mark items complete only when code, tests and docs support the claim.
10. Do not merge PRs, deploy production, connect real customer sites or perform destructive actions without explicit owner approval.
11. Keep secrets out of commits, logs, screenshots and browser storage.

### Required completion report
- What changed (files/modules).
- Why it changed and which roadmap item it advances.
- Tests/checks actually run and results.
- Known limitations or unverified assumptions.
- Branch and commit/PR status.
- Which roadmap checkboxes should change.

## 8. Immediate next milestone

Continue Phase 1 with the **one-time bootstrap-token exchange and encrypted per-site key lifecycle** described in `docs/key-provisioning-design.md`. Implement service-role-only pairing/key tables and transactional RPCs, then add Supabase Edge Function activation and proof-of-possession routes plus a Node bootstrap client. Prefer adapter-initiated polling to the fixed control-plane origin rather than dashboard-side fetches to arbitrary site URLs. Do not enable live adapter traffic until durable nonce storage, rotation/revocation and real cross-site isolation tests are complete.

Do not start CMS or commerce write features before this security boundary exists.

## 9. Decision log

- Standalone product: customer installs adapter in their own website codebase.
- BYOB: each website chooses its own backend; no mandatory provider.
- Multi-site: one dashboard account can manage multiple independently integrated sites.
- Capability-driven: UI reflects adapter capabilities and user permissions.
- Long-term ambition: universal management platform and connector/module ecosystem.
- Visual direction: clean indigo, soft white and deep navy; gold-heavy luxury styling rejected.
- Current implementation truth: provider connector building blocks, optional DNS-ownership control plane, signed-request protocol/verifier primitive and AES-256-GCM credential-encryption primitive exist. Production key provisioning, Supabase activation/signing routes, durable replay-store deployment and real website management remain future work.
- PR #2 established the universal platform foundation; PR #3 (modal accessibility/mobile stabilization) is merged as `34fc5a1`; PR #4 (signed adapter request protocol) is merged as `4afbccadef5c`. PR #5 is the encrypted credential primitive/design follow-up. Verify live GitHub state before assuming branch/PR status. Never merge without explicit owner approval.

**Source of truth:** This file describes intended direction and the last validated baseline. Actual code and freshly run tests determine what exists today. If code and documentation disagree, investigate and update the document; never pretend a feature exists.
