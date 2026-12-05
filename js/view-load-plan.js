/* Select only the configured resources needed by the active dashboard view. */
(function (global) {
  "use strict";

  function resourcesForView(view, resource, definitions, viewResources) {
    const available = new Set((Array.isArray(definitions) ? definitions : [])
      .filter((item) => item && typeof item.name === "string")
      .map((item) => item.name));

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

  global.AdminViewLoadPlan = Object.freeze({ resourcesForView });
})(typeof window !== "undefined" ? window : globalThis);
