/* Same-origin dashboard API client. Authorization is enforced by the server. */
(function (global) {
  "use strict";
  const CONTROL = /[\u0000-\u001f\u007f]/;
  function safePath(path) {
    if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//") || /[?#\\]/.test(path) || CONTROL.test(path)) return false;
    try {
      return path.split("/").every(function (segment) {
        if (!segment) return true;
        const decoded = decodeURIComponent(segment);
        return decoded !== "." && decoded !== ".." && !decoded.includes("/") && !decoded.includes("\\") &&
          !decoded.includes("%") && !CONTROL.test(decoded);
      });
    } catch (_) { return false; }
  }
  function createClient(options) {
    options = options || {};
    const prefix = String(options.basePath || "/api/v1").replace(/\/+$/, "");
    if (!safePath(prefix) || prefix.includes("%") || /[\u0000-\u001f\u007f]/.test(prefix)) {
      throw new Error("basePath must be a safe same-origin path.");
    }
    const basePath = prefix.replace(/\/+$/, "");
    async function request(path, init, requiredPath) {
      if (!safePath(path)) throw new Error("Only safe same-origin API paths are allowed.");
      const origin = global.location && global.location.origin;
      if (!origin || origin === "null") throw new Error("Serve the dashboard over HTTP or HTTPS before using the API.");
      const target = new URL(basePath + path, origin);
      if (target.origin !== origin || (target.pathname !== basePath && !target.pathname.startsWith(basePath + "/"))) {
        throw new Error("Resolved API request escaped the dashboard origin or API base path.");
      }
      if (requiredPath) {
        const siteRoot = new URL(basePath + requiredPath, origin).pathname;
        if (target.pathname !== siteRoot && !target.pathname.startsWith(siteRoot + "/")) {
          throw new Error("Resolved API request escaped the selected site route.");
        }
      }
      const config = Object.assign({ credentials: "same-origin", redirect: "error" }, init || {});
      const headers = new Headers(config.headers || {});
      if (!headers.has("accept")) headers.set("accept", "application/json");
      config.headers = headers;
      const response = await global.fetch(target.toString(), config);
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
      getCapabilities: function (siteId) { return request(sitePath(siteId, "/capabilities"), undefined, sitePath(siteId, "")); },
      getHealth: function (siteId) { return request(sitePath(siteId, "/health"), undefined, sitePath(siteId, "")); },
      requestSite: function (siteId, suffix, init) {
        const tail = suffix || "";
        if (typeof tail !== "string" || (tail && (!tail.startsWith("/") || !safePath(tail)))) {
          throw new Error("Only safe relative site routes are allowed.");
        }
        return request(sitePath(siteId, tail), init, sitePath(siteId, ""));
      }
    });
  }
  global.AdminDashboardSDK = Object.freeze({ createClient: createClient });
})(typeof window !== "undefined" ? window : globalThis);
