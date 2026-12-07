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
