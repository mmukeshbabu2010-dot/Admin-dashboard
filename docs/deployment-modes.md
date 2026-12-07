# Deployment Modes and Provider Configuration

**Status: foundation contract only.** This document and `server/config.mjs` define and validate the intended server configuration. They do not yet provide an HTTP server, persistent sessions, a working provider adapter, or a production deployment.

## Deployment choices

| Mode | Runtime and ownership | Credentials and data |
|---|---|---|
| Hosted | The platform operator runs the dashboard server and its control plane | Platform-managed infrastructure credentials stay on the server; each customer site still keeps its own backend and adapter secrets |
| Self-hosted | The owner downloads the source and runs it on their own server/runtime | The owner supplies their database/control-plane adapter, identity provider, session secret, hosting and provider credentials |

GitHub/GitLab stores source and history; it is not, by itself, a server runtime or database. A self-hosted installation must be deployed to a server or supported hosting runtime.

## Independent provider choices

Authentication and workspace/site metadata are separate provider boundaries:

- `DASHBOARD_AUTH_PROVIDER=supabase` uses the optional Supabase Auth integration boundary.
- `DASHBOARD_AUTH_PROVIDER=custom` loads an owner-supplied identity adapter.
- `DASHBOARD_CONTROL_PLANE_PROVIDER=supabase` selects the optional Supabase workspace/site control plane.
- `DASHBOARD_CONTROL_PLANE_PROVIDER=custom` loads an owner-supplied control-plane adapter for their own database/service.

The choices are independent. A self-hosted installation can use its own auth and database without using the maintainer's Supabase project, account, credentials or usage quota. Provider adapters must implement the contracts in `server/provider-contracts.mjs`.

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
- Every workspace/site query must be scoped by the authenticated actor and membership checks. A client-supplied workspace ID, site ID, role, or capability is not authorization.
- Each connected website retains its own backend and provider credentials. The dashboard control plane stores only the minimum registry, membership, connection-reference and audit metadata it needs.
- Capabilities describe available operations; the server and site adapter must authorize every request independently.
- Demo mode is for UI exploration only and must not be enabled as production authentication.

## Not yet implemented

- HTTP server/bootstrap that loads this configuration.
- Runtime loading and lifecycle management for custom/Supabase provider adapters.
- Cookie-backed session creation, verification, renewal and revocation.
- Persistent authenticated workspaces, memberships and multi-site registry connected to the dashboard UI.
- Adapter pairing, encrypted key storage, durable replay protection and live signed transport.
- Hosted/self-hosted installation wizard and browser onboarding UI.

See [`PRODUCT_PLAN.md`](PRODUCT_PLAN.md) for the staged implementation roadmap and [`website-integration.md`](website-integration.md) for site adapters.
