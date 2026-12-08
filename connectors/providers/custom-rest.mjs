import { createBackendConnector, pickAllowedFields, safeIdentifier } from "../core.mjs";

/** Fixed-origin REST driver. Write routes require explicit body field allowlists. */
export function createCustomRestConnector({ baseUrl, allowedHosts, token, routes, authorize, audit, fetchImpl = fetch }) {
  const base = new URL(baseUrl); const hostAllowlist = new Set((allowedHosts || []).map((host) => String(host).toLowerCase()));
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash || !hostAllowlist.has(base.hostname.toLowerCase())) throw new TypeError("baseUrl must be HTTPS and its hostname must be explicitly allowlisted");
  if (typeof token !== "string" || !token) throw new TypeError("server-side API token required");
  const operations = {};
  for (const [operation, config] of Object.entries(routes || {})) {
    if (!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9_]*)+$/.test(operation)) throw new TypeError("invalid_operation");
    if (!config || !["GET", "POST", "PUT", "PATCH", "DELETE"].includes(config.method)) throw new TypeError("invalid_route_method");
    const queryParams = config.queryParams || {}; if (!queryParams || typeof queryParams !== "object" || Array.isArray(queryParams)) throw new TypeError("invalid_query_mapping");
    for (const [inputKey, queryKey] of Object.entries(queryParams)) if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(inputKey) || typeof queryKey !== "string" || !/^[A-Za-z][A-Za-z0-9_.-]*$/.test(queryKey)) throw new TypeError("invalid_query_mapping");
    const writesBody = !["GET", "DELETE"].includes(config.method);
    if (!writesBody && config.bodyFields !== undefined) throw new TypeError("body_fields_not_supported_for_method");
    if (writesBody && (!Array.isArray(config.bodyFields) || config.bodyFields.length === 0)) throw new TypeError("write_route_requires_body_fields");
    const bodyFields = writesBody ? config.bodyFields.map(safeIdentifier) : [];
    const siteField = safeIdentifier(config.siteField || "site_id");
    const siteQueryParam = config.siteQueryParam || siteField;
    if (typeof siteQueryParam !== "string" || !/^[A-Za-z][A-Za-z0-9_.-]*$/.test(siteQueryParam)) throw new TypeError("invalid_site_query_parameter");
    if (writesBody && bodyFields.some((field) => field.toLowerCase() === siteField.toLowerCase())) throw new TypeError("site_scope_field_is_server_managed");
    if (!writesBody && (Object.keys(queryParams).some((key) => key.toLowerCase() === siteField.toLowerCase()) || Object.values(queryParams).some((key) => key.toLowerCase() === siteQueryParam.toLowerCase()))) throw new TypeError("site_scope_query_parameter_is_server_managed");
    if (typeof config.path !== "string" || !config.path.startsWith("/") || config.path.startsWith("//") || /[%?#\\\\]/.test(config.path) || config.path.split("/").some((part) => part === ".." || part === ".")) throw new TypeError("invalid_fixed_route");
    operations[operation] = { validate(input) {
      if (writesBody) {
        const userPayload = pickAllowedFields(input, bodyFields);
        if (!Object.keys(userPayload).length) throw new TypeError("empty_write");
      } else for (const key of Object.keys(input)) if (!Object.hasOwn(queryParams, key)) throw new TypeError(`query_parameter_not_allowed:${key}`);
    }, handler: async ({ input, site }) => {
      const basePath = base.pathname.replace(/\/$/, ""); const url = new URL(basePath + config.path, base.origin);
      if (url.origin !== base.origin || !url.pathname.startsWith(basePath + "/")) throw new TypeError("route_outside_base");
      if (!writesBody) {
        url.searchParams.set(siteQueryParam, site.id);
        for (const [inputKey, queryKey] of Object.entries(queryParams)) {
          const value = input[inputKey]; if (value === undefined || value === null) continue;
          if (!["string", "number", "boolean"].includes(typeof value)) throw new TypeError(`invalid_query_parameter:${inputKey}`);
          const text = String(value); if (text.length > 1024) throw new TypeError(`query_parameter_too_long:${inputKey}`); url.searchParams.set(queryKey, text);
        }
      }
      const body = writesBody ? { ...pickAllowedFields(input, bodyFields), [siteField]: site.id } : undefined;
      const response = await fetchImpl(url, { method: config.method, redirect: "error", headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json" }, ...(writesBody ? { body: JSON.stringify(body) } : {}) });
      if (!response.ok) { const error = new Error(`upstream_error_${response.status}`); error.status = 502; throw error; }
      if (response.status === 204) return null; return await response.json();
    }};
  }
  return createBackendConnector({ provider: "custom-rest", operations, authorize, audit });
}
