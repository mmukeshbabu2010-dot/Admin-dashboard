/* ==========================================================================
   API LAYER — one adapter, two modes.
   demoMode true  -> serves sample data from localStorage
   demoMode false -> talks to ADMIN_CONFIG.api
   ========================================================================== */
(function () {
  "use strict";

  const CONFIG = window.ADMIN_CONFIG;
  const API = CONFIG.api;
  const DEMO_KEY = "admin_dashboard_demo_v1";
  const SITE_KEY = "admin_dashboard_site_v1";
  // Live authentication uses server-set HttpOnly cookies; browser JavaScript never stores API tokens.
  try { localStorage.removeItem("admin_token"); } catch (e) {}
  try { sessionStorage.removeItem("admin_dashboard_session_token_v2"); } catch (e) {}
  const SAMPLE = window.SAMPLE_DATA || {};

  function clone(value) { return JSON.parse(JSON.stringify(value)); }

  function readRaw(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value == null ? fallback : value;
    } catch (e) {
      return fallback;
    }
  }

  function writeRaw(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* private mode */ }
  }

  function readJSON(key, fallback) {
    const raw = readRaw(key, null);
    if (raw == null) return fallback;
    try { return JSON.parse(raw); } catch (e) { return fallback; }
  }

  function writeJSON(key, value) { writeRaw(key, JSON.stringify(value)); }

  let demoDB = readJSON(DEMO_KEY, null) || clone(SAMPLE);
  let csrfToken = "";
  let sessionRestorePromise = null;

  function nextId(rows, idKey) {
    const numbers = rows
      .map(function (row) { return parseInt(String(row[idKey]).replace(/\D/g, ""), 10); })
      .filter(function (n) { return !isNaN(n); });
    const next = (numbers.length ? Math.max.apply(null, numbers) : 1000) + 1;
    const sample = rows[0] ? String(rows[0][idKey]) : "";
    const match = sample.match(/^(.*?)(\d+)$/);
    return match && match[1] ? match[1] + next : next;
  }

  const Demo = {
    save: function () { writeJSON(DEMO_KEY, demoDB); },

    reset: function () {
      demoDB = clone(SAMPLE);
      writeJSON(DEMO_KEY, demoDB);
    },

    handle: async function (method, resource, options) {
      options = options || {};
      const id = options.id;
      const body = options.body || {};
      const rows = demoDB[resource] || (demoDB[resource] = []);
      const definition = CONFIG.resources.find(function (r) { return r.name === resource; });
      const idKey = definition && definition.idField ? definition.idField : "id";

      if (method === "GET" && (id === undefined || id === null)) {
        return { data: rows.slice(), total: rows.length };
      }

      if (method === "GET") {
        return rows.find(function (row) { return String(row[idKey]) === String(id); }) || null;
      }

      if (method === "POST") {
        const row = Object.assign({}, body);
        row[idKey] = nextId(rows, idKey);
        if (definition) {
          definition.fields.forEach(function (field) {
            if (field.type === "date" && !row[field.key]) row[field.key] = new Date().toISOString().slice(0, 10);
          });
        }
        rows.unshift(row);
        this.save();
        return row;
      }

      if (method === "PATCH" || method === "PUT") {
        const row = rows.find(function (item) { return String(item[idKey]) === String(id); });
        if (!row) throw new Error("Record not found");
        Object.assign(row, body);
        this.save();
        return row;
      }

      if (method === "DELETE") {
        const index = rows.findIndex(function (item) { return String(item[idKey]) === String(id); });
        if (index >= 0) rows.splice(index, 1);
        this.save();
        return { ok: true };
      }

      throw new Error("Unsupported method: " + method);
    }
  };

  const Api = {
    isDemo: function () { return !!(CONFIG.settings && CONFIG.settings.demoMode); },

    authRequired: function () { return !this.isDemo() && API.auth.type !== "none"; },

    token: function () { return ""; },
    setToken: function () { throw new Error("Browser-managed API tokens are disabled. Configure HttpOnly cookie authentication on your backend."); },
    clearToken: function () { csrfToken = ""; },

    restoreSession: function () {
      if (this.isDemo() || API.auth.type !== "cookie") return Promise.resolve(!this.authRequired());
      if (sessionRestorePromise) return sessionRestorePromise;
      sessionRestorePromise = (async () => {
        try {
          const result = await this.req("GET", API.endpoints.session || "/auth/session", { skipSessionRestore: true });
          csrfToken = result && typeof result.csrfToken === "string" ? result.csrfToken : "";
          return !!(result && result.authenticated && csrfToken);
        } catch (error) {
          csrfToken = "";
          if (error && error.status === 401) return false;
          throw error;
        }
      })();
      return sessionRestorePromise.finally(() => { sessionRestorePromise = null; });
    },

    logout: async function () {
      if (this.isDemo() || API.auth.type === "none") return;
      await this.req("POST", API.endpoints.logout || "/auth/logout", { body: {} });
      csrfToken = "";
    },

    resetDemo: function () { Demo.reset(); },

    getSite: function () { return readJSON(SITE_KEY, null); },

    saveSite: function (data) {
      writeJSON(SITE_KEY, data);
      if (this.isDemo()) return Promise.resolve(data);
      return this.req("PATCH", API.endpoints.site || "/site/settings", { body: data });
    },

    clearSite: function () {
      try { localStorage.removeItem(SITE_KEY); } catch (e) {}
    },

    ping: async function () {
      if (this.isDemo()) return { demo: true };
      const first = CONFIG.resources && CONFIG.resources[0];
      await this.req("GET", API.endpoints.list, {
        resource: first ? first.name : "",
        query: { page: 1, per_page: 1 }
      });
      return { demo: false };
    },

    url: function (path, resource, id) {
      let route = String(path || "")
        .replace(/\{resource\}/g, resource || "")
        .replace(/\{id\}/g, encodeURIComponent(id == null ? "" : id));
      let base;
      try { base = new URL(String(API.baseUrl || "")); } catch { throw new Error("Invalid API base URL."); }
      const allowedHosts = Array.isArray(API.allowedHosts) ? API.allowedHosts.map((host) => String(host).toLowerCase()) : [];
      if (base.protocol !== "https:" || base.port || base.username || base.password || base.search || base.hash ||
          !allowedHosts.includes(base.hostname.toLowerCase())) {
        throw new Error("API base URL must use HTTPS and an explicitly allowlisted hostname.");
      }
      if (!route.startsWith("/") || route.startsWith("//") || /[\\%?#]/.test(route)) throw new Error("API endpoint must be a fixed path without escapes, queries or fragments.");
      const basePath = base.pathname.replace(/\/$/, "");
      const target = new URL(basePath + (route.charAt(0) === "/" ? route : "/" + route), base.origin);
      if (target.origin !== base.origin || target.search || target.hash || !target.pathname.startsWith(basePath + "/")) {
        throw new Error("API route is outside the configured base path.");
      }
      return target.toString();
    },

    headers: function (method, hasBody) {
      const headers = { Accept: "application/json" };
      if (hasBody !== false) headers["Content-Type"] = "application/json";
      if (!["none", "cookie"].includes(API.auth.type)) {
        throw new Error("Only server-managed HttpOnly cookie authentication is supported in live mode.");
      }
      if (API.auth.type === "cookie" && !["GET", "HEAD", "OPTIONS"].includes(String(method || "GET").toUpperCase()) && csrfToken) {
        headers["X-CSRF-Token"] = csrfToken;
      }
      return headers;
    },

    req: async function (method, path, options) {
      options = options || {};
      if (this.isDemo()) return Demo.handle(method, options.resource, options);

      let url = this.url(path, options.resource, options.id);
      if (options.query) {
        const pairs = Object.keys(options.query)
          .filter(function (key) {
            const value = options.query[key];
            return value !== undefined && value !== null && value !== "";
          })
          .map(function (key) {
            return encodeURIComponent(key) + "=" + encodeURIComponent(options.query[key]);
          });
        if (pairs.length) url += (url.indexOf("?") >= 0 ? "&" : "?") + pairs.join("&");
      }

      const response = await fetch(url, {
        method: method,
        headers: this.headers(method, options.body !== undefined),
        credentials: API.auth.type === "cookie" ? (API.auth.credentials || "include") : "omit",
        redirect: "error",
        body: options.body === undefined ? undefined : JSON.stringify(options.body)
      });

      const responseCsrf = response.headers && response.headers.get("x-csrf-token");
      if (responseCsrf) csrfToken = responseCsrf;
      const text = await response.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }

      if (!response.ok) {
        const isAuthBootstrap = path === (API.endpoints.login || "/auth/login") ||
          path === (API.endpoints.session || "/auth/session");
        const csrfRejected = response.status === 403 && data && data.error === "csrf_validation_failed";
        if ((response.status === 401 || csrfRejected) && API.auth.type === "cookie" && !options.skipSessionRestore &&
            !options._sessionRetry && !isAuthBootstrap) {
          const restored = await this.restoreSession();
          if (restored) return this.req(method, path, Object.assign({}, options, { _sessionRetry: true }));
        }
        const detail = data && (data.message || data.error || data.detail);
        const message = typeof detail === "string" ? detail : response.status + " " + response.statusText;
        const failure = new Error(message);
        failure.status = response.status;
        throw failure;
      }
      if (data && typeof data.csrfToken === "string") csrfToken = data.csrfToken;
      return data;
    },

    list: function (resource, query) {
      return this.req("GET", API.endpoints.list, { resource: resource, query: query });
    },

    get: function (resource, id) {
      return this.req("GET", API.endpoints.get, { resource: resource, id: id });
    },

    create: function (resource, body) {
      return this.req("POST", API.endpoints.create, { resource: resource, body: body });
    },

    update: function (resource, id, body) {
      const method = (API.methods && API.methods.update) || "PATCH";
      return this.req(method, API.endpoints.update, { resource: resource, id: id, body: body });
    },

    remove: function (resource, id) {
      return this.req("DELETE", API.endpoints.remove, { resource: resource, id: id });
    },

    login: async function (email, password) {
      if (this.isDemo()) return true;
      if (API.auth.type !== "cookie") throw new Error("Configure HttpOnly cookie authentication on your backend before enabling live mode.");
      csrfToken = "";
      const result = await this.req("POST", API.endpoints.login || "/auth/login", { body: { email: email, password: password } });
      if (!result || !result.authenticated || !csrfToken) throw new Error("The server did not establish a secure dashboard session.");
      if (!await this.restoreSession()) {
        throw new Error("The browser did not retain the secure session cookies. Use a same-site dashboard and API deployment or allow cookies for this site.");
      }
      return true;
    },

    normalizeList: function (result) {
      if (Array.isArray(result)) return { rows: result, total: result.length };
      if (result && Array.isArray(result.data)) return { rows: result.data, total: result.total == null ? result.data.length : result.total };
      if (result && Array.isArray(result.items)) return { rows: result.items, total: result.total == null ? result.items.length : result.total };
      if (result && Array.isArray(result.results)) return { rows: result.results, total: result.total == null ? result.results.length : result.total };
      return { rows: [], total: 0 };
    }
  };

  window.AdminApi = Api;
})();
