import { createBackendConnector, pickAllowedFields, safeIdentifier } from "../core.mjs";

/** Firebase Admin / Firestore driver. Pass an Admin SDK Firestore instance created on the owner's server. */
export function createFirebaseConnector({ firestore, resources, authorize, audit }) {
  if (!firestore || typeof firestore.collection !== "function") throw new TypeError("A server-side Firestore instance is required");
  const operations = {};
  for (const [resourceName, config] of Object.entries(resources || {})) {
    const collectionName = safeIdentifier(config.collection);
    const fields = (config.fields || []).map(safeIdentifier);
    const writable = (config.writableFields || []).map(safeIdentifier);
    if (writable.includes("id")) throw new TypeError("id_is_reserved");
    const allowed = new Set(config.operations || ["list", "get"]);
    const collection = firestore.collection(collectionName);
    if (allowed.has("list")) operations[`${resourceName}.list`] = async ({ input }) => {
      const limit = Math.max(1, Math.min(Number.isInteger(input.limit) ? input.limit : 50, 100));
      const snapshot = await collection.limit(limit).get();
      return snapshot.docs.map((doc) => ({ ...Object.fromEntries(fields.filter((f) => doc.data()[f] !== undefined).map((f) => [f, doc.data()[f]])), id: doc.id }));
    };
    if (allowed.has("get")) operations[`${resourceName}.get`] = async ({ input }) => {
      if (typeof input.id !== "string" || !input.id || input.id.length > 200 || input.id.includes("/")) throw new TypeError("invalid_id");
      const doc = await collection.doc(input.id).get();
      if (!doc.exists) return null;
      const data = doc.data(); return { ...Object.fromEntries(fields.filter((f) => data[f] !== undefined).map((f) => [f, data[f]])), id: doc.id };
    };
    if (allowed.has("create")) operations[`${resourceName}.create`] = async ({ input }) => {
      const payload = pickAllowedFields(input, writable);
      if (!Object.keys(payload).length) throw new TypeError("empty_write");
      const ref = await collection.add(payload); return { ...payload, id: ref.id };
    };
    if (allowed.has("update")) operations[`${resourceName}.update`] = async ({ input }) => {
      if (typeof input.id !== "string" || !input.id || input.id.length > 200 || input.id.includes("/")) throw new TypeError("invalid_id");
      const payload = pickAllowedFields(Object.fromEntries(Object.entries(input).filter(([k]) => k !== "id")), writable);
      if (!Object.keys(payload).length) throw new TypeError("empty_write");
      await collection.doc(input.id).set(payload, { merge: true }); return { ...payload, id: input.id };
    };
    if (allowed.has("delete")) operations[`${resourceName}.delete`] = async ({ input }) => {
      if (typeof input.id !== "string" || !input.id || input.id.length > 200 || input.id.includes("/")) throw new TypeError("invalid_id");
      await collection.doc(input.id).delete(); return { deleted: true };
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
  return createBackendConnector({ provider: "firebase", operations, authorize, audit });
}
