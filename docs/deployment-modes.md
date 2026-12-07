# Deployment Modes and Provider Configuration

**Status: foundation contract only.** This document and `server/config.mjs` define and validate the intended server configuration. They do not yet provide an HTTP server, persistent sessions, a working provider adapter, or a production deployment.

## Deployment choices

| Mode | Runtime and ownership | Credentials and data |
|---|---|---|
| Hosted | The platform operator runs the dashboard server and its control plane | Platform-managed infrastructure credentials stay on the server; each customer site still keeps its own backend and adapter secrets |
| Self-hosted | The owner downloads the source and runs it on their own server/runtime | The owner supplies their database/control-plane adapter, identity provider, session secret, hosting and provider credentials |

GitHub/GitLab stores source and history; it is not, by itself, a server runtime or database. A self-hosted installation must be deployed to a server or supported hosting runtime.

### Owner-managed database is a required self-hosted capability

A self-hosted dashboard owner must be able to connect the dashboard control plane to a database running on their own server or infrastructure. This is separate from the backend/database used by each website they connect. The owner chooses, provisions, secures, backs up and pays for their own database and server.

The intended first direct database adapter is PostgreSQL. Other engines (for example MySQL/MariaDB or SQLite where deployment-appropriate) must be added as separately tested adapters; do not assume compatibility merely because a database has a connection URL. Supabase remains an optional provider and must not be required for self-hosting.

The dashboard control plane should hold only account/workspace membership, site registry, permission, connection-reference and audit metadata. A connected website keeps its own posts, products, orders, media and other application data in its own backend.

**Implementation status:** this is a product requirement, not a feature delivered by the current configuration foundation. Direct owner-database connection, schema migrations, connection health checks, backup/restore guidance and live integration tests remain to be implemented.

## Independent provider choices

Authentication and workspace/site metadata are separate provider boundaries:

- `DASHBOARD_AUTH_PROVIDER=supabase` uses the optional Supabase Auth integration boundary.
- `DASHBOARD_AUTH_PROVIDER=custom` loads an owner-supplied identity adapter.
- `DASHBOARD_CONTROL_PLANE_PROVIDER=supabase` selects the optional Supabase workspace/site control plane.
- `DASHBOARD_CONTROL_PLANE_PROVIDER=custom` loads an owner-supplied control-plane adapter for their own database/service.

The choices are independent. A self-hosted installation can use its own auth and database without using the maintainer's Supabase project, account, credentials or usage quota. Provider adapters must implement the contracts in `server/provider-contracts.mjs`.

The completed backend must expose a distinct dashboard database-provider boundary in addition to identity and control-plane service adapters. In self-hosted mode this provider must be able to connect to the owner's own database server. Its connection string/credentials are server-only. The current `server/provider-contracts.mjs` does not yet implement this database driver contract.

## Environment configuration

Copy `.env.example` to a private `.env` for local development, then replace placeholders. Production secrets belong in the deployment platform's secret manager, not in source control.

Required server settings:

- `DASHBOARD_DEPLOYMENT_MODE`: `hosted` or `self-hosted`.
- `DASHBOARD_PUBLIC_ORIGIN`: the canonical dashboard origin.
- `DASHBOARD_ALLOWED_ORIGINS`: comma-separated allowed origins; must include the public origin.
- `DASHBOARD_SESSION_SECRET`: at least 32 bytes in production.
- `DASHBOARD_AUTH_PROVIDER`: `supabase` or `custom` in production; `none` is restricted to explicit non-production demo use.
- `DASHBOARD_CONTROL_PLANE_PROVIDER`: `supabase` or `custom`.
- The matching adapter module setting when a provider is `custom`.
- Supabase URL/anon key when either Supabase integration is selected; the service-role key is required only for the Supabase control plane and must remain server-side.

`server/config.mjs` validates these settings and returns a server-only configuration object. It does not load the configured adapter modules or establish sessions yet.

## Security boundaries

- Never import `server/config.mjs` from browser scripts or bundle its values into client assets.
- Never put service-role keys, database passwords, session secrets or adapter signing keys in `js/config.js`, browser storage, URLs, or logs.
- Remote production database connections must use TLS, least-privilege database roles and server-side secret storage; never accept arbitrary client-supplied database connection strings.
- Every workspace/site query must be scoped by the authenticated actor and membership checks. A client-supplied workspace ID, site ID, role, or capability is not authorization.
- Each connected website retains its own backend and provider credentials. The dashboard control plane stores only the minimum registry, membership, connection-reference and audit metadata it needs.
- Capabilities describe available operations; the server and site adapter must authorize every request independently.
- Demo mode is for UI exploration only and must not be enabled as production authentication.

## Not yet implemented

- HTTP server/bootstrap that loads this configuration.
- Direct owner-managed database driver/connection lifecycle, schema migrations, health checks and backup/restore workflow.
- Runtime loading and lifecycle management for custom/Supabase provider adapters.
- Cookie-backed session creation, verification, renewal and revocation.
- Persistent authenticated workspaces, memberships and multi-site registry connected to the dashboard UI.
- Adapter pairing, encrypted key storage, durable replay protection and live signed transport.
- Hosted/self-hosted installation wizard and browser onboarding UI.

See [`PRODUCT_PLAN.md`](PRODUCT_PLAN.md) for the staged implementation roadmap and [`website-integration.md`](website-integration.md) for site adapters.
