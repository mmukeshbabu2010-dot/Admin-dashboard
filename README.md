# Universal Admin Dashboard

A standalone, reusable administration platform. Website owners independently integrate an adapter into their own website's server-side codebase; the dashboard is not injected into customer websites.

## Current state

The repository contains a static dashboard preview, a browser-local website registry, a same-origin SDK client, a framework-neutral Node adapter example, and an initial Supabase control-plane backend.

**Backend foundation included:**
- Supabase schema for organizations, memberships, sites, site memberships, pairing challenges and audit records.
- Row-level security for scoped reads; direct client mutations are revoked.
- New-user workspace bootstrap.
- Authenticated Edge Function for workspace/site listing and DNS TXT domain verification.
- Opaque site IDs and per-request organization/site membership checks.

**Not implemented yet:**
- The static UI is not connected to Supabase Auth or the Edge Function.
- Browser website entries are preview-only local metadata, not cloud registrations.
- DNS verification proves domain control, not adapter installation.
- Signed adapter handshake, encrypted adapter credentials, upstream request protocol and live CMS/commerce/deployment modules are not implemented.
- Capabilities intentionally return an empty map; no live write operations are exposed.

## Architecture

```text
Dashboard UI (standalone)
  | Supabase Auth access token
  v
Supabase Edge Function (identity + membership checks)
  | service-role operations after authorization
  v
Postgres (RLS, tenant/site memberships, audit records)

Future, not yet enabled:
Edge Function -> authenticated adapter protocol -> owner's website services
```

## Run the preview

Open `index.html` through a local static server. Demo mode is enabled by default and uses sample data. Do not use demo mode for live administration.

## Run regression tests

With Node.js 18 or newer, run `node --test tests/node-adapter.test.mjs tests/sdk.test.mjs`.

## Configure the backend

See [`supabase/README.md`](supabase/README.md) for Supabase setup, migration and Edge Function deployment. Never commit the service-role key. Configure an explicit dashboard origin allowlist before browser integration.

## Integration docs

- [`docs/website-integration.md`](docs/website-integration.md)
- [`docs/security-model.md`](docs/security-model.md)
- [`supabase/README.md`](supabase/README.md)

## Security status

The Supabase backend is a foundation that requires deployment and independent security testing. The static demo remains separate. Do not connect production write-capable adapters until the signed adapter protocol, rate limits, full authorization tests and operational monitoring are complete.
