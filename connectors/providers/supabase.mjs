import { createBackendConnector, pickAllowedFields, safeIdentifier } from "../core.mjs";

/** Server-side Supabase driver. Every resource is scoped by a trusted site column. */
export function createSupabaseConnector({ client, resources, authorize, audit }) {
  if (!client || typeof client.from !== "function") throw new TypeError("A server-side Supabase client is required");
  const operations = {};
  for (const [resourceName, config] of Object.entries(resources || {})) {
    const table = safeIdentifier(config.table);
    const idField = safeIdentifier(config.idField || "id");
    const siteField = safeIdentifier(config.siteField || "site_id");
    const fields = config.fields.map(safeIdentifier);
    const writable = (config.writableFields || []).map(safeIdentifier);
    if (writable.includes(siteField)) throw new TypeError("site_scope_field_is_reserved");
    if (!fields.includes(siteField)) throw new TypeError(`site_scope_field_must_be_selected:${siteField}`);
    const allowed = new Set(config.operations || ["list", "get"]);
    const prefix = `${resourceName}.`;
    if (allowed.has("list")) operations[prefix + "list"] = async ({ input, site }) => {
      const limit = Math.max(1, Math.min(Number.isInteger(input.limit) ? input.limit : 50, 100));
      const { data, error } = await client.from(table).select(fields.join(",")).eq(siteField, site.id).limit(limit);
      if (error) throw error; return data || [];
    };
    if (allowed.has("get")) operations[prefix + "get"] = async ({ input, site }) => {
      if (typeof input.id !== "string" || !input.id || input.id.length > 200) throw new TypeError("invalid_id");
      const { data, error } = await client.from(table).select(fields.join(",")).eq(siteField, site.id).eq(idField, input.id).maybeSingle();
      if (error) throw error; return data;
    };
    if (allowed.has("create")) operations[prefix + "create"] = async ({ input, site }) => {
      const userPayload = pickAllowedFields(input, writable);
      if (!Object.keys(userPayload).length) throw new TypeError("empty_write");
      const payload = { ...userPayload, [siteField]: site.id };
      const { data, error } = await client.from(table).insert(payload).select(fields.join(",")).single();
      if (error) throw error; return data;
    };
    if (allowed.has("update")) operations[prefix + "update"] = async ({ input, site }) => {
      if (typeof input.id !== "string" || !input.id || input.id.length > 200) throw new TypeError("invalid_id");
      const payload = pickAllowedFields(Object.fromEntries(Object.entries(input).filter(([k]) => k !== "id")), writable);
      if (!Object.keys(payload).length) throw new TypeError("empty_write");
      const { data, error } = await client.from(table).update(payload).eq(siteField, site.id).eq(idField, input.id).select(fields.join(",")).maybeSingle();
      if (error) throw error; return data;
    };
    if (allowed.has("delete")) operations[prefix + "delete"] = async ({ input, site }) => {
      if (typeof input.id !== "string" || !input.id || input.id.length > 200) throw new TypeError("invalid_id");
      const { data, error } = await client.from(table).delete().eq(siteField, site.id).eq(idField, input.id).select(idField);
      if (error) throw error; return { deleted: Array.isArray(data) && data.length > 0 };
    };
    for (const name of Object.keys(operations).filter((key) => key.startsWith(prefix))) {
      const handler = operations[name];
      operations[name] = { handler, validate(input) {
        const action = name.slice(prefix.length);
        if (Object.hasOwn(input, siteField)) throw new TypeError("site_scope_is_server_managed");
        if (action === "list" && Object.keys(input).some((k) => k !== "limit")) throw new TypeError("unsupported_filter");
        if ((action === "get" || action === "delete") && Object.keys(input).some((k) => k !== "id")) throw new TypeError("unexpected_input");
        if (action === "update" && Object.keys(input).some((k) => k !== "id" && !writable.includes(k))) throw new TypeError("field_not_allowed");
        if (action === "create") pickAllowedFields(input, writable);
      }};
    }
  }
  return createBackendConnector({ provider: "supabase", operations, authorize, audit });
}
