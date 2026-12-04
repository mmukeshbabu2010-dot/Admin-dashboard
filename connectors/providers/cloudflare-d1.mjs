import { createBackendConnector, pickAllowedFields, safeIdentifier } from "../core.mjs";

/** Cloudflare Workers D1 driver. Supply an environment D1 binding and explicit SQL identifier/field maps. */
export function createCloudflareD1Connector({ database, resources, authorize, audit }) {
  if (!database || typeof database.prepare !== "function") throw new TypeError("A Cloudflare D1 binding is required");
  const operations = {};
  for (const [resourceName, config] of Object.entries(resources || {})) {
    const table = safeIdentifier(config.table);
    const idField = safeIdentifier(config.idField || "id");
    const fields = (config.fields || []).map(safeIdentifier);
    const writable = (config.writableFields || []).map(safeIdentifier);
    const allowed = new Set(config.operations || ["list", "get"]);
    const quote = (identifier) => `"${safeIdentifier(identifier)}"`;
    const columns = fields.map(quote).join(", ");
    if (allowed.has("list")) operations[`${resourceName}.list`] = async ({ input }) => {
      const limit = Math.max(1, Math.min(Number.isInteger(input.limit) ? input.limit : 50, 100));
      const result = await database.prepare(`SELECT ${columns} FROM ${quote(table)} LIMIT ?`).bind(limit).all();
      return result.results || [];
    };
    if (allowed.has("get")) operations[`${resourceName}.get`] = async ({ input }) => {
      if (typeof input.id !== "string" || !input.id || input.id.length > 200) throw new TypeError("invalid_id");
      return await database.prepare(`SELECT ${columns} FROM ${quote(table)} WHERE ${quote(idField)} = ? LIMIT 1`).bind(input.id).first();
    };
    if (allowed.has("create")) operations[`${resourceName}.create`] = async ({ input }) => {
      const payload = pickAllowedFields(input, writable);
      const keys = Object.keys(payload); if (!keys.length) throw new TypeError("empty_write");
      const sql = `INSERT INTO ${quote(table)} (${keys.map(quote).join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`;
      const result = await database.prepare(sql).bind(...keys.map((k) => payload[k])).run();
      return { success: result.success, meta: result.meta };
    };
    if (allowed.has("update")) operations[`${resourceName}.update`] = async ({ input }) => {
      if (typeof input.id !== "string" || !input.id || input.id.length > 200) throw new TypeError("invalid_id");
      const payload = pickAllowedFields(Object.fromEntries(Object.entries(input).filter(([k]) => k !== "id")), writable);
      const keys = Object.keys(payload); if (!keys.length) throw new TypeError("empty_write");
      const sql = `UPDATE ${quote(table)} SET ${keys.map((k) => `${quote(k)} = ?`).join(", ")} WHERE ${quote(idField)} = ?`;
      const result = await database.prepare(sql).bind(...keys.map((k) => payload[k]), input.id).run();
      return { success: result.success, meta: result.meta };
    };
    if (allowed.has("delete")) operations[`${resourceName}.delete`] = async ({ input }) => {
      if (typeof input.id !== "string" || !input.id || input.id.length > 200) throw new TypeError("invalid_id");
      const result = await database.prepare(`DELETE FROM ${quote(table)} WHERE ${quote(idField)} = ?`).bind(input.id).run();
      return { success: result.success, meta: result.meta };
    };
    for (const name of Object.keys(operations).filter((key) => key.startsWith(`${resourceName}.`))) {
      const handler = operations[name];
      operations[name] = { handler, validate(input) {
        const action = name.slice(resourceName.length + 1);
        if (action === "list" && Object.keys(input).some((k) => k !== "limit")) throw new TypeError("unsupported_filter");
        if ((action === "get" || action === "delete") && Object.keys(input).some((k) => k !== "id")) throw new TypeError("unexpected_input");
        if (action === "update" && Object.keys(input).some((k) => k !== "id" && !writable.includes(k))) throw new TypeError("field_not_allowed");
        if (action === "create") pickAllowedFields(input, writable);
      }};
    }
  }
  return createBackendConnector({ provider: "cloudflare-d1", operations, authorize, audit });
}
