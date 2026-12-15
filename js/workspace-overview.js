/* Build a neutral overview model from the resources configured for this workspace. */
(function (global) {
  "use strict";

  function build(options) {
    const input = options || {};
    const resources = Array.isArray(input.resources) ? input.resources : [];
    const cache = input.cache || {};
    const errors = input.errors || {};
    const totals = input.totals || {};
    const viewResources = input.viewResources || {};
    const available = new Map(resources
      .filter((item) => item && typeof item.name === "string" && item.name.trim())
      .map((item) => [item.name, item]));
    const seen = new Set();
    const names = Array.isArray(viewResources.overview) ? viewResources.overview : [];
    const cards = names.filter((name) => {
      if (typeof name !== "string" || !available.has(name) || seen.has(name)) return false;
      seen.add(name);
      return true;
    }).map((name) => {
      const definition = available.get(name);
      const hasCache = Array.isArray(cache[name]);
      const loaded = hasCache ? cache[name].length : 0;
      // Server-paginated caches hold one page: prefer a valid total that covers
      // the loaded page, otherwise show at least the rows already loaded.
      const reported = AdminTotals.value(totals[name], loaded);
      const count = hasCache ? Math.max(reported, loaded) : null;
      return {
        name,
        label: definition.label || name,
        icon: definition.icon || "box",
        count,
        status: errors[name] ? "error" : hasCache ? "ready" : "loading"
      };
    });
    const settings = input.settings || {};
    const site = settings.site || {};
    const demo = settings.demoMode === true;
    return {
      name: (input.brand && input.brand.name) || "Workspace",
      tagline: (input.brand && input.brand.tagline) || "",
      siteUrl: typeof site.liveUrl === "string" && site.liveUrl.trim()
        ? site.liveUrl.trim()
        : typeof settings.liveUrl === "string" ? settings.liveUrl.trim() : "",
      modeLabel: demo ? "Demo preview" : "API mode",
      connectionTitle: demo ? "Sample data only" : "Connection not verified",
      connectionNote: demo
        ? "This workspace is using sample data. No live website is connected."
        : "API mode is selected. Verify the server connection in Settings before relying on live data.",
      resources: cards
    };
  }

  global.AdminWorkspaceOverview = Object.freeze({ build });
})(typeof window !== "undefined" ? window : globalThis);
