import { createBackendConnector, pickAllowedFields, safeIdentifier } from "../core.mjs";

/** Cloudflare D1 driver. Every resource uses a server-managed site scope column (site_id by default). */
export function createCloudflareD1Connector({ database, resources, authorize, audit }) {
  if (!database || typeof database.prepare !== "function") throw new TypeError("A Cloudflare D1 binding is required");
  const operations = {};
  for (const [resourceName, config] of Object.entries(resources || {})) {
    const table = safeIdentifier(config.table); const idField = safeIdentifier(config.idField || "id");
    const siteField = safeIdentifier(config.siteField || "site_id");
    const fields = (config.fields || []).map(safeIdentifier); const writable = (config.writableFields || []).map(safeIdentifier);
    if (writable.some((field) => field.toLowerCase() === siteField.toLowerCase())) throw new TypeError("site_scope_field_is_reserved");
    if (!fields.includes(siteField)) throw new TypeError(`site_scope_field_must_be_selected:${siteField}`);
    const allowed = new Set(config.operations || ["list", "get"]); const quote = (v) => `"${safeIdentifier(v)}"`;
    const columns = fields.map(quote).join(", "); const scope = quote(siteField);
    if (allowed.has("list")) operations[`${resourceName}.list`] = async ({ input, site }) => {
      const limit = Math.max(1, Math.min(Number.isInteger(input.limit) ? input.limit : 50, 100));
      const result = await database.prepare(`SELECT ${columns} FROM ${quote(table)} WHERE ${scope} = ? LIMIT ?`).bind(site.id, limit).all(); return result.results || [];
    };
    if (allowed.has("get")) operations[`${resourceName}.get`] = async ({ input, site }) => {
      if (typeof input.id !== "string" || !input.id || input.id.length > 200) throw new TypeError("invalid_id");
      return await database.prepare(`SELECT ${columns} FROM ${quote(table)} WHERE ${scope} = ? AND ${quote(idField)} = ? LIMIT 1`).bind(site.id, input.id).first();
    };
    if (allowed.has("create")) operations[`${resourceName}.create`] = async ({ input, site }) => {
      const userPayload = pickAllowedFields(input, writable);
      if (!Object.keys(userPayload).length) throw new TypeError("empty_write");
      const payload = { ...userPayload, [siteField]: site.id }; const keys = Object.keys(payload);
      const sql = `INSERT INTO ${quote(table)} (${keys.map(quote).join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`;
      const result = await database.prepare(sql).bind(...keys.map((k) => payload[k])).run(); return { success: result.success, meta: result.meta };
    };
    if (allowed.has("update")) operations[`${resourceName}.update`] = async ({ input, site }) => {
      if (typeof input.id !== "string" || !input.id || input.id.length > 200) throw new TypeError("invalid_id");
      const payload = pickAllowedFields(Object.fromEntries(Object.entries(input).filter(([k]) => k !== "id")), writable); const keys = Object.keys(payload);
      if (!keys.length) throw new TypeError("empty_write");
      const sql = `UPDATE ${quote(table)} SET ${keys.map((k) => `${quote(k)} = ?`).join(", ")} WHERE ${scope} = ? AND ${quote(idField)} = ?`;
      const result = await database.prepare(sql).bind(...keys.map((k) => payload[k]), site.id, input.id).run(); return { success: result.success, meta: result.meta };
    };
    if (allowed.has("delete")) operations[`${resourceName}.delete`] = async ({ input, site }) => {
      if (typeof input.id !== "string" || !input.id || input.id.length > 200) throw new TypeError("invalid_id");
      const result = await database.prepare(`DELETE FROM ${quote(table)} WHERE ${scope} = ? AND ${quote(idField)} = ?`).bind(site.id, input.id).run(); return { success: result.success, meta: result.meta };
    };
    for (const name of Object.keys(operations).filter((key) => key.startsWith(`${resourceName}.`))) {
      const handler = operations[name]; operations[name] = { handler, validate(input) {
        const action = name.slice(resourceName.length + 1);
        if (Object.hasOwn(input, siteField)) throw new TypeError("site_scope_is_server_managed");
        if (action === "list" && Object.keys(input).some((k) => k !== "limit")) throw new TypeError("unsupported_filter");
        if ((action === "get" || action === "delete") && Object.keys(input).some((k) => k !== "id")) throw new TypeError("unexpected_input");
        if (action === "update" && Object.keys(input).some((k) => k !== "id" && !writable.includes(k))) throw new TypeError("field_not_allowed");
        if (action === "create") pickAllowedFields(input, writable);
      }};
    }
  }
  return createBackendConnector({ provider: "cloudflare-d1", operations, authorize, audit });
}
