/**
 * Provider-neutral backend connector contract.
 * This code runs only in a trusted server environment. Never bundle provider
 * clients, service keys, admin SDK credentials or this module into browser JS.
 */
const OPERATION_RE = /^[a-z][a-z0-9]*(\.[a-z][a-z0-9_]*)+$/;
const RESERVED_KEYS = new Set(["__proto__", "prototype", "constructor"]);

function plainObject(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) {
    throw new TypeError(`${label} must be a plain object`);
  }
  return value;
}
function safeInput(value, maxBytes = 64 * 1024) {
  plainObject(value, "input");
  const encoded = JSON.stringify(value);
  const encodedBytes = new TextEncoder().encode(encoded).byteLength;
  if (encodedBytes > maxBytes) throw new RangeError("input_too_large");
  function inspect(node, depth = 0) {
    if (depth > 12) throw new RangeError("input_too_deep");
    if (!node || typeof node !== "object") return;
    for (const key of Object.keys(node)) {
      if (RESERVED_KEYS.has(key)) throw new TypeError("invalid_input_key");
      inspect(node[key], depth + 1);
    }
  }
  inspect(value);
  return value;
}

export function createBackendConnector({ provider, version = "1", operations, authorize, audit = async () => {} }) {
  if (typeof provider !== "string" || !/^[a-z][a-z0-9-]{1,40}$/.test(provider)) throw new TypeError("Invalid provider ID");
  if (!operations || typeof operations !== "object" || Array.isArray(operations)) throw new TypeError("operations must be a map");
  if (typeof authorize !== "function") throw new TypeError("authorize(actor, site, operation) is required");
  const handlers = new Map();
  for (const [name, definition] of Object.entries(operations)) {
    if (!OPERATION_RE.test(name) || RESERVED_KEYS.has(name)) throw new TypeError(`Invalid operation name: ${name}`);
    if (typeof definition === "function") handlers.set(name, { handler: definition, validate: () => {} });
    else if (definition && typeof definition.handler === "function") {
      handlers.set(name, { handler: definition.handler, validate: definition.validate || (() => {}) });
    } else throw new TypeError(`Invalid operation handler: ${name}`);
  }
  async function execute({ actor, site, operation, input = {} }) {
    if (!actor || typeof actor.id !== "string" || !site || typeof site.id !== "string") {
      const error = new Error("unauthenticated_or_unscoped"); error.status = 401; throw error;
    }
    const definition = handlers.get(operation);
    if (!definition) { const error = new Error("operation_not_supported"); error.status = 404; throw error; }
    if (!await authorize(actor, site, operation)) {
      const error = new Error("forbidden"); error.status = 403; throw error;
    }
    const payload = safeInput(input);
    definition.validate(payload);
    const startedAt = Date.now();
    let outcome = "success";
    let result;
    let operationError;
    try {
      result = await definition.handler({ actor, site, input: payload });
    } catch (error) {
      outcome = "failure";
      operationError = error;
    }
    try {
      await audit({ actorId: actor.id, siteId: site.id, provider, operation, outcome, durationMs: Date.now() - startedAt });
    } catch (auditError) {
      if (operationError) {
        const combined = new Error("operation_and_audit_failed", { cause: operationError });
        combined.auditError = auditError;
        throw combined;
      } else {
        const error = new Error("audit_failed_after_operation");
        error.code = "AUDIT_FAILED_AFTER_OPERATION";
        error.operationCommitted = true;
        error.result = result;
        error.cause = auditError;
        throw error;
      }
    }
    if (operationError) throw operationError;
    return result;
  }
  return Object.freeze({
    provider,
    version,
    capabilities: Object.freeze([...handlers.keys()].sort()),
    supports(operation) { return handlers.has(operation); },
    execute,
  });
}

export function pickAllowedFields(input, fields, { required = [] } = {}) {
  plainObject(input, "input");
  const allowed = new Set(fields);
  for (const key of Object.keys(input)) if (!allowed.has(key)) throw new TypeError(`field_not_allowed:${key}`);
  for (const key of required) if (input[key] === undefined || input[key] === null) throw new TypeError(`field_required:${key}`);
  return Object.fromEntries(Object.entries(input).filter(([key, value]) => allowed.has(key) && value !== undefined));
}

export function safeIdentifier(value) {
  if (typeof value !== "string" || RESERVED_KEYS.has(value) || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) throw new TypeError("invalid_identifier");
  return value;
}
