# Backend Provider Drivers

Choose a backend independently for each website. A driver is installed and configured in that website's trusted server-side application. It receives a server-created SDK client or binding. The dashboard browser must never receive provider-admin credentials.

| Provider | Driver | Implemented scope |
|---|---|---|
| Supabase | `supabase.mjs` | Configured Postgres tables and explicit fields using a server-side Supabase JS client |
| Firebase | `firebase-admin.mjs` | Configured Firestore collections/fields using Firebase Admin |
| Cloudflare | `cloudflare-d1.mjs` | D1 database binding, configured identifiers and prepared statements |
| Custom REST | `custom-rest.mjs` | Fixed HTTPS origin, allowlisted host/routes and server-defined request map |
| Other/self-hosted | `../core.mjs` | Implement the common contract for the selected backend SDK/API |

## Common contract

`createBackendConnector` requires a provider ID, explicit operation map and authorization callback. It exposes provider/version metadata, the registered capability names, `supports(operation)` and `execute({ actor, site, operation, input })`.

Execution requires an authenticated actor and resolved site, rejects unregistered operations, checks authorization before validating/dispatching the input, bounds JSON input and emits audit metadata. A committed provider operation followed by an audit failure is reported distinctly; callers must not automatically retry it.

## Security boundaries

- Create provider SDK clients/bindings in the website owner's server runtime.
- Use explicit table/collection/field/writable-field/operation maps.
- Enforce real actor membership and exact operation permissions on every request.
- Keep provider credentials in the website owner's secret manager.
- Use prepared statements for SQL values and validated configured identifiers for SQL names.
- Custom REST must use a fixed configured HTTPS origin and route map. It is not an arbitrary URL proxy.

These are reference drivers, not hosted integrations, provider OAuth flows or one-click setup. They do not implement every product from each provider. Cloudflare KV/R2 and additional services require separate drivers.

See [`../../docs/website-integration.md`](../../docs/website-integration.md) for the integration architecture and [`../../docs/security-model.md`](../../docs/security-model.md) for production requirements.

## Client platform boundary

Provider drivers are server-side modules and independent of client platform. The current client targets are web and Windows 10/11; Linux, macOS, Android and iOS are future targets. Every client calls the authenticated dashboard API. Never bundle provider admin credentials or connect a desktop/mobile client directly to a customer's database.

## Required per-site data partition

Each Supabase, Firebase and D1 resource configuration must set siteField to the column/property that stores the trusted site ID (for example, site_id). The field is automatically included in projections, filtered on reads and writes, and injected on create. It is excluded from writable fields so clients cannot move records between sites. Existing tables/collections must be migrated and backfilled before enabling these drivers. Do not use these shared-database drivers without a real site partition field.

Custom REST routes using POST, PUT or PATCH must declare bodyFields with the exact allowed upstream fields. Unknown fields are rejected. Never allow privilege fields unless the product explicitly requires them and the server separately authorizes the operation.


## Deployment and identity ownership

A provider driver is configured by the owner of the website or by the operator of a self-hosted dashboard installation. It must not assume that every customer uses the maintainer's database or identity provider.

- Hosted dashboard identity and customer website data are separate concerns.
- A self-hosted installation supplies its own database, auth provider and server-side provider credentials.
- The website adapter must derive the trusted actor and site from verified server-side context. Never accept a tenant, user, role or site identity as authoritative merely because the browser submitted it.
- Portfolio, e-commerce, blog and custom presets are presentation choices; actual operations remain explicit and capability-limited.
- Separate websites require separate site-scoped authorization and data partitions even when they share one provider project/database.

The first-run onboarding, deployment choice and website switcher are planned UI features; they do not change this server-side trust contract.
