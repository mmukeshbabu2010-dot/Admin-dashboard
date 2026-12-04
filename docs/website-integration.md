# Website Integration Guide

The dashboard is a separate application. A website owner independently installs and configures an adapter in the website's own server-side codebase. This project does not inject dashboard code into customer websites.

## Architecture

```text
Dashboard UI (standalone)
  | Supabase Auth access token
  v
Supabase Edge Function
  | verify identity + organization/site membership
  v
Postgres (RLS, site registry, audit records)

Future: Edge Function -> signed adapter protocol -> website owner's services
```

The browser must never call an arbitrary host supplied by a user. A registered `siteId` is opaque; the server maps it to a configured adapter. A URL, category, repository name or successful DNS challenge is not proof that an adapter is installed.

## Backend currently implemented

Deploy the migration and `dashboard-api` Edge Function using [`../supabase/README.md`](../supabase/README.md).

| Method | Route | Status |
|---|---|---|
| `GET` | `/organizations` | Implemented: list workspaces for the signed-in user |
| `GET` | `/sites` | Implemented: list sites for the signed-in user |
| `POST` | `/pairings` | Implemented: create pending site + DNS TXT challenge |
| `POST` | `/pairings/:pairingId/verify` | Implemented: verify DNS TXT ownership |
| `GET` | `/sites/:siteId/capabilities` | Implemented: returns empty capabilities until adapter handshake exists |
| `GET` | `/sites/:siteId/health` | Implemented: returns registration/connection state only |
| `GET` | `/sites/:siteId/pages` | Not implemented |
| `PATCH` | `/sites/:siteId/pages/:pageId` | Not implemented |
| `GET` | `/sites/:siteId/orders` | Not implemented |
| `POST` | `/sites/:siteId/publish` | Not implemented |

All routes require `Authorization: Bearer <Supabase access token>`. The function verifies the token and checks organization and site membership before using its service-role database client.

## Domain pairing

1. Create a Supabase Auth account. A starter workspace is created by the database trigger.
2. Call `GET /organizations` to obtain the workspace ID.
3. Call `POST /pairings` with `{ "organizationId": "...", "name": "My site", "url": "https://example.com" }`.
4. Add the returned TXT record at `_admin-dashboard-challenge.example.com` exactly as returned.
5. Call `POST /pairings/:pairingId/verify` after DNS propagation.

The challenge expires after 15 minutes. Only public HTTPS domains are accepted. DNS verification proves control of the DNS zone; it does not verify adapter installation or enable editing.

## Adapter contract (future)

A production adapter protocol still needs to be designed and implemented. It must include:

- A one-time, authenticated pairing/handshake after DNS verification.
- Per-site adapter credentials generated server-side and stored in a secrets vault.
- Request signing, timestamps/nonces, replay protection and key rotation.
- An operation allowlist with per-site capability checks and role checks.
- Bounded request sizes/timeouts, idempotency keys and audit events.
- No browser-supplied upstream URLs and no generic HTTP proxy.

The current `examples/node-adapter/handler.mjs` is a framework-neutral example for the two read-only adapter endpoints (`capabilities` and `health`). It is not yet the signed production protocol and must not be used to expose write operations.

## Capability naming

Use stable namespaced keys such as `pages.read`, `pages.update`, `media.upload`, `products.update`, `orders.read`, `orders.refund`, `analytics.read` and `deployments.publish`. Advertise only capabilities the adapter genuinely supports. The server must enforce each operation; a UI flag is never authorization.

## Current UI limitation

The static dashboard preview is not yet wired to Supabase Auth or the Edge Function. Its website list is stored in the current browser only. Use the backend API directly for backend testing; do not mistake a local preview entry or verified DNS record for a connected, manageable website.
