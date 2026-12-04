# Backend provider drivers

Choose a backend independently for each website. The driver is installed in that website's server-side application and receives a server-created SDK client/binding. The dashboard browser never receives provider-admin credentials.

| Provider | Driver | Current scope |
|---|---|---|
| Supabase | `supabase.mjs` | Configured tables and explicit fields using a server-side Supabase JS client |
| Firebase | `firebase-admin.mjs` | Firestore collections using a server-side Firebase Admin instance |
| Cloudflare | `cloudflare-d1.mjs` | D1 database binding, prepared statements and configured identifiers |
| Custom | `custom-rest.mjs` | Fixed HTTPS origin and server-defined method/path map |
| Anything else | `../core.mjs` | Implement the common connector contract for the chosen backend SDK/API |

These are reference drivers, not hosted integrations or provider OAuth flows. The owner must supply SDK setup, resource mappings, authentication, authorization and secrets in their own server runtime. Cloudflare KV and R2 are not implemented in this version; add separate drivers behind the same contract if required.

See [`../../docs/website-integration.md`](../../docs/website-integration.md) for the integration guide.
