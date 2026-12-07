import { createBackendConnector } from "../core.mjs";

/** Fixed-origin custom REST driver. Base URL and routes are trusted server config, never request input. */
export function createCustomRestConnector({ baseUrl, allowedHosts, token, routes, authorize, audit, fetchImpl = fetch }) {
  const base = new URL(baseUrl);
  const hostAllowlist = new Set((allowedHosts || []).map((host) => String(host).toLowerCase()));
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash || !hostAllowlist.has(base.hostname.toLowerCase())) {
    throw new TypeError("baseUrl must be HTTPS and its hostname must be explicitly allowlisted");
  }
  if (typeof token !== "string" || !token) throw new TypeError("server-side API token required");
  const operations = {};
  for (const [operation, config] of Object.entries(routes || {})) {
    if (!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9_]*)+$/.test(operation)) throw new TypeError("invalid_operation");
    if (!config || !["GET", "POST", "PUT", "PATCH", "DELETE"].includes(config.method)) throw new TypeError("invalid_route_method");
    const queryParams = config.queryParams || {};
    if (!queryParams || typeof queryParams !== "object" || Array.isArray(queryParams)) throw new TypeError("invalid_query_mapping");
    for (const [inputKey, queryKey] of Object.entries(queryParams)) {
      if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(inputKey) || typeof queryKey !== "string" || !/^[A-Za-z][A-Za-z0-9_.-]*$/.test(queryKey)) throw new TypeError("invalid_query_mapping");
    }
    const isWrite = ["POST", "PUT", "PATCH"].includes(config.method);
    const bodyFields = config.bodyFields;
    if (isWrite && (!Array.isArray(bodyFields) || !bodyFields.length || bodyFields.some((field) => typeof field !== "string" || !/^[A-Za-z][A-Za-z0-9_]*$/.test(field)))) {
      throw new TypeError("write_route_requires_body_fields_allowlist");
    }
    if (!isWrite && (config.body !== undefined || bodyFields !== undefined)) throw new TypeError("body_not_supported_for_method");
    if (typeof config.path !== "string" || !config.path.startsWith("/") || config.path.startsWith("//") || /[%?#\\]/.test(config.path) || config.path.split("/").some((part) => part === ".." || part === ".")) throw new TypeError("invalid_fixed_route");
    const handler = async ({ input }) => {
      const basePath = base.pathname.replace(/\/$/, "");
      const url = new URL(basePath + config.path, base.origin);
      if (url.origin !== base.origin || !url.pathname.startsWith(basePath + "/")) throw new TypeError("route_outside_base");
      if (config.method === "GET" || config.method === "DELETE") {
        for (const key of Object.keys(input)) {
          if (!Object.prototype.hasOwnProperty.call(queryParams, key)) throw new TypeError(`query_parameter_not_allowed:${key}`);
        }
        for (const [inputKey, queryKey] of Object.entries(queryParams)) {
          const value = input[inputKey];
          if (value === undefined || value === null) continue;
          if (!["string", "number", "boolean"].includes(typeof value)) throw new TypeError(`invalid_query_parameter:${inputKey}`);
          const text = String(value);
          if (text.length > 1024) throw new TypeError(`query_parameter_too_long:${inputKey}`);
          url.searchParams.set(queryKey, text);
        }
      }
      let body;
      if (isWrite) {
        const allowed = new Set(bodyFields);
        for (const key of Object.keys(input)) if (!allowed.has(key)) throw new TypeError(`body_field_not_allowed:${key}`);
        body = Object.fromEntries(Object.entries(input).filter(([key, value]) => allowed.has(key) && value !== undefined));
      }
      const response = await fetchImpl(url, {
        method: config.method,
        redirect: "error",
        headers: { "authorization": `Bearer ${token}`, "content-type": "application/json", "accept": "application/json" },
        ...(isWrite ? { body: JSON.stringify(body) } : {}),
      });
      if (!response.ok) { const error = new Error(`upstream_error_${response.status}`); error.status = 502; throw error; }
      if (response.status === 204) return null;
      return await response.json();
    };
    operations[operation] = isWrite ? { handler, validate(input) { for (const key of Object.keys(input)) if (!bodyFields.includes(key)) throw new TypeError(`body_field_not_allowed:${key}`); } } : handler;
  }
  return createBackendConnector({ provider: "custom-rest", operations, authorize, audit });
}
