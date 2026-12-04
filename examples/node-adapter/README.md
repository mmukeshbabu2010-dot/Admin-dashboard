# Node adapter example

This is a framework-neutral, read-only example for the `capabilities` and `health` endpoints. It is not the production signed-adapter protocol and must not be extended with write operations until the dashboard's adapter handshake and authorization model are implemented.

`createDashboardAdapter` requires five injected functions:

- `authenticate(request)` — verify the dashboard session and return the authenticated actor.
- `resolveSite(user, siteId)` — enforce organization and site membership for this exact site.
- `authorize(user, site, operation)` — enforce the actor's role and the named operation capability. The handler calls it for both `capabilities.read` and `health.read` before returning data or dispatching work.
- `getCapabilities(site, user)` — return an allowlisted map of namespaced boolean capabilities.
- `dispatch(user, site, operation, request)` — perform the specifically authorized operation; do not implement a generic URL proxy.

The example returns generic errors and does not expose internal exception messages. Host the adapter behind HTTPS, add request rate limits and audit logging, and keep upstream credentials on the website owner's server.

Run the regression suite from the repository root with:

```sh
node --test tests/node-adapter.test.mjs tests/sdk.test.mjs
```
