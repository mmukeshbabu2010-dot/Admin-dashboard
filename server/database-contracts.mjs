const DATABASE_METHODS = Object.freeze(["healthCheck", "migrate", "query", "transaction", "close"]);

function assertMethods(label, provider, methods) {
  if (!provider || typeof provider !== "object") throw new TypeError(`${label} provider must be an object`);
  const missing = methods.filter((method) => typeof provider[method] !== "function");
  if (missing.length) throw new TypeError(`${label} provider is missing methods: ${missing.join(", ")}`);
  return provider;
}

export function assertDashboardDatabase(provider) {
  return assertMethods("Dashboard database", provider, DATABASE_METHODS);
}

export const dashboardDatabaseMethods = DATABASE_METHODS;
