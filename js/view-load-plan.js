/* Select only the configured resources needed by the active dashboard view. */
(function (global) {
  "use strict";

  function availableResourceNames(definitions) {
    return Array.from(new Set((Array.isArray(definitions) ? definitions : [])
      .filter((item) => item && typeof item.name === "string" && item.name.trim())
      .map((item) => item.name)));
  }

  function resourcesForView(view, resource, definitions, viewResources) {
    const available = new Set(availableResourceNames(definitions));

    if (view === "resource") {
      return typeof resource === "string" && available.has(resource) ? [resource] : [];
    }

    const configured = viewResources && viewResources[view];
    if (!Array.isArray(configured)) return [];

    const seen = new Set();
    return configured.filter((name) => {
      if (typeof name !== "string" || !available.has(name) || seen.has(name)) return false;
      seen.add(name);
      return true;
    });
  }

  global.AdminViewLoadPlan = Object.freeze({
    resourcesForView,
    allConfiguredResources: availableResourceNames
  });
})(typeof window !== "undefined" ? window : globalThis);
