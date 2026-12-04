/**
 * Framework-neutral Node.js adapter handler example.
 * Mount this handler behind HTTPS in the website owner's server application.
 * All security-sensitive dependencies are injected by the host application.
 */
export function createDashboardAdapter({ authenticate, resolveSite, getCapabilities, dispatch }) {
  for (const [name, fn] of Object.entries({ authenticate, resolveSite, getCapabilities, dispatch })) {
    if (typeof fn !== "function") throw new TypeError(`${name} must be a function`);
  }

  return async function dashboardAdapter(request, response) {
    const url = new URL(request.url, "https://adapter.invalid");
    if (request.method !== "GET" || !/^\/api\/v1\/sites\/[A-Za-z0-9_-]{1,128}\/(capabilities|health)$/.test(url.pathname)) {
      response.writeHead(404, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "not_found" }));
      return;
    }

    try {
      const user = await authenticate(request);
      if (!user) {
        response.writeHead(401, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: "unauthenticated" }));
        return;
      }

      const match = url.pathname.match(/^\/api\/v1\/sites\/([A-Za-z0-9_-]{1,128})\/(capabilities|health)$/);
      const siteId = match[1];
      const resource = match[2];
      // resolveSite MUST enforce tenant membership and access for this user.
      const site = await resolveSite(user, siteId);
      if (!site) {
        response.writeHead(404, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: "site_not_found" }));
        return;
      }

      const payload = resource === "capabilities"
        ? { apiVersion: "1", siteId, connected: true, capabilities: await getCapabilities(site) }
        : await dispatch(site, "health.read", request);
      response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      response.end(JSON.stringify(payload));
    } catch (error) {
      // Log a correlation ID and safe metadata server-side; never return secrets.
      response.writeHead(500, { "content-type": "application/json", "cache-control": "no-store" });
      response.end(JSON.stringify({ error: "adapter_error" }));
    }
  };
}
