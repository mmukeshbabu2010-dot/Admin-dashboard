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
  const SESSION_TOKEN_KEY = "admin_dashboard_session_token_v2";
  // Clear the legacy persistent token key during upgrade; new tokens are tab-scoped.
  try { localStorage.removeItem(API.auth.tokenKey); } catch (e) {}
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

  function totalOrFallback(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : fallback;
  }

  const Api = {
    isDemo: function () { return !!(CONFIG.settings && CONFIG.settings.demoMode); },

    authRequired: function () { return !this.isDemo() && API.auth.type !== "none"; },

    token: function () { try { return sessionStorage.getItem(SESSION_TOKEN_KEY) || ""; } catch (e) { return ""; } },
    setToken: function (token) { try { if (token) sessionStorage.setItem(SESSION_TOKEN_KEY, String(token)); else sessionStorage.removeItem(SESSION_TOKEN_KEY); } catch (e) { throw new Error("Session storage is unavailable. Please enable it and try again."); } },
    clearToken: function () { try { sessionStorage.removeItem(SESSION_TOKEN_KEY); } catch (e) {} },

    logout: function () { this.clearToken(); },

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
      const base = String(API.baseUrl || "").replace(/\/+$/, "");
      return base + (route.charAt(0) === "/" ? route : "/" + route);
    },

    headers: function () {
      const headers = { "Content-Type": "application/json", Accept: "application/json" };
      const token = this.token();
      if (token) {
        if (API.auth.type === "bearer") headers.Authorization = "Bearer " + token;
        else if (API.auth.type === "apikey") headers[API.auth.headerName || "X-API-Key"] = token;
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
        headers: this.headers(),
        body: options.body === undefined ? undefined : JSON.stringify(options.body)
      });

      const text = await response.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }

      if (!response.ok) {
        const detail = data && (data.message || data.error || data.detail);
        const message = typeof detail === "string" ? detail : response.status + " " + response.statusText;
        throw new Error(message);
      }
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
      if (this.isDemo()) {
        this.setToken("demo-token");
        return "demo-token";
      }
      const result = await this.req("POST", API.endpoints.login, { body: { email: email, password: password } });
      const field = API.auth.tokenField;
      const token = result && (result[field] || result.token || result.access_token);
      if (!token) throw new Error("Login succeeded but no token was returned.");
      this.setToken(token);
      return token;
    },

    normalizeList: function (result) {
      if (Array.isArray(result)) return { rows: result, total: result.length };
      if (result && Array.isArray(result.data)) return { rows: result.data, total: totalOrFallback(result.total, result.data.length) };
      if (result && Array.isArray(result.items)) return { rows: result.items, total: totalOrFallback(result.total, result.items.length) };
      if (result && Array.isArray(result.results)) return { rows: result.results, total: totalOrFallback(result.total, result.results.length) };
      return { rows: [], total: 0 };
    }
  };

  window.AdminApi = Api;
})();
