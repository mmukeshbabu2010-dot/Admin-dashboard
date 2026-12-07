import { createBackendConnector, pickAllowedFields, safeIdentifier } from "../core.mjs";

/**
 * Supabase JS server-client driver. Supply a server-created client and explicit
 * table/field mappings. Never pass a service-role key from the browser.
 */
export function createSupabaseConnector({ client, resources, authorize, audit }) {
  if (!client || typeof client.from !== "function") throw new TypeError("A server-side Supabase client is required");
  const operations = {};
  for (const [resourceName, config] of Object.entries(resources || {})) {
    const table = safeIdentifier(config.table);
    const idField = safeIdentifier(config.idField || "id");
    if (typeof config.siteField !== "string") throw new TypeError("siteField_required_for_tenant_isolation");
    const siteField = safeIdentifier(config.siteField);
    if (siteField === idField) throw new TypeError("site_field_cannot_be_id_field");
    const fields = [...new Set([...config.fields.map(safeIdentifier), siteField])];
    const writable = (config.writableFields || []).map(safeIdentifier).filter((field) => field !== siteField && field !== idField);
    const allowed = new Set(config.operations || ["list", "get"]);
    const prefix = `${resourceName}.`;
    if (allowed.has("list")) operations[prefix + "list"] = async ({ site, input }) => {
      const limit = Math.max(1, Math.min(Number.isInteger(input.limit) ? input.limit : 50, 100));
      const { data, error } = await client.from(table).select(fields.join(",")).eq(siteField, site.id).limit(limit);
      if (error) throw error; return data || [];
    };
    if (allowed.has("get")) operations[prefix + "get"] = async ({ site, input }) => {
      if (typeof input.id !== "string" || !input.id || input.id.length > 200) throw new TypeError("invalid_id");
      const { data, error } = await client.from(table).select(fields.join(",")).eq(idField, input.id).eq(siteField, site.id).maybeSingle();
      if (error) throw error; return data;
    };
    if (allowed.has("create")) operations[prefix + "create"] = async ({ site, input }) => {
      const payload = { ...pickAllowedFields(input, writable), [siteField]: site.id };
      if (!Object.keys(payload).some((key) => key !== siteField)) throw new TypeError("empty_write");
      const { data, error } = await client.from(table).insert(payload).select(fields.join(",")).single();
      if (error) throw error; return data;
    };
    if (allowed.has("update")) operations[prefix + "update"] = async ({ site, input }) => {
      if (typeof input.id !== "string" || !input.id || input.id.length > 200) throw new TypeError("invalid_id");
      const payload = pickAllowedFields(Object.fromEntries(Object.entries(input).filter(([k]) => k !== "id")), writable);
      if (!Object.keys(payload).some((key) => key !== siteField)) throw new TypeError("empty_write");
      const { data, error } = await client.from(table).update(payload).eq(idField, input.id).eq(siteField, site.id).select(fields.join(",")).maybeSingle();
      if (error) throw error; return data;
    };
    if (allowed.has("delete")) operations[prefix + "delete"] = async ({ site, input }) => {
      if (typeof input.id !== "string" || !input.id || input.id.length > 200) throw new TypeError("invalid_id");
      const { error } = await client.from(table).delete().eq(idField, input.id).eq(siteField, site.id);
      if (error) throw error; return { deleted: true };
    };
    for (const name of Object.keys(operations).filter((key) => key.startsWith(prefix))) {
      const handler = operations[name];
      operations[name] = { handler, validate(input) {
        const action = name.slice(prefix.length);
        if (action === "list" && Object.keys(input).some((k) => k !== "limit")) throw new TypeError("unsupported_filter");
        if (action === "get" || action === "delete") if (Object.keys(input).some((k) => k !== "id")) throw new TypeError("unexpected_input");
        if (action === "update" && Object.keys(input).some((k) => k !== "id" && !writable.includes(k))) throw new TypeError("field_not_allowed");
        if (action === "create") pickAllowedFields(input, writable);
      }};
    }
  }
  return createBackendConnector({ provider: "supabase", operations, authorize, audit });
}
