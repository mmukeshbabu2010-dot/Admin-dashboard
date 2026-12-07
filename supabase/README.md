# Optional Supabase Control-Plane Reference

This folder contains one optional implementation for **dashboard identity and workspace/site metadata**. It is not a mandatory backend for the Universal Admin Dashboard and is not the data backend for every customer website. A customer site may independently use Supabase, Firebase, Cloudflare or a custom/self-hosted backend.

**Status:** the reference now includes a cookie-backed Supabase Auth session lifecycle and browser CSRF protection. It has not been deployed/tested against a live Supabase project. The static dashboard can call the auth routes when configured, but the API still does not provision adapter keys or connect generic live site CRUD operations.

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
3. Configure the exact allowed dashboard origin (origin only; no path or trailing slash), a strong server-only CSRF signing secret, and the cookie policy:

   ```sh
   supabase secrets set DASHBOARD_ALLOWED_ORIGINS="https://your-dashboard.example"
   supabase secrets set DASHBOARD_SESSION_SECRET="$(openssl rand -hex 32)"
   supabase secrets set DASHBOARD_COOKIE_SAME_SITE="None"
   ```

   Keep the generated session secret in the Supabase secret store only. Do not commit it or place it in dashboard configuration. Use `DASHBOARD_COOKIE_SAME_SITE=Lax` when the dashboard and API are served from the same site. For cross-site requests use `None`; the implementation adds `Secure; Partitioned` (CHIPS) automatically. Partitioned-cookie support varies by browser, so a same-site deployment remains the reliable cross-browser option.
4. Deploy the function: `supabase functions deploy dashboard-api`.
5. Configure Supabase Auth email/password settings and the project's allowed sign-in policies. Existing Supabase Auth users can sign in; this reference does not add a public sign-up route. Password validation and Auth-level sign-in rate limits are handled by Supabase Auth.
6. Configure `js/config.js` with the function URL, exact allowed hostname, and cookie credentials:

   ```js
   api: {
     baseUrl: "https://YOUR_PROJECT_REF.supabase.co/functions/v1/dashboard-api",
     allowedHosts: ["YOUR_PROJECT_REF.supabase.co"],
     auth: { type: "cookie", credentials: "include" }
   }
   ```

   Replace the example project reference and origin with the values for your own deployment. The Supabase project URL and publishable/anon key are not service secrets, but the service-role key and `DASHBOARD_SESSION_SECRET` must never reach the browser.
7. Deploy the dashboard with a CSP `connect-src` that permits the exact Supabase project origin. The browser uses credentialed fetch requests and never reads the `Set-Cookie` response header.

Never commit or expose the service-role key or `DASHBOARD_SESSION_SECRET`. They are server-only. `verify_jwt = false` is required so the unauthenticated login route can reach the function; this makes the function publicly reachable at the gateway. The handler therefore authenticates every route except login and OPTIONS itself, validates the exact browser Origin, and requires a session-bound CSRF token for every POST route. Do not add an unprotected route without an explicit review.

## Cookie session API

- `POST /auth/login` — validates email/password with Supabase Auth and sets host-only `Secure; HttpOnly; SameSite` access and refresh cookies. Credentials are sent only over HTTPS and are not returned in the response body.
- `GET /auth/session` — validates the access cookie, rotates the session with the refresh cookie when needed, and returns a session-bound CSRF token in the response body/header. The access cookie follows the Supabase access-token expiry (capped at 24 hours); the refresh cookie has a 30-day rolling browser lifetime and is renewed when the session refreshes.
- `POST /auth/logout` — requires the CSRF token, revokes only the current Supabase session (`local` scope), and expires both cookies. An already-issued access JWT remains valid until its configured expiry; the revoked refresh token cannot mint another session.
- Every other API route requires a valid cookie session. Every POST route requires an exact allowlisted Origin and a valid HMAC-bound `X-CSRF-Token`.
- Cookies are host-only `__Host-` cookies with `Path=/`; no `Domain` attribute is set. The default `SameSite=Lax` is for first-party/same-site deployments. Cross-site deployments must opt into `SameSite=None; Secure; Partitioned` (CHIPS).

### Browser privacy limitation

When the dashboard and Supabase API are on different sites (for example, a GitHub Pages origin calling a `*.supabase.co` API), the cookies are third-party cookies. Unpartitioned third-party cookies are blocked by many browsers and privacy settings. For cross-site deployments this reference uses `SameSite=None; Secure; Partitioned` (CHIPS), which isolates cookie state per top-level site but is not supported uniformly. The login flow immediately verifies that the browser retained the cookies and shows an actionable error if it did not. Logout expires only the two dashboard cookies instead of sending broad `Clear-Site-Data: "cookies"`, which could clear unrelated sessions on the shared Supabase origin. For dependable cross-browser production sign-in, serve the dashboard and API under the same registrable site (for example, an app domain and an API subdomain) or put the API behind a same-origin backend-for-frontend. Use `SameSite=Lax` for a same-site deployment.

## Current API surface

- `GET /organizations` — list organizations/workspaces for the authenticated user.
- `GET /sites` — list sites with explicit membership.
- `POST /pairings` — create a pending site and DNS TXT challenge.
- `POST /pairings/:pairingId/verify` — verify DNS ownership.
- `GET /sites/:siteId/capabilities` — currently reports no configured adapter and no capabilities.
- `GET /sites/:siteId/health` — currently reports registration/verification state, not live adapter health.

The API does not currently expose production adapter bootstrap, key activation, proof-of-possession, outbound signing or generic CRUD operations. The cookie-authenticated control-plane API is not a generic content-management API.

## Registry boundary

The browser registry in `js/site-registry.js` is a local scratchpad stored in the browser profile. It is not authenticated, private per user, synchronized or a verified ownership record. The Supabase API is a reference for the future authenticated registry, but the static dashboard does not call it yet.

## Account offboarding

Before deleting an Auth user through the Supabase Admin API, call `prepare_user_offboarding` with the user ID and an already-authorized replacement user ID. The function is restricted to `service_role`, verifies the replacement's required workspace/site administration membership, transfers creator references and owner roles transactionally, and records the transfer. Only after success should an operator delete the Auth user. Never remove the last workspace/site owner without a verified replacement.

## Validation warning

The repository includes static contract tests for migration expectations, but these do not execute PostgreSQL or validate RLS against a live Supabase project. Deploy first to a disposable project and test Auth, RLS, pairing concurrency, audit visibility and offboarding before considering production use.


For the broader hosted/self-hosted deployment model and custom provider boundaries, see [`../docs/deployment-modes.md`](../docs/deployment-modes.md).

## Client platform boundary

The optional Supabase control-plane reference is independent of client packaging. Initial client targets are web and Windows 10/11; Linux, macOS, Android and iOS are future targets. Clients authenticate through the selected dashboard server/control-plane integration and must never embed the Supabase service-role key. This folder is not a native-app backend SDK and does not couple all customer websites to Supabase.

The Deno import map and lockfile for the Edge Function live in `supabase/functions/deno.json` and `supabase/functions/deno.lock`. Validate the function with `deno check --config supabase/functions/deno.json supabase/functions/dashboard-api/index.ts` and `deno lint --config supabase/functions/deno.json supabase/functions/dashboard-api/index.ts supabase/functions/_shared/session-cookies.mjs` before deployment. The repository includes static contract tests for migration expectations, but these do not execute PostgreSQL or validate RLS against a live Supabase project. Deploy first to a disposable project and test Auth, RLS, pairing concurrency, audit visibility and offboarding before considering production use.


## Hosted versus self-hosted product boundary

This Supabase project is an optional reference for the **managed dashboard control plane**. It must not become a hidden dependency for people who download or fork the dashboard.

- In a managed hosted offering, the product operator may run this control plane and provide configured Google/email sign-in, private workspaces and website registry records.
- In a self-hosted deployment, the operator must configure their own Supabase project (or another supported auth/control-plane implementation), database, allowed origins and server-only secrets. Do not point a self-hosted installation at the maintainer's project or reuse its session secret/service-role key.
- The customer's website content database remains independent. This optional control plane stores identity/workspace/site/connection metadata; it is not a universal customer content database.
- Authentication establishes the user's identity. Workspace/site membership, ownership verification, adapter pairing and operation authorization remain separate server-side checks.
- A future welcome screen, consent gate, hosted/self-hosted choice, one-time first-login setup and website switcher are product requirements only; this reference does not yet implement those UI flows.
- If hosted credits, quotas or paid plans are introduced later, their metering, consent, retention and billing rules require a separate design. No pricing or credit model is defined here.
