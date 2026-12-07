# Universal Admin Dashboard

A standalone, reusable control centre for managing independently owned websites and apps through server-side adapters. The dashboard is a separate product: it is **not injected into customer websites**. Each site owner integrates an adapter in their own trusted server code and keeps control of their existing backend.

**Core principle: Integrate once, manage independently.**

## Product architecture

```text
Owner / team
    |
    v
Standalone dashboard (web UI / future mobile client)
    |
    v
Dashboard control plane (identity, workspaces, site registry, permissions)
    |
    | authenticated, site-scoped server-to-server requests
    +---- Site A adapter -> owner's Supabase backend
    +---- Site B adapter -> owner's Firebase / Firestore backend
    +---- Site C adapter -> owner's Cloudflare D1 backend
    +---- Site D adapter -> owner's custom or self-hosted API
```

- Backend choice is **per site**, not global. The dashboard does not require customers to migrate databases.
- Website adapters run in the website owner's server environment and map provider-specific data to a provider-neutral operation contract.
- The browser must never receive provider-admin credentials, adapter signing secrets, service-role keys or Firebase Admin credentials.
- A capability is a description of supported functionality, not an authorization grant. Every request must still be authorized server-side for its actor, workspace, site and exact operation.
- Compatibility is adapter-based, not automatic: each target site needs a supported integration method and appropriate server/runtime permissions.

## What exists today

### Dashboard UI (prototype)
- Static HTML/CSS/JavaScript application with configuration-driven branding, resource fields and REST endpoint templates.
- Demo mode with sample records stored in the current browser profile.
- Generic configuration-driven workspace Overview with module cards, loading/ready/error/empty states and honest Demo/API connection labels. The Analytics view and shipped sample resources still contain e-commerce/content-specific assumptions.
- Website registry stores display metadata (name, HTTPS URL, provider choice and optional repository reference) in browser `localStorage`. It is a local scratchpad, not an authenticated or synchronized registry and does not connect a site.
- In non-demo API mode, the legacy API client sends requests to the configured REST API. A user-supplied API token is tab-scoped in `sessionStorage`; it is JavaScript-accessible and is **not** a production server-side session.
- Shared modal accessibility helper, keyboard focus handling, responsive navigation and reduced-motion styling.

### Server-side integration foundation
- `connectors/core.mjs`: provider-neutral operation registry, actor/site context, authorization hook, bounded input validation and audit callback.
- `connectors/providers/`: reference drivers for Supabase Postgres, Firebase Admin/Firestore, Cloudflare D1 and fixed-origin custom REST.
- `examples/node-adapter/handler.mjs`: framework-neutral **read-only** health/capability HTTP example. It requires injected signature verification, site resolution and operation authorization.
- `sdk/client.js`: same-origin dashboard API client with path/origin protections. It is loaded by the page but is not yet the active data path used by `js/app.js`.
- `supabase/`: optional reference identity/control-plane migration and Edge Function. It is not deployed or wired to the static UI; the Node runtime does not yet load Supabase adapters.
- `server/index.mjs` and `server/runtime.mjs`: Node HTTP bootstrap, server-only provider loading, startup migrations, signed HttpOnly sessions and authenticated workspace/site routes.
- `server/providers/postgres-control-plane.mjs` and `postgres-identity.mjs`: built-in PostgreSQL workspace/site registry, membership checks, audit events, one-time owner bootstrap, scrypt password hashes and persistent sessions.
- `security/signed-requests.mjs` and `security/credential-encryption.mjs`: tested HMAC-SHA-256 request-signing/verification and AES-256-GCM encryption primitives. They are not yet connected to production key provisioning or live adapter transport.

## Recent merged work and current PR

- PR #7 — [view-scoped resource loading](https://github.com/mmukeshbabu2010-dot/Admin-dashboard/pull/7) — merged into `main` on 2026-12-06. It includes view-specific loading, explicit reload-all recovery, cache/request invalidation on token changes, persistent reload-pending state, stale-result notification suppression and protection for Settings edits.
- PR #8 — [universal workspace overview](https://github.com/mmukeshbabu2010-dot/Admin-dashboard/pull/8) — merged into `main` on 2026-12-06. The Overview now renders configured workspace modules rather than assuming every site has orders/revenue.
- PR #9 — [architecture and roadmap documentation refresh](https://github.com/mmukeshbabu2010-dot/Admin-dashboard/pull/9) — merged into `main`.
- PR #10 and PR #11 — separate draft security-remediation PRs; unchanged by this backend task.
- PR #12 — [Build independent deployment and auth provider foundation](https://github.com/mmukeshbabu2010-dot/Admin-dashboard/pull/12) — current draft PR on `foundation/deployment-auth-abstraction`; contains the Node backend runtime implementation; remains draft pending live PostgreSQL/TLS verification and review.

The current UI remains a prototype. The backend workspace/site registry API now exists on PR #12, but the static UI is not connected to it. Live capability discovery, secure adapter pairing and production transport are not implemented.

See `docs/PRODUCT_PLAN.md` for the reviewed baseline, how the pieces work, limitations and ordered roadmap.

## Run locally

Serve `index.html` through a local HTTP server. The default configuration is demo mode; demo mode is for UI exploration only and is not real authentication or a live site connection.

With Node.js 18 or newer:

```sh
npm test
npm run check
```

If npm is unavailable, the equivalent test command is `node --test tests/*.mjs`; run `node --check` on the files listed in `package.json`'s `check` script. GitHub Actions also runs the test and syntax-check commands on Node.js 20 and 22 for pull requests and pushes to `main`.


## Run the self-hosted backend (PostgreSQL)

The Node server is now wired to the built-in PostgreSQL database, control-plane and initial-owner identity providers. It is separate from the connected websites' databases. Node.js 18+ and an owner-managed PostgreSQL database are required.

1. Install dependencies: `npm install`.
2. Create an empty PostgreSQL database and a least-privilege role for the dashboard.
3. Copy `.env.example` to `.env` and set the database URL, public origin and allowed origins. Generate secrets with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`; use separate values for `DASHBOARD_SESSION_SECRET` and `DASHBOARD_AUTH_BOOTSTRAP_TOKEN` (at least 32 random bytes each).
4. Start the API: `npm run start`. Startup checks the database and applies pending migrations.
5. Create the initial owner once by sending `POST /api/auth/bootstrap` with JSON `{ "token": "...", "email": "owner@example.com", "password": "at-least-12-characters" }` and an allowed `Origin` header. The bootstrap token is not returned and a second owner bootstrap is rejected. Remove/rotate the bootstrap token after successful setup.
6. Sign in with `POST /api/auth/login`. The server sets a signed, HttpOnly, SameSite cookie; the session record is stored in PostgreSQL.

Initial API routes: `GET /healthz`, `POST /api/auth/bootstrap`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `GET/POST /api/workspaces`, and `GET/POST /api/workspaces/:workspaceId/sites`. Workspace and site endpoints require a valid session. Site creation requires owner/admin workspace membership.

The first PostgreSQL identity implementation has one-time first-owner bootstrap, scrypt password hashing, persistent sessions and a per-process authentication attempt limit. Public sign-up, password reset, email verification, team invitations and user-management UI are not included. The static dashboard UI is not yet wired to these API routes.

Custom providers can replace the built-in PostgreSQL providers through the server-only adapter module settings in `.env.example`. Supabase config validation remains, but Supabase runtime adapters are not yet implemented in this Node server. Do not treat configuration validation as provider support.

**Verification limit:** automated tests currently use injected fake database providers. A live PostgreSQL server, remote TLS certificate, backup/restore and production deployment have not been tested. For a horizontally scaled production deployment, also configure distributed rate limiting at the trusted reverse proxy; the built-in login limiter is process-local.

## Documentation map

- [`AGENTS.md`](AGENTS.md) — contributor and coding-agent rules.
- [`docs/PRODUCT_PLAN.md`](docs/PRODUCT_PLAN.md) — canonical status, architecture, workflow and roadmap.
- [`docs/website-integration.md`](docs/website-integration.md) — how a site adapter is intended to be integrated.
- [`docs/security-model.md`](docs/security-model.md) — trust boundaries and production security requirements.
- [`docs/signed-request-protocol.md`](docs/signed-request-protocol.md) — implemented v1 request-signing format and verification rules.
- [`docs/signed-adapter-protocol.md`](docs/signed-adapter-protocol.md) and [`docs/key-provisioning-design.md`](docs/key-provisioning-design.md) — pairing/key lifecycle designs that are not implemented end-to-end.
- [`connectors/providers/README.md`](connectors/providers/README.md) — reference provider drivers.
- [`examples/node-adapter/README.md`](examples/node-adapter/README.md) — read-only Node adapter example.
- [`supabase/README.md`](supabase/README.md) — optional Supabase control-plane reference.

Never commit credentials or secrets. Do not enable live writes or connect real customer sites until production identity, pairing/key lifecycle, durable replay protection, server-side authorization, audit, recovery and end-to-end tests are implemented.

## Client platforms and release scope

All clients and server components are maintained in this **single GitHub repository**. The project uses one backend and authenticated API, with shared client logic wherever practical.

| Platform | Target | Status |
|---|---|---|
| Web | Responsive browser application | Current priority; existing UI is a prototype and is not yet connected to the backend |
| Windows 10 | Desktop application | Current priority; native packaging and OS verification not implemented |
| Windows 11 | Desktop application | Current priority; native packaging and OS verification not implemented |
| Linux | Desktop application | Future target |
| macOS | Desktop application | Future target |
| Android | Mobile application | Future target |
| iOS | Mobile application | Future target |

### Shared architecture

The web and desktop clients will use the same dashboard server/API. The server remains responsible for identity, sessions, workspace/site permissions, tenant isolation, audit events, provider credentials and communication with connected-site adapters. Client apps must never connect directly to customer databases or embed server secrets. Hosted and self-hosted server deployments should both be accessible through the same client contract.

### Delivery sequence

1. Stabilize the responsive web client and connect it to the authenticated backend.
2. Establish a desktop packaging approach and deliver/test Windows 10 and Windows 11 builds.
3. Reuse the established desktop architecture for Linux and macOS.
4. Evaluate Android and iOS after API and shared-client contracts are stable.

Tauri 2 is an option to evaluate, not a selected or implemented dependency. Confirm exact Windows editions/builds, minimum requirements, signing, installer/update strategy and security boundaries before committing to a framework. A platform is not supported merely because source code compiles: installation, upgrade, authentication, accessibility and security tests must pass on the named OS. GitHub Releases may contain only artifacts actually built and verified. The current Alpha source release is not a downloadable native application.
