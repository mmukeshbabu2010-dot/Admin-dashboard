/* Universal Admin Dashboard SDK — same-origin browser client.
 * This client is not an authorization boundary. The Control API must enforce
 * identity, tenant/site membership, capability checks and input validation.
 */
(function (global) {
  "use strict";
  function createClient(options) {
    options = options || {};
    const prefix = String(options.basePath || "/api/v1").replace(/\/+$/, "");
    if (!prefix.startsWith("/") || prefix.startsWith("//") || prefix.includes("\\")) {
      throw new Error("basePath must be a same-origin absolute path.");
    }
    async function request(path, init) {
      if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//") || path.includes("..") || path.includes("\\")) {
        throw new Error("Only safe same-origin API paths are allowed.");
      }
      const response = await global.fetch(prefix + path, Object.assign({
        credentials: "same-origin",
        headers: { Accept: "application/json" }
      }, init || {}, { redirect: "error" }));
      const raw = await response.text();
      let body = null;
      try { body = raw ? JSON.parse(raw) : null; } catch (_) { body = null; }
      if (!response.ok) {
        const message = body && (body.message || body.error);
        throw new Error(typeof message === "string" ? message : "Control API request failed (" + response.status + ").");
      }
      return body;
    }
    function sitePath(siteId, suffix) {
      if (typeof siteId !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(siteId)) throw new Error("Invalid site ID.");
      return "/sites/" + encodeURIComponent(siteId) + (suffix || "");
    }
    return Object.freeze({
      listSites: function () { return request("/sites"); },
      getCapabilities: function (siteId) { return request(sitePath(siteId, "/capabilities")); },
      getHealth: function (siteId) { return request(sitePath(siteId, "/health")); },
      requestSite: function (siteId, suffix, init) {
        const tail = suffix || "";
        const unsafeSegment = typeof tail === "string" && tail.split("/").some(function (part) { return part === "." || part === ".."; });
        if (typeof tail !== "string" || (tail && (!tail.startsWith("/") || tail.startsWith("//") || unsafeSegment || tail.indexOf("?") >= 0 || tail.indexOf("#") >= 0 || tail.indexOf("://") >= 0))) {
          throw new Error("Only safe relative site routes are allowed.");
        }
        return request(sitePath(siteId, tail), init);
      }
    });
  }
  global.AdminDashboardSDK = Object.freeze({ createClient: createClient });
})(typeof window !== "undefined" ? window : globalThis);
