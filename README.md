# Universal Admin Dashboard

A standalone, reusable website administration platform. Website owners independently connect their own website backends. The dashboard is not injected automatically into customer websites.

## Core principle: Bring Your Own Backend (BYOB)

**There is no mandatory database or backend provider.** Each website connection can use its own backend and connector. One owner may manage a Supabase-backed store, a Firebase-backed app and a Cloudflare Workers site from the same dashboard, provided each site has a compatible server-side adapter.

```text
Standalone Dashboard
  | provider-neutral dashboard API / capability contract
  +---- Site A adapter -> owner's Supabase project
  +---- Site B adapter -> owner's Firebase project
  +---- Site C adapter -> owner's Cloudflare Worker (D1 / KV / R2 bindings)
  +---- Site D adapter -> owner's custom or self-hosted API

Each adapter authenticates the actor, checks site permissions and exposes only configured operations.
```

The dashboard does not need to own or migrate the customer's database. Provider SDKs, service credentials and privileged keys stay on the website owner's server. The browser never receives a service-role key, Firebase Admin credential, Cloudflare API token or generic upstream URL.

## Provider connector foundation in this branch

- `connectors/core.mjs` — provider-neutral operation/capability contract, actor/site scope, authorization hook, input limits and audit hook.
- `connectors/providers/supabase.mjs` — server-side Supabase JS driver with explicit table, field and writable-field maps.
- `connectors/providers/firebase-admin.mjs` — server-side Firestore Admin driver with explicit collection and field maps.
- `connectors/providers/cloudflare-d1.mjs` — Cloudflare Workers D1 driver using prepared statements and configured SQL identifiers.
- `connectors/providers/custom-rest.mjs` — fixed-origin HTTPS REST driver with server-configured routes; it is not an arbitrary URL proxy.
- `examples/node-adapter/handler.mjs` — existing read-only HTTP adapter example for health and capabilities.

These are **server-side integration building blocks**, not one-click provider integrations. A website owner/developer must configure the provider's server SDK/binding, resource mapping, authentication and authorization in their own backend. The dashboard UI's provider-connection wizard and full operation transport are not yet wired.

## Provider choice is per website

The provider is selected for each website connection, not once for the entire dashboard. Supported reference drivers currently included: Supabase, Firebase Admin/Firestore, Cloudflare D1 and custom REST. Cloudflare KV/R2, other databases, CMSs, serverless platforms and self-hosted APIs can be added behind the same connector contract; they are not falsely advertised as finished drivers here.

## Authentication and control plane

The identity system is a separate concern from a website's data backend. A production deployment may use an identity provider chosen by the dashboard operator, delegate authentication to each site's existing backend, or use a self-hosted identity service. The included `supabase/` schema and Edge Function are an **optional Supabase reference control-plane implementation**, not a dependency of the provider connector layer and not a requirement for customer websites.

## Current state and limitations

- The dashboard remains a static preview with a browser-local website registry.
- Provider connector modules and tests exist, but the static UI does not yet let users configure or save provider connections.
- The connector modules must be mounted behind the website owner's authenticated server adapter; they must not be imported into browser code.
- The Node HTTP adapter example currently exposes read-only health/capabilities only. A signed pairing/transport protocol is still required before remote writes are enabled.
- No production provider credentials are stored by this repository. No real customer backend has been connected or tested.
- The optional Supabase control plane is not deployed or connected to the static UI.

## Run locally and test

Serve `index.html` using a local static server. Demo mode is for interface exploration only.

With Node.js 18 or newer:

```sh
npm test
npm run check
```

## Documentation

- [`docs/website-integration.md`](docs/website-integration.md) — BYOB architecture and per-site setup.
- [`docs/security-model.md`](docs/security-model.md) — trust boundaries and required controls.
- [`connectors/providers/README.md`](connectors/providers/README.md) — provider drivers and examples.
- [`supabase/README.md`](supabase/README.md) — optional Supabase control-plane reference.

Never commit service keys or provider credentials. Do not expose write-capable operations until authentication, site authorization, signed adapter transport, audit logging and integration tests are in place.
**Project handoff:** Read [`AGENTS.md`](AGENTS.md) before contributing and [`docs/PRODUCT_PLAN.md`](docs/PRODUCT_PLAN.md) for the canonical vision, roadmap and implementation status.
