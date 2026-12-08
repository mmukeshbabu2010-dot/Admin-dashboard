import { createBackendConnector, pickAllowedFields, safeIdentifier } from "../core.mjs";

/** Firestore Admin driver. Documents must carry a server-managed site scope field. */
export function createFirebaseConnector({ firestore, resources, authorize, audit }) {
  if (!firestore || typeof firestore.collection !== "function") throw new TypeError("A server-side Firestore instance is required");
  const operations = {};
  for (const [resourceName, config] of Object.entries(resources || {})) {
    const collectionName = safeIdentifier(config.collection); const siteField = safeIdentifier(config.siteField || "site_id");
    const fields = (config.fields || []).map(safeIdentifier); const writable = (config.writableFields || []).map(safeIdentifier);
    if (writable.includes("id") || writable.includes(siteField)) throw new TypeError("id_is_reserved_or_site_scope_is_reserved");
    if (!fields.includes(siteField)) throw new TypeError(`site_scope_field_must_be_selected:${siteField}`);
    const allowed = new Set(config.operations || ["list", "get"]); const collection = firestore.collection(collectionName);
    if ((allowed.has("update") || allowed.has("delete")) && typeof firestore.runTransaction !== "function") throw new TypeError("firestore_transactions_required_for_scoped_writes");
    if (allowed.has("list")) operations[`${resourceName}.list`] = async ({ input, site }) => {
      const limit = Math.max(1, Math.min(Number.isInteger(input.limit) ? input.limit : 50, 100));
      const snapshot = await collection.where(siteField, "==", site.id).limit(limit).get();
      return snapshot.docs.map((doc) => ({ ...Object.fromEntries(fields.filter((f) => f !== siteField && doc.data()[f] !== undefined).map((f) => [f, doc.data()[f]])), id: doc.id }));
    };
    if (allowed.has("get")) operations[`${resourceName}.get`] = async ({ input, site }) => {
      if (typeof input.id !== "string" || !input.id || input.id.length > 200 || input.id.includes("/")) throw new TypeError("invalid_id");
      const doc = await collection.doc(input.id).get(); if (!doc.exists) return null;
      const data = doc.data(); if (data[siteField] !== site.id) return null;
      return { ...Object.fromEntries(fields.filter((f) => f !== siteField && data[f] !== undefined).map((f) => [f, data[f]])), id: doc.id };
    };
    if (allowed.has("create")) operations[`${resourceName}.create`] = async ({ input, site }) => {
      const userPayload = pickAllowedFields(input, writable);
      if (!Object.keys(userPayload).length) throw new TypeError("empty_write");
      const payload = { ...userPayload, [siteField]: site.id };
      const ref = await collection.add(payload); return { ...Object.fromEntries(Object.entries(payload).filter(([k]) => k !== siteField)), id: ref.id };
    };
    if (allowed.has("update")) operations[`${resourceName}.update`] = async ({ input, site }) => {
      if (typeof input.id !== "string" || !input.id || input.id.length > 200 || input.id.includes("/")) throw new TypeError("invalid_id");
      const payload = pickAllowedFields(Object.fromEntries(Object.entries(input).filter(([k]) => k !== "id")), writable);
      if (!Object.keys(payload).length) throw new TypeError("empty_write");
      const ref = collection.doc(input.id);
      const updated = await firestore.runTransaction(async (transaction) => {
        const current = await transaction.get(ref);
        if (!current.exists || current.data()[siteField] !== site.id) return false;
        transaction.set(ref, payload, { merge: true }); return true;
      });
      return updated ? { ...payload, id: input.id } : null;
    };
    if (allowed.has("delete")) operations[`${resourceName}.delete`] = async ({ input, site }) => {
      if (typeof input.id !== "string" || !input.id || input.id.length > 200 || input.id.includes("/")) throw new TypeError("invalid_id");
      const ref = collection.doc(input.id);
      const deleted = await firestore.runTransaction(async (transaction) => {
        const current = await transaction.get(ref);
        if (!current.exists || current.data()[siteField] !== site.id) return false;
        transaction.delete(ref); return true;
      });
      return { deleted };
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
  return createBackendConnector({ provider: "firebase", operations, authorize, audit });
}
