# Optional Supabase Control-Plane Reference

This folder contains one optional implementation for **dashboard identity and workspace/site metadata**. It is not a mandatory backend for the Universal Admin Dashboard and is not the data backend for every customer website. A customer site may independently use Supabase, Firebase, Cloudflare or a custom/self-hosted backend.

**Status:** reference migration and Edge Function code exist, but they have not been deployed/tested against a live Supabase project and are not connected to the static dashboard UI. The current API does not provision adapter keys or connect live site operations.

## What the reference includes

- Supabase Auth user identity and starter workspace bootstrap.
- Organization/workspace and site membership records with RLS policies.
- Authenticated organization/site listing.
- DNS TXT domain-ownership challenge creation and verification.
- Transactional pairing creation/verification, rate limiting and audit records.
- Site-scoped audit access and privileged owner-transfer preparation before Auth-user offboarding.
- Capability and health placeholder endpoints that explicitly report `connected: false`, empty capabilities or `not_connected` until an adapter is configured.

DNS TXT verification proves control of a DNS zone. It does not prove that a server adapter is installed, that an adapter key is provisioned, or that the website can be edited.

## Prerequisites

- A Supabase project and Supabase CLI.
- An HTTPS dashboard origin.
- A disposable/test project for validating the migration and policies before production use.

The migration backfills a starter workspace for existing Auth users without one. Apply it to the intended project before enabling sign-ups. Supabase Edge Functions provide `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`; do not attempt to set these reserved names with `supabase secrets set`.

## Configure and deploy (only if choosing Supabase)

1. Link the repository: `supabase link --project-ref YOUR_PROJECT_REF`.
2. Apply the schema: `supabase db push`.
3. Configure the exact allowed dashboard origin:

   ```sh
   supabase secrets set DASHBOARD_ALLOWED_ORIGINS="https://your-dashboard.example"
   ```

4. Deploy the function: `supabase functions deploy dashboard-api`.
5. Configure Auth confirmation and redirect URLs.
6. Use the Supabase Auth access token for this optional control-plane API.

Never commit or expose the service-role key. It is not a customer-site provider key and must remain server-side.

## Current API surface

- `GET /organizations` — list organizations/workspaces for the authenticated user.
- `GET /sites` — list sites with explicit membership.
- `POST /pairings` — create a pending site and DNS TXT challenge.
- `POST /pairings/:pairingId/verify` — verify DNS ownership.
- `GET /sites/:siteId/capabilities` — currently reports no configured adapter and no capabilities.
- `GET /sites/:siteId/health` — currently reports registration/verification state, not live adapter health.

The API does not currently expose production adapter bootstrap, key activation, proof-of-possession, outbound signing or generic CRUD operations.

## Registry boundary

The browser registry in `js/site-registry.js` is a local scratchpad stored in the browser profile. It is not authenticated, private per user, synchronized or a verified ownership record. The Supabase API is a reference for the future authenticated registry, but the static dashboard does not call it yet.

## Account offboarding

Before deleting an Auth user through the Supabase Admin API, call `prepare_user_offboarding` with the user ID and an already-authorized replacement user ID. The function is restricted to `service_role`, verifies the replacement's required workspace/site administration membership, transfers creator references and owner roles transactionally, and records the transfer. Only after success should an operator delete the Auth user. Never remove the last workspace/site owner without a verified replacement.

## Validation warning

The repository includes static contract tests for migration expectations, but these do not execute PostgreSQL or validate RLS against a live Supabase project. Deploy first to a disposable project and test Auth, RLS, pairing concurrency, audit visibility and offboarding before considering production use.


For the broader hosted/self-hosted deployment model and custom provider boundaries, see [`../docs/deployment-modes.md`](../docs/deployment-modes.md).

## Client platform boundary

The optional Supabase control-plane reference is independent of client packaging. Initial client targets are web and Windows 10/11; Linux, macOS, Android and iOS are future targets. Clients authenticate through the selected dashboard server/control-plane integration and must never embed the Supabase service-role key. This folder is not a native-app backend SDK and does not couple all customer websites to Supabase.
