/**
 * Framework-neutral Node.js adapter example.
 * Mount behind HTTPS in the website owner's server application.
 * resolveSite enforces tenant/site membership; authorize enforces operation-level role/capability.
 */
const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store, max-age=0",
  "x-content-type-options": "nosniff",
};
function send(response, status, body) {
  response.writeHead(status, JSON_HEADERS);
  response.end(JSON.stringify(body));
}
function validCapabilities(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid capability response");
  const entries = Object.entries(value);
  if (entries.length > 100) throw new Error("Too many capabilities");
  for (const [key, enabled] of entries) {
    if (!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9_]*)+$/.test(key) || typeof enabled !== "boolean") {
      throw new Error("Invalid capability response");
    }
  }
  return Object.fromEntries(entries);
}
export function createDashboardAdapter({ authenticate, resolveSite, authorize, getCapabilities, dispatch }) {
  for (const [name, fn] of Object.entries({ authenticate, resolveSite, authorize, getCapabilities, dispatch })) {
    if (typeof fn !== "function") throw new TypeError(`${name} must be a function`);
  }
  return async function dashboardAdapter(request, response) {
    let url;
    try { url = new URL(request.url, "https://adapter.invalid"); }
    catch { send(response, 400, { error: "invalid_request" }); return; }
    const match = url.pathname.match(/^\/api\/v1\/sites\/([A-Za-z0-9_-]{1,128})\/(capabilities|health)$/);
    if (request.method !== "GET" || !match) {
      send(response, 404, { error: "not_found" });
      return;
    }
    try {
      const user = await authenticate(request);
      if (!user) { send(response, 401, { error: "unauthenticated" }); return; }
      const [, siteId, resource] = match;
      const site = await resolveSite(user, siteId);
      if (!site) { send(response, 404, { error: "site_not_found" }); return; }
      const operation = resource === "capabilities" ? "capabilities.read" : "health.read";
      if (!await authorize(user, site, operation)) { send(response, 403, { error: "forbidden" }); return; }
      if (resource === "capabilities") {
        const capabilities = validCapabilities(await getCapabilities(site, user));
        send(response, 200, { apiVersion: "1", siteId, connected: true, capabilities });
        return;
      }
      const health = await dispatch(user, site, operation, request);
      send(response, 200, health && typeof health === "object" ? health : { status: "unknown" });
    } catch (error) {
      send(response, 500, { error: "adapter_error" });
    }
  };
}
