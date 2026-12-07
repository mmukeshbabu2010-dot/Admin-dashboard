# Deployment Modes and Provider Configuration

**Status: backend runtime implemented; live deployment verification pending.** The Node HTTP server now loads configured providers, validates the owner-managed database, applies migrations, serves health/auth/workspace/site routes and closes its database pool cleanly. Built-in PostgreSQL database, identity and control-plane providers are available. Automated tests use injected fake database providers; no live PostgreSQL/TLS deployment has been verified.

## Deployment choices

| Mode | Runtime and ownership | Credentials and data |
|---|---|---|
| Hosted | The platform operator runs the dashboard server and control plane | Platform-managed infrastructure credentials stay on the server; each customer site still keeps its own backend and adapter secrets |
| Self-hosted | The owner runs this Node server on their own server/runtime | The owner supplies the PostgreSQL database, session/bootstrap secrets, hosting and any optional custom provider credentials |

GitHub/GitLab stores source and history; it is not, by itself, a server runtime or database. A self-hosted installation must be deployed to a server or supported hosting runtime.

## Built-in PostgreSQL providers

- `DASHBOARD_DATABASE_PROVIDER=postgres`: uses the owner's PostgreSQL database through the `pg` Pool package.
- `DASHBOARD_CONTROL_PLANE_PROVIDER=postgres`: stores dashboard workspaces, memberships, site registry and audit events in that PostgreSQL database.
- `DASHBOARD_AUTH_PROVIDER=postgres`: stores the initial dashboard owner and persistent sessions in the same dashboard database. Passwords are hashed with Node's scrypt implementation; session IDs are opaque UUIDs signed into HttpOnly cookies.

This dashboard control-plane database is separate from every connected website's own application database. The dashboard stores only workspace/site metadata and identity/session records; connected-site content stays in each website's backend.

### First-owner setup

Set `DASHBOARD_AUTH_BOOTSTRAP_TOKEN` to a random value of at least 32 bytes (generate it with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`). Set a separate `DASHBOARD_SESSION_SECRET` of at least 32 random bytes for production. After the server starts, call `POST /api/auth/bootstrap` once with `{ token, email, password }` and an allowed `Origin`. Passwords must be 12–128 characters. The provider uses a PostgreSQL transaction and advisory lock to ensure only one initial owner is created. The bootstrap token is never returned; remove or rotate it after setup. There is no public registration endpoint.

The initial identity slice does not yet include password reset, email verification, team invitations or an account-management UI. Additional users should not be inserted casually; use a reviewed identity-administration workflow or a custom identity provider.

### Session and HTTP behavior

- `POST /api/auth/login` verifies credentials and issues a signed `HttpOnly; SameSite=Lax` cookie. Production cookies also set `Secure`.
- `GET /api/auth/me` validates both the cookie signature/expiry and the persistent session record. Sessions are renewed near expiry.
- `POST /api/auth/logout` revokes the database session and expires the cookie.
- Mutating routes require an allowed `Origin`; JSON bodies are capped at 16 KiB.
- Authentication endpoints are limited to 10 attempts per client address per 15 minutes in each server process. This is not a distributed limiter; production deployments with multiple instances must also configure rate limiting at a trusted reverse proxy.
- Internal provider/SQL error details are not returned to clients.

## API routes currently implemented

| Method | Route | Access |
|---|---|---|
| `GET` | `/healthz` | Public; reports only ready/unavailable |
| `POST` | `/api/auth/bootstrap` | One-time bootstrap token; only supported by providers exposing `bootstrap` |
| `POST` | `/api/auth/login` | Public credentials endpoint |
| `POST` | `/api/auth/logout` | Revokes current session when present |
| `GET` | `/api/auth/me` | Authenticated |
| `GET`, `POST` | `/api/workspaces` | Authenticated; creation assigns creator as owner |
| `GET`, `POST` | `/api/workspaces/:workspaceId/sites` | Authenticated; create requires owner/admin role |

Workspace and site reads are scoped by the authenticated user. Site creation checks owner/admin membership again in the PostgreSQL control-plane transaction. Sites begin in `pending_verification`; adding a URL does not mean the site is connected or verified.

## Custom provider modules

Custom modules are loaded only from server configuration, never from browser input:

- Database module exports `createDashboardDatabase({ config })` and returns the dashboard database contract (`healthCheck`, `migrate`, `query`, `transaction`, `close`).
- Identity module exports `createDashboardIdentityProvider({ config, database })` and implements `authenticate`, `createSession`, `readSession`, `revokeSession`; it may also implement `bootstrap` for first-owner setup. It is responsible for securely verifying credentials and persisting sessions.
- Control-plane module exports `createDashboardControlPlane({ config, database })` and implements `listWorkspaces`, `createWorkspace`, `listSites`, `createSite`, `getWorkspaceMembership`, `getSiteMembership`, and `recordAuditEvent`.

Custom modules are trusted server code. Review and test them before loading. Never accept module paths, database URLs, secrets or provider names from API requests.

## Supabase and other databases

Supabase remains optional. Configuration validation for Supabase settings is retained for future integration, but the current Node runtime does **not** load Supabase identity or control-plane adapters. The runtime returns a clear startup error rather than pretending these providers work. PostgreSQL is the only built-in direct database adapter today. MySQL/MariaDB and SQLite require separately implemented and tested database adapters.

## Security and operations

- Keep database URLs/passwords, bootstrap tokens, session secrets and provider keys in server environment/secret storage only. Never expose them to browser JavaScript, browser storage, URLs, logs or error messages.
- Remote production PostgreSQL connections require TLS certificate verification (`DASHBOARD_DATABASE_SSL=verify-full`) and least-privilege database roles.
- The runtime applies migrations at startup using the PostgreSQL adapter's advisory lock and per-migration transaction runner.
- Backups, restore drills, database failover, distributed rate limiting, deployment health monitoring and production incident runbooks remain operational responsibilities and are not supplied by this code slice.
- No connected website content database is imported into the dashboard control plane.

## Still not implemented or verified

- Live PostgreSQL integration and remote TLS certificate verification against a real server.
- Browser UI integration with the new API, first-run onboarding and account-management screens.
- Password reset, email verification, team invitations and full user administration.
- Supabase runtime adapters and integration tests.
- MySQL/MariaDB/SQLite direct database adapters.
- Durable distributed login rate limiting and operational monitoring.
- Backup/restore automation and deployment runbooks.
- Live adapter pairing, per-site key provisioning, durable replay protection and site operation transport.
- Cross-tenant integration tests against a real database, browser/device tests and production deployment tests.

## Client applications and deployment

Hosted and self-hosted describe where the dashboard server/control plane runs; web and desktop describe how a person accesses it. The initial client targets are a responsive web application and a Windows desktop application for Windows 10 and Windows 11. Linux, macOS, Android and iOS are future targets, not currently supported builds.

A Windows desktop client connects to the selected hosted or self-hosted dashboard API over HTTPS. It must not embed a database URL, service-role key, adapter signing key or other server credential. The same server-side authentication, tenant isolation and authorization rules apply to every client.

The native shell choice is not finalized; Tauri 2 is one candidate for evaluation. A wrapper around the web UI does not prove platform readiness. Verify OS versions, installer signing, secure storage, update behavior, network failure handling and clean uninstall before publishing a platform build.
