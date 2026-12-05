/**
 * Framework-neutral Node.js adapter example.
 * Mount behind HTTPS in the website owner's server application.
 * verifyRequest validates the signed dashboard envelope and replay nonce.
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
export function createDashboardAdapter({ verifyRequest, resolveSite, authorize, getCapabilities, dispatch }) {
  for (const [name, fn] of Object.entries({ verifyRequest, resolveSite, authorize, getCapabilities, dispatch })) {
    if (typeof fn !== "function") throw new TypeError(`${name} must be a function`);
  }
  return async function dashboardAdapter(request, response) {
    let url;
    if (typeof request.url !== "string" || !request.url.startsWith("/") || request.url.startsWith("//") ||
        (request.headers && (request.headers["transfer-encoding"] ||
          (request.headers["content-length"] && request.headers["content-length"] !== "0")))) {
      send(response, 400, { error: "invalid_request" });
      return;
    }
    try { url = new URL(request.url, "https://adapter.invalid"); }
    catch { send(response, 400, { error: "invalid_request" }); return; }
    if (url.origin !== "https://adapter.invalid" || url.pathname + url.search !== request.url) {
      send(response, 400, { error: "invalid_request" });
      return;
    }
    const match = url.pathname.match(/^\/api\/v1\/sites\/([A-Za-z0-9_-]{1,128})\/(capabilities|health)$/);
    if (request.method !== "GET" || !match) {
      send(response, 404, { error: "not_found" });
      return;
    }
    try {
      const [, siteId, resource] = match;
      const verified = await verifyRequest(request, {
        siteId,
        method: request.method,
        path: url.pathname + url.search,
        body: new Uint8Array(),
      });
      if (!verified || verified.siteId !== siteId || typeof verified.actorId !== "string" ||
          !/^[A-Za-z0-9._:@-]{1,128}$/.test(verified.actorId)) {
        send(response, 401, { error: "unauthenticated" });
        return;
      }
      const actor = { id: verified.actorId };
      const site = await resolveSite(actor, siteId);
      if (!site) { send(response, 404, { error: "site_not_found" }); return; }
      const operation = resource === "capabilities" ? "capabilities.read" : "health.read";
      if (!await authorize(actor, site, operation)) { send(response, 403, { error: "forbidden" }); return; }
      if (resource === "capabilities") {
        const capabilities = validCapabilities(await getCapabilities(site, actor));
        send(response, 200, { apiVersion: "1", siteId, connected: true, capabilities });
        return;
      }
      const health = await dispatch(actor, site, operation, request);
      send(response, 200, health && typeof health === "object" ? health : { status: "unknown" });
    } catch (error) {
      if (error && error.status === 401) { send(response, 401, { error: "unauthenticated" }); return; }
      if (error && error.status === 503) { send(response, 503, { error: "temporarily_unavailable" }); return; }
      send(response, 500, { error: "adapter_error" });
    }
  };
}
