# Node adapter example

This example shows the integration boundary, not a ready-to-deploy backend. Mount `createDashboardAdapter` in your existing Node server and inject real implementations for authentication, tenant/site authorization, capability discovery and health checks.

The sample intentionally supports only `GET /api/v1/sites/:siteId/capabilities` and `GET /api/v1/sites/:siteId/health`. It does not implement content writes, commerce operations, persistence, pairing or provider credentials. Add each operation explicitly after validating its request schema and enforcing the relevant capability and role on the server.

Never expose this handler without HTTPS, real authentication, CSRF protection where applicable, rate limiting, audit logging and tenant isolation. The placeholder `dispatch` function must not forward arbitrary URLs or accept arbitrary operation names.
