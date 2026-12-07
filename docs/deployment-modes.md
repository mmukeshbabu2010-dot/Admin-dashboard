# Deployment Modes and Provider Configuration

**Status: partial backend foundation.** Server configuration validates hosted/self-hosted modes, independent identity/control-plane providers and owner database settings. The first direct PostgreSQL adapter and provider-neutral control-plane schema have focused unit coverage. HTTP runtime wiring, live database integration, persistent sessions, the complete control-plane service and production deployment remain outstanding.

## Deployment choices

| Mode | Runtime and ownership | Credentials and data |
|---|---|---|
| Hosted | The platform operator runs the dashboard server and its control plane | Platform-managed infrastructure credentials stay on the server; each customer site still keeps its own backend and adapter secrets |
| Self-hosted | The owner downloads the source and runs it on their own server/runtime | The owner supplies their database/control-plane adapter, identity provider, session secret, hosting and provider credentials |

GitHub/GitLab stores source and history; it is not, by itself, a server runtime or database. A self-hosted installation must be deployed to a server or supported hosting runtime.

## Owner-managed database

A self-hosted dashboard owner must be able to connect the dashboard control plane to a database running on their own server or infrastructure. This is separate from the backend/database used by each website they connect. The owner chooses, provisions, secures, backs up and pays for their own database and server.

The first direct database adapter is PostgreSQL. It accepts the owner's server-side `pg.Pool` implementation by injection, so the dashboard core does not force a database package on every installation. MySQL/MariaDB and SQLite are not yet supported by this direct adapter and must be added as separately tested implementations.

The PostgreSQL adapter includes URL validation, a health check, parameterized query access for trusted server modules, transaction handling, an advisory-lock-protected migration runner with per-migration transactions, and pool shutdown. Remote production connections require TLS certificate verification. The provider-neutral starter schema stores workspace/site metadata and audit events; user IDs are opaque subjects from the independently selected identity provider.

### Database environment settings

- `DASHBOARD_DATABASE_PROVIDER=postgres`: use the owner's PostgreSQL server and set `DASHBOARD_DATABASE_URL` in the server environment/secret manager.
- `DASHBOARD_DATABASE_SSL=verify-full`: required for remote production PostgreSQL. `disable` is intended only for local development.
- `DASHBOARD_DATABASE_POOL_MAX`: optional pool size from 1 to 50 (default 10).
- `DASHBOARD_DATABASE_CONNECTION_TIMEOUT_MS`: optional connection timeout from 1000 to 30000 ms (default 5000).
- `DASHBOARD_DATABASE_PROVIDER=custom`: load the owner-supplied `DASHBOARD_DATABASE_ADAPTER_MODULE`.
- `DASHBOARD_DATABASE_PROVIDER=managed`: use only with the optional Supabase control-plane provider; it is not the self-hosted owner's direct database adapter.

The connection URL is returned only in the server configuration object. It must never be copied into browser configuration, logs, source control or user-facing error messages. Never accept a database URL supplied by a browser request.

**Important limitation:** this is a unit-tested adapter/configuration slice, not a live database deployment. A real PostgreSQL server, live TLS certificate, connection pooling under load, backup/restore and cross-tenant integration tests have not yet been verified.

## Independent provider choices

Authentication, database connectivity and workspace/site service logic are separate boundaries:
- Identity providers authenticate users and manage sessions.
- The dashboard database provider owns the dashboard's database connection and migration lifecycle.
- The control-plane service maps workspace/site operations to the selected storage provider.

Supabase remains optional, not a requirement for self-hosting. A self-hosted owner can run PostgreSQL on their own infrastructure and select their own identity and control-plane adapters. Runtime wiring is still to be implemented.

## Security boundaries

- Database URLs/passwords, service keys and session secrets are server-only.
- Never accept a client-supplied database URL or expose credentials to browser JavaScript, browser storage, URLs or logs.
- Remote production PostgreSQL connections must use TLS certificate verification and least-privilege database roles.
- Every workspace/site query must be scoped by the authenticated actor and membership checks. Client-supplied IDs or roles are not authorization.
- Each connected website retains its own backend and provider credentials.
- Capabilities describe available operations; the server and site adapter must authorize every request independently.

## Not yet implemented

- HTTP server/bootstrap and runtime loading of providers.
- Live PostgreSQL server integration and deployment-level connection checks.
- Complete control-plane repository/service implementing workspace, membership, site and audit operations.
- Cookie-backed session creation, verification, renewal and revocation.
- Persistent authenticated registry wired to the dashboard UI.
- Cross-tenant integration tests against a real database.
- Owner backup/restore automation and operational runbooks.
- Adapter pairing, encrypted key storage, durable replay protection and live signed transport.
- Hosted/self-hosted installation wizard and browser onboarding UI.

See [`PRODUCT_PLAN.md`](PRODUCT_PLAN.md) for the staged roadmap and [`website-integration.md`](website-integration.md) for site adapters.
