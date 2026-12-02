/* ==========================================================================
   APP — state, screens and interactions.
   Everything brand- or environment-specific comes from window.ADMIN_CONFIG.
   ========================================================================== */
(function () {
  "use strict";

  const CONFIG = window.ADMIN_CONFIG;
  const Api = window.AdminApi;
  const SETTINGS = CONFIG.settings || {};
  const BRAND = CONFIG.brand || {};

  /* ---------- helpers ---------- */
  const $ = function (sel, root) { return (root || document).querySelector(sel); };
  const $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  const esc = function (value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  };
  const fmtNum = function (value) { return Number(value || 0).toLocaleString(); };
  const fmtDate = function (value) {
    if (!value) return "";
    const date = new Date(value);
    if (isNaN(date.getTime())) return String(value);
    return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  };
  const currency = function () { return SETTINGS.currency || "$"; };
  const fmtMoney = function (value) {
    return currency() + Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  const fmtMoneyShort = function (value) {
    const n = Number(value) || 0;
    return currency() + (n >= 1000 ? (n / 1000).toFixed(1) + "k" : Math.round(n));
  };

  function applyTheme() {
    const root = document.documentElement;
    if (CONFIG.theme) {
      if (CONFIG.theme.accent) root.style.setProperty("--accent", CONFIG.theme.accent);
      if (CONFIG.theme.accent2) root.style.setProperty("--accent-2", CONFIG.theme.accent2);
    }
    document.title = BRAND.title || BRAND.name || "Admin Dashboard";
  }

  /* ---------- state ---------- */
  const state = {
    view: "overview",
    resource: null,
    q: "",
    sort: null,
    page: 1,
    perPage: Number(SETTINGS.perPage) || 8,
    cache: {},
    authed: SETTINGS.demoMode ? true : !!Api.token()
  };

  const resByName = function (name) {
    return CONFIG.resources.find(function (resource) { return resource.name === name; });
  };

  const TONES = {
    paid: "ok", active: "ok", resolved: "ok", delivered: "ok", complete: "ok",
    pending: "warn", invited: "warn", open: "warn", draft: "warn",
    refunded: "bad", suspended: "bad", urgent: "bad", failed: "bad", cancelled: "bad"
  };
  const tone = function (value) { return TONES[String(value).toLowerCase()] || "neutral"; };
  const badge = function (text, kind) {
    return '<span class="badge ' + (kind || "neutral") + '">' + esc(text) + "</span>";
  };

  function pageTitle() {
    if (state.view === "overview") return "Overview";
    if (state.view === "settings") return "Settings";
    const resource = resByName(state.resource);
    return resource ? resource.label : "";
  }

  function pageSubtitle() {
    if (state.view === "overview") return "A snapshot of your workspace.";
    if (state.view === "settings") return "Connection and data settings.";
    const resource = resByName(state.resource);
    return resource ? "Manage " + resource.label.toLowerCase() + "." : "";
  }

  /* ---------- shell ---------- */
  function renderApp() {
    const app = $("#app");
    if (!state.authed) { app.innerHTML = loginView(); return; }
    app.innerHTML = shellView();
  }

  function loginView() {
    const demo = !!SETTINGS.demoMode;
    return '<div class="login"><div class="card" style="width:min(420px,100%);padding:30px">'
      + '<div class="brand" style="padding:0 0 20px"><div class="logo">' + esc(BRAND.logoText || (BRAND.name || "A").charAt(0)) + '</div>'
      + '<div><b>' + esc(BRAND.name || "Admin") + '</b><small>' + esc(BRAND.tagline || "Admin access") + '</small></div></div>'
      + '<form data-form="login">'
      + '<div class="field"><label class="fl" for="login-email">Email</label>'
      + '<input id="login-email" name="email" type="email" required placeholder="you@company.com" autocomplete="username"></div>'
      + '<div class="field"><label class="fl" for="login-password">Password</label>'
      + '<input id="login-password" name="password" type="password" required placeholder="Your password" autocomplete="current-password"></div>'
      + '<button class="btn primary" type="submit" style="width:100%;margin-top:6px">Sign in</button>'
      + '</form>'
      + (demo ? '<button class="btn ghost" data-act="demo-login" style="width:100%;margin-top:10px">Continue in demo</button>' : "")
      + '<p class="muted" style="font-size:12px;margin:14px 0 0;text-align:center">'
      + (demo ? "Demo mode — any email and password work." : "Signs in through the login endpoint in js/config.js.") + '</p>'
      + '</div></div>';
  }

  function shellView() {
    const active = state.view;
    const demo = !!SETTINGS.demoMode;
    const navResources = CONFIG.resources.map(function (resource) {
      const on = active === "resource" && state.resource === resource.name;
      return '<a href="#" data-act="nav" data-view="resource" data-res="' + esc(resource.name) + '" class="' + (on ? "active" : "") + '">'
        + '<span class="ico">' + (resource.icon || "\u2022") + "</span> " + esc(resource.label) + "</a>";
    }).join("");
    return '<div class="layout">'
      + '<aside class="sidebar">'
      + '<div class="brand"><div class="logo">' + esc(BRAND.logoText || (BRAND.name || "A").charAt(0)) + '</div>'
      + '<div><b>' + esc(BRAND.name || "Admin") + '</b><small>' + (demo ? "Demo workspace" : "Connected workspace") + '</small></div></div>'
      + '<nav class="nav">'
      + '<a href="#" data-act="nav" data-view="overview" class="' + (active === "overview" ? "active" : "") + '"><span class="ico">\u25EB</span> Overview</a>'
      + '<div class="nav-label">Manage</div>' + navResources
      + '<div class="nav-label">System</div>'
      + '<a href="#" data-act="nav" data-view="settings" class="' + (active === "settings" ? "active" : "") + '"><span class="ico">\u2699</span> Settings</a>'
      + '</nav>'
      + '<div class="foot"><div>' + (demo ? "Demo mode \u2014 sample data" : "Live mode") + '</div>'
      + '<div style="margin-top:6px"><a href="#" data-act="logout">Sign out</a></div></div>'
      + '</aside>'
      + '<main class="main">'
      + '<div class="topbar"><div><h1>' + esc(pageTitle()) + '</h1><p>' + esc(pageSubtitle()) + '</p></div>'
      + '<div class="top-actions"><span class="badge ' + (demo ? "warn" : "ok") + '">' + (demo ? "DEMO" : "LIVE") + '</span>'
      + '<button class="btn" data-act="refresh">\u21BB Refresh</button></div></div>'
      + '<section id="view">' + viewBody() + '</section>'
      + '</main></div>';
  }

  function viewBody() {
    if (state.view === "overview") return overviewHtml();
    if (state.view === "settings") return settingsHtml();
    const resource = resByName(state.resource);
    return resource ? resourceHtml(resource) : "";
  }

  /* ---------- overview ---------- */
  function overviewHtml() {
    const orders = state.cache.orders;
    if (!orders) {
      const skeleton = '<div class="card stat"><div class="skel" style="height:12px;width:60%"></div>'
        + '<div class="skel" style="height:26px;width:40%;margin-top:12px"></div></div>';
      return '<div class="grid stats">' + skeleton + skeleton + skeleton + skeleton + '</div>'
        + '<div class="grid two" style="margin-top:16px"><div class="card"><div class="skel" style="height:210px"></div></div>'
        + '<div class="card"><div class="skel" style="height:210px"></div></div></div>';
    }
    const users = state.cache.users || [];
    const tickets = state.cache.tickets || [];
    const paid = orders.filter(function (order) { return order.status !== "refunded"; });
    const revenue = paid.reduce(function (sum, order) { return sum + (Number(order.amount) || 0); }, 0);
    const activeUsers = users.filter(function (user) { return String(user.status).toLowerCase() === "active"; }).length;
    const openTickets = tickets.filter(function (ticket) { return String(ticket.status).toLowerCase() === "open"; }).length;

    return '<div class="grid stats">'
      + statCard("Revenue", esc(fmtMoney(revenue)), "All paid orders", true)
      + statCard("Orders", esc(fmtNum(orders.length)), "Recent activity", false)
      + statCard("Active users", esc(fmtNum(activeUsers)), users.length + " total", false)
      + statCard("Open tickets", esc(fmtNum(openTickets)), tickets.length + " total", false)
      + '</div>'
      + '<div class="grid two" style="margin-top:16px">'
      + '<div class="card"><h2>Revenue \u2014 last 6 months</h2>' + barChart(revenueByMonth(orders)) + '</div>'
      + '<div class="card"><h2>Order status</h2>' + breakdownHtml(orders) + '</div>'
      + '</div>'
      + '<div class="card" style="margin-top:16px"><h2>Recent orders</h2>' + recentOrders(orders) + '</div>';
  }

  function statCard(label, value, note, up) {
    return '<div class="card stat"><div class="k">' + esc(label) + '</div><div class="v">' + value + '</div>'
      + '<div class="d' + (up ? " up" : "") + '">' + esc(note) + '</div></div>';
  }

  function revenueByMonth(orders) {
    const points = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
      points.push({
        key: date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0"),
        label: date.toLocaleDateString(undefined, { month: "short" }),
        value: 0
      });
    }
    const index = {};
    points.forEach(function (point) { index[point.key] = point; });
    orders.forEach(function (order) {
      const key = String(order.date || "").slice(0, 7);
      if (index[key] && order.status !== "refunded") index[key].value += Number(order.amount) || 0;
    });
    return points;
  }

  function barChart(points) {
    const W = 680, H = 240, padL = 46, padR = 14, padT = 22, padB = 34;
    const max = Math.max.apply(null, points.map(function (point) { return point.value; }).concat([1]));
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;
    const step = innerW / points.length;
    const barWidth = step * 0.5;
    const bars = points.map(function (point, i) {
      const height = Math.max((point.value / max) * innerH, point.value > 0 ? 3 : 0);
      const x = padL + step * i + (step - barWidth) / 2;
      const y = padT + innerH - height;
      return '<g>'
        + '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barWidth.toFixed(1) + '" height="' + height.toFixed(1) + '" rx="6" fill="url(#barGradient)"/>'
        + '<text x="' + (x + barWidth / 2).toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" fill="#8b9bb4" font-size="11">' + esc(point.label) + '</text>'
        + (point.value > 0 ? '<text x="' + (x + barWidth / 2).toFixed(1) + '" y="' + (y - 7).toFixed(1) + '" text-anchor="middle" fill="#cdd8e8" font-size="10">' + esc(fmtMoneyShort(point.value)) + '</text>' : "")
        + '</g>';
    }).join("");
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Revenue by month">'
      + '<defs><linearGradient id="barGradient" x1="0" y1="0" x2="0" y2="1">'
      + '<stop offset="0" stop-color="#6f9bff"/><stop offset="1" stop-color="#7c5cff" stop-opacity=".55"/>'
      + '</linearGradient></defs>'
      + '<line x1="' + padL + '" y1="' + (padT + innerH) + '" x2="' + (W - padR) + '" y2="' + (padT + innerH) + '" stroke="#1f2a3a"/>'
      + bars + '</svg>';
  }

  function breakdownHtml(orders) {
    const groups = {};
    orders.forEach(function (order) {
      const key = order.status || "unknown";
      groups[key] = (groups[key] || 0) + 1;
    });
    const entries = Object.keys(groups)
      .map(function (key) { return [key, groups[key]]; })
      .sort(function (a, b) { return b[1] - a[1]; });
    if (!entries.length) return '<p class="muted">No orders yet.</p>';
    const total = orders.length || 1;
    return entries.map(function (entry) {
      const pct = (entry[1] / total) * 100;
      return '<div style="margin-bottom:14px">'
        + '<div style="display:flex;justify-content:space-between;align-items:center;font-size:12.5px;margin-bottom:6px">'
        + badge(entry[0], tone(entry[0]))
        + '<span class="muted">' + entry[1] + ' \u00B7 ' + Math.round(pct) + '%</span></div>'
        + '<div style="height:7px;background:#0d1520;border-radius:99px;overflow:hidden">'
        + '<div style="height:100%;width:' + pct.toFixed(1) + '%;background:linear-gradient(90deg,#5b8cff,#7c5cff);border-radius:99px"></div>'
        + '</div></div>';
    }).join("");
  }

  function recentOrders(orders) {
    const rows = orders.slice()
      .sort(function (a, b) { return String(b.date || "").localeCompare(String(a.date || "")); })
      .slice(0, 5);
    if (!rows.length) return '<p class="muted">No orders yet.</p>';
    return '<div class="table-wrap"><table style="min-width:520px"><thead><tr>'
      + '<th style="cursor:default">Order</th><th style="cursor:default">Customer</th><th style="cursor:default">Amount</th>'
      + '<th style="cursor:default">Status</th><th style="cursor:default">Date</th></tr></thead><tbody>'
      + rows.map(function (order) {
        return '<tr><td>' + esc(order.id) + '</td><td>' + esc(order.customer) + '</td><td>' + esc(fmtMoney(order.amount)) + '</td>'
          + '<td>' + badge(order.status, tone(order.status)) + '</td>'
          + '<td class="muted">' + esc(fmtDate(order.date)) + '</td></tr>';
      }).join("")
      + '</tbody></table></div>';
  }

  /* ---------- resource list ---------- */
  function resourceHtml(resource) {
    const loaded = state.cache[resource.name] !== undefined;
    return '<div class="toolbar">'
      + '<div class="search"><span>\u2315</span><input id="search" placeholder="Search ' + esc(resource.label.toLowerCase()) + '\u2026" value="' + esc(state.q) + '" autocomplete="off"></div>'
      + '<button class="btn primary" data-act="new">+ New ' + esc(resource.singular || resource.label.replace(/s$/, "")) + '</button>'
      + '</div>'
      + '<div id="table-area">' + (loaded ? tableHtml(resource) : skeletonTable()) + '</div>';
  }

  function filteredRows(resource) {
    const rows = state.cache[resource.name] || [];
    const query = state.q.trim().toLowerCase();
    if (!query) return rows;
    const keys = resource.searchFields || resource.fields.map(function (field) { return field.key; });
    return rows.filter(function (row) {
      return keys.some(function (key) {
        return String(row[key] == null ? "" : row[key]).toLowerCase().indexOf(query) >= 0;
      });
    });
  }

  function sortedRows(resource) {
    const rows = filteredRows(resource);
    const sort = state.sort || resource.defaultSort;
    if (!sort) return rows;
    const field = resource.fields.find(function (item) { return item.key === sort.key; });
    const direction = sort.dir === "desc" ? -1 : 1;
    return rows.slice().sort(function (a, b) {
      let left = a[sort.key];
      let right = b[sort.key];
      if (field && (field.type === "number" || field.money)) { left = Number(left) || 0; right = Number(right) || 0; }
      else if (field && field.type === "date") { left = Date.parse(left) || 0; right = Date.parse(right) || 0; }
      else { left = String(left == null ? "" : left).toLowerCase(); right = String(right == null ? "" : right).toLowerCase(); }
      return left < right ? -1 * direction : left > right ? 1 * direction : 0;
    });
  }

  function cellValue(field, row) {
    const value = row[field.key];
    if (value === undefined || value === null || value === "") return '<span class="muted">\u2014</span>';
    if (field.type === "boolean") return value ? badge("Yes", "ok") : badge("No", "neutral");
    if (field.type === "select") return badge(value, tone(value));
    if (field.type === "date") return '<span class="muted">' + esc(fmtDate(value)) + '</span>';
    if (field.type === "number") return esc(field.money ? fmtMoney(value) : fmtNum(value));
    if (field.type === "email") return '<a href="mailto:' + esc(value) + '">' + esc(value) + '</a>';
    const text = String(value);
    return esc(text.length > 48 ? text.slice(0, 45) + "\u2026" : text);
  }

  function tableHtml(resource) {
    const all = sortedRows(resource);
    const total = all.length;
    const perPage = state.perPage;
    const pages = Math.max(1, Math.ceil(total / perPage));
    if (state.page > pages) state.page = pages;
    if (state.page < 1) state.page = 1;
    const start = (state.page - 1) * perPage;
    const rows = all.slice(start, start + perPage);
    const columns = resource.fields.filter(function (field) { return !field.hideInTable; });
    const currentSort = state.sort || resource.defaultSort || {};

    const head = columns.map(function (field) {
      const active = currentSort.key === field.key;
      return '<th data-act="sort" data-key="' + esc(field.key) + '">' + esc(field.label)
        + (active ? '<span class="arrow">' + (currentSort.dir === "desc" ? "\u25BC" : "\u25B2") + '</span>' : "")
        + '</th>';
    }).join("") + '<th style="text-align:right;cursor:default">Actions</th>';

    let body;
    if (rows.length) {
      body = rows.map(function (row) {
        const id = row[resource.idField];
        return '<tr>'
          + columns.map(function (field) { return '<td>' + cellValue(field, row) + '</td>'; }).join("")
          + '<td class="actions">'
          + '<button class="btn sm" data-act="edit" data-id="' + esc(id) + '">Edit</button>'
          + '<button class="btn sm danger" data-act="del" data-id="' + esc(id) + '">Delete</button>'
          + '</td></tr>';
      }).join("");
    } else {
      body = '<tr><td colspan="' + (columns.length + 1) + '"><div class="empty"><div class="ico">\u25CC</div>'
        + '<p>' + (state.q ? "No results for \u201C" + esc(state.q) + "\u201D" : "Nothing here yet.") + '</p>'
        + (state.q ? "" : '<button class="btn primary" data-act="new">Create the first one</button>')
        + '</div></td></tr>';
    }

    return '<div class="table-wrap"><table><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div>'
      + '<div class="pager"><span class="muted">'
      + (total ? "Showing " + (start + 1) + "\u2013" + Math.min(start + perPage, total) + " of " + total : "0 records")
      + '</span><div style="display:flex;gap:6px;align-items:center">'
      + '<button class="btn sm" data-act="page" data-page="' + (state.page - 1) + '"' + (state.page <= 1 ? " disabled" : "") + '>\u2039 Prev</button>'
      + '<span class="btn sm ghost" style="pointer-events:none">' + state.page + " / " + pages + '</span>'
      + '<button class="btn sm" data-act="page" data-page="' + (state.page + 1) + '"' + (state.page >= pages ? " disabled" : "") + '>Next \u203A</button>'
      + '</div></div>';
  }

  function skeletonTable() {
    const row = '<div class="skel" style="height:36px;margin-bottom:8px"></div>';
    return '<div class="table-wrap" style="padding:14px">' + row + row + row + row + row + row + '</div>';
  }

  function refreshTable() {
    const area = $("#table-area");
    const resource = resByName(state.resource);
    if (!area || !resource) return;
    area.innerHTML = state.cache[resource.name] !== undefined ? tableHtml(resource) : skeletonTable();
  }

  /* ---------- settings ---------- */
  function settingsHtml() {
    const api = CONFIG.api;
    const rows = [
      ["Mode", SETTINGS.demoMode ? "Demo \u2014 sample data in this browser" : "Live API"],
      ["Base URL", api.baseUrl],
      ["Auth type", api.auth.type],
      ["List endpoint", api.endpoints.list],
      ["Create endpoint", api.endpoints.create],
      ["Update method", (api.methods && api.methods.update) || "PATCH"],
      ["Login endpoint", api.endpoints.login]
    ].map(function (row) {
      return '<div class="kv"><span>' + esc(row[0]) + '</span><code>' + esc(row[1]) + '</code></div>';
    }).join("");

    return '<div class="grid two">'
      + '<div class="card"><h2>Connection</h2>' + rows
      + '<div style="margin-top:16px;display:flex;gap:8px;flex-wrap:wrap">'
      + '<button class="btn" data-act="test">Test connection</button>'
      + '<button class="btn" data-act="refresh">Reload data</button></div>'
      + '<p class="muted" style="font-size:12.5px;margin:14px 0 0;line-height:1.6">To point this dashboard at your own platform, open <code>js/config.js</code>, change the <code>api</code> block, and set <code>settings.demoMode</code> to <code>false</code>.</p></div>'
      + '<div class="card"><h2>API token</h2>'
      + '<p class="muted" style="font-size:12.5px;margin-top:0">Only used in live mode. It is stored in this browser and never uploaded anywhere.</p>'
      + '<div class="field"><label class="fl" for="token-input">Token</label>'
      + '<input id="token-input" type="password" placeholder="Paste your token\u2026" value="' + esc(Api.token()) + '"></div>'
      + '<div style="display:flex;gap:8px"><button class="btn primary" data-act="save-token">Save token</button>'
      + '<button class="btn danger" data-act="clear-token">Clear</button></div></div>'
      + '</div>'
      + '<div class="card" style="margin-top:16px"><h2>Demo data</h2>'
      + '<p class="muted" style="font-size:12.5px;margin-top:0">Demo edits stay in this browser. Reset to bring back the original sample records.</p>'
      + '<button class="btn" data-act="reset">Reset demo data</button></div>';
  }

  /* ---------- feedback ---------- */
  function toast(message, kind) {
    const wrap = $("#toasts");
    if (!wrap) return;
    const element = document.createElement("div");
    element.className = "toast " + (kind === "error" ? "error" : kind === "ok" ? "ok" : "");
    element.textContent = message;
    wrap.appendChild(element);
    setTimeout(function () {
      element.style.transition = ".25s";
      element.style.opacity = "0";
      element.style.transform = "translateY(6px)";
      setTimeout(function () { element.remove(); }, 260);
    }, 3400);
  }

  function closeModal() {
    $$(".overlay").forEach(function (overlay) { overlay.remove(); });
  }

  /* ---------- loading ---------- */
  async function openOverview() {
    state.view = "overview";
    state.resource = null;
    renderApp();

    const names = ["orders", "users", "tickets", "products"].filter(function (name) {
      return !!resByName(name);
    });
    state.cache.orders = state.cache.orders || [];

    if (!names.length) {
      const view = $("#view");
      if (view) view.innerHTML = overviewHtml();
      return;
    }

    const results = await Promise.allSettled(names.map(function (name) { return Api.list(name); }));
    let failures = 0;
    names.forEach(function (name, index) {
      const result = results[index];
      if (result.status === "fulfilled") {
        state.cache[name] = Api.normalizeList(result.value).rows;
      } else {
        state.cache[name] = [];
        failures += 1;
      }
    });

    const view = $("#view");
    if (view) view.innerHTML = overviewHtml();
    if (failures) toast("Some sections could not be loaded.", "error");
  }

  async function openResource(name) {
    state.view = "resource";
    state.resource = name;
    state.q = "";
    state.page = 1;
    state.sort = null;
    renderApp();
    await loadResource(name);
  }

  async function loadResource(name) {
    const resource = resByName(name);
    if (!resource) return;
    try {
      state.cache[name] = Api.normalizeList(await Api.list(name)).rows;
    } catch (error) {
      state.cache[name] = [];
      toast("Couldn't load " + resource.label + ": " + error.message, "error");
    }
    refreshTable();
  }

  function findRow(resource, id) {
    return (state.cache[resource.name] || []).find(function (row) {
      return String(row[resource.idField]) === String(id);
    });
  }

  /* ---------- form ---------- */
  function fieldInput(field, value) {
    const id = "field-" + field.key;
    const current = value == null ? (field.default == null ? "" : field.default) : value;

    if (field.type === "select") {
      return '<select id="' + id + '" name="' + esc(field.key) + '"' + (field.required ? " required" : "") + ">"
        + (field.options || []).map(function (option) {
            return '<option value="' + esc(option) + '"' + (String(current) === String(option) ? " selected" : "") + ">" + esc(option) + "</option>";
          }).join("")
        + "</select>";
    }
    if (field.type === "boolean") {
      return '<label class="check"><input type="checkbox" id="' + id + '" name="' + esc(field.key) + '"'
        + (current ? " checked" : "") + "> Enabled</label>";
    }
    if (field.type === "textarea") {
      return '<textarea id="' + id + '" name="' + esc(field.key) + '" rows="3">' + esc(current) + "</textarea>";
    }

    const type = field.type === "number" ? "number" : field.type === "email" ? "email" : field.type === "date" ? "date" : "text";
    return '<input id="' + id + '" name="' + esc(field.key) + '" type="' + type + '" value="' + esc(current) + '"'
      + (field.required ? " required" : "")
      + (field.step ? ' step="' + esc(field.step) + '"' : "") + ">";
  }

  function openForm(mode, resource, row) {
    closeModal();
    const editing = mode === "edit";
    const fields = resource.fields.filter(function (field) { return !field.readOnly && !field.hideInForm; });

    const body = fields.map(function (field) {
      const wide = field.type === "textarea" || field.type === "boolean";
      return '<div class="field' + (wide ? " wide" : "") + '">'
        + '<label class="fl" for="field-' + esc(field.key) + '">' + esc(field.label)
        + (field.required ? ' <span style="color:#ff9b9b">*</span>' : "") + "</label>"
        + fieldInput(field, editing ? row[field.key] : field.default)
        + "</div>";
    }).join("");

    const title = (editing ? "Edit " : "New ") + (resource.singular || resource.label.replace(/s$/, ""));
    document.body.insertAdjacentHTML("beforeend",
      '<div class="overlay" data-overlay="1"><div class="modal">'
      + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">'
      + '<h3 style="margin:0;font-size:16px">' + esc(title) + "</h3>"
      + '<button type="button" class="btn sm ghost" data-act="close-modal" aria-label="Close">\u2715</button></div>'
      + '<form data-form="record" data-mode="' + mode + '" data-res="' + esc(resource.name) + '" data-id="'
      + (editing ? esc(row[resource.idField]) : "") + '">'
      + '<div class="form-grid">' + body + "</div>"
      + '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:20px">'
      + '<button type="button" class="btn ghost" data-act="close-modal">Cancel</button>'
      + '<button type="submit" class="btn primary">' + (editing ? "Save changes" : "Create") + "</button>"
      + "</div></form></div></div>");

    const first = $(".modal input, .modal select, .modal textarea");
    if (first) first.focus();
  }

  function confirmDelete(resource, id) {
    closeModal();
    const row = findRow(resource, id) || {};
    const labelField = resource.fields.filter(function (field) {
      return !field.hideInTable && field.key !== resource.idField;
    })[0];
    const label = labelField ? row[labelField.key] : id;
    document.body.insertAdjacentHTML("beforeend",
      '<div class="overlay" data-overlay="1"><div class="modal" style="width:min(420px,100%)">'
      + '<h3 style="margin:0 0 8px;font-size:16px">Delete this record?</h3>'
      + '<p class="muted" style="margin:0 0 18px;font-size:13px">This permanently removes '
      + '<b style="color:#e5ecf5">' + esc(label == null ? id : label) + "</b>. It cannot be undone.</p>"
      + '<div style="display:flex;justify-content:flex-end;gap:8px">'
      + '<button class="btn ghost" data-act="close-modal">Cancel</button>'
      + '<button class="btn danger" data-act="confirm-delete" data-res="' + esc(resource.name)
      + '" data-id="' + esc(id) + '">Delete</button>'
      + "</div></div></div>");
  }

  /* ---------- actions ---------- */
  async function doLogin(form) {
    const button = form.querySelector('button[type="submit"]');
    const email = form.elements.email.value.trim();
    const password = form.elements.password.value;
    button.disabled = true;
    button.textContent = "Signing in\u2026";
    try {
      if (!SETTINGS.demoMode) await Api.login(email, password);
      state.authed = true;
      await openOverview();
    } catch (error) {
      toast("Sign-in failed: " + error.message, "error");
      button.disabled = false;
      button.textContent = "Sign in";
    }
  }

  async function saveRecord(form) {
    const resource = resByName(form.dataset.res);
    if (!resource) return;
    const mode = form.dataset.mode;
    const payload = {};

    resource.fields.forEach(function (field) {
      if (field.readOnly || field.hideInForm) return;
      const element = form.elements[field.key];
      if (!element) return;
      if (field.type === "boolean") payload[field.key] = element.checked;
      else if (field.type === "number") payload[field.key] = element.value === "" ? null : Number(element.value);
      else payload[field.key] = element.value;
    });

    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    button.textContent = "Saving\u2026";

    try {
      if (mode === "edit") await Api.update(resource.name, form.dataset.id, payload);
      else await Api.create(resource.name, payload);
      closeModal();
      toast(mode === "edit" ? "Changes saved" : "Record created", "ok");
      await loadResource(resource.name);
    } catch (error) {
      toast("Save failed: " + error.message, "error");
      button.disabled = false;
      button.textContent = mode === "edit" ? "Save changes" : "Create";
    }
  }

  document.addEventListener("click", async function (event) {
    if (event.target.classList && event.target.classList.contains("overlay")) { closeModal(); return; }

    const trigger = event.target.closest("[data-act]");
    if (!trigger) return;
    event.preventDefault();
    const action = trigger.dataset.act;

    if (action === "close-modal") { closeModal(); return; }

    if (action === "nav") {
      const view = trigger.dataset.view;
      if (view === "overview") { await openOverview(); return; }
      if (view === "settings") { state.view = "settings"; state.resource = null; renderApp(); return; }
      await openResource(trigger.dataset.res);
      return;
    }

    if (action === "new") {
      const resource = resByName(state.resource);
      if (resource) openForm("create", resource, null);
      return;
    }

    if (action === "edit") {
      const resource = resByName(state.resource);
      const row = resource ? findRow(resource, trigger.dataset.id) : null;
      if (resource && row) openForm("edit", resource, row);
      return;
    }

    if (action === "del") {
      const resource = resByName(state.resource);
      if (resource) confirmDelete(resource, trigger.dataset.id);
      return;
    }

    if (action === "page") {
      state.page = Number(trigger.dataset.page) || 1;
      refreshTable();
      return;
    }

    if (action === "sort") {
      const resource = resByName(state.resource);
      if (!resource) return;
      const key = trigger.dataset.key;
      const current = state.sort || resource.defaultSort;
      state.sort = current && current.key === key
        ? { key: key, dir: current.dir === "desc" ? "asc" : "desc" }
        : { key: key, dir: "asc" };
      refreshTable();
      return;
    }

    if (action === "refresh") {
      if (state.view === "overview") { await openOverview(); return; }
      if (state.view === "resource") {
        state.cache[state.resource] = undefined;
        refreshTable();
        await loadResource(state.resource);
        return;
      }
      renderApp();
      return;
    }

    if (action === "logout") {
      Api.clearToken();
      state.authed = false;
      state.cache = {};
      state.view = "overview";
      state.resource = null;
      renderApp();
      return;
    }

    if (action === "demo-login") {
      state.authed = true;
      await openOverview();
      return;
    }

    if (action === "test") {
      trigger.disabled = true;
      const resource = CONFIG.resources[0];
      try {
        const result = await Api.list(resource.name);
        const count = Api.normalizeList(result).rows.length;
        toast("Connected \u2014 " + resource.name + " responded (" + count + " rows).", "ok");
      } catch (error) {
        toast("Connection failed: " + error.message, "error");
      }
      trigger.disabled = false;
      return;
    }

    if (action === "save-token") {
      const input = $("#token-input");
      Api.setToken(input ? input.value.trim() : "");
      toast("Token saved", "ok");
      return;
    }

    if (action === "clear-token") {
      Api.clearToken();
      const input = $("#token-input");
      if (input) input.value = "";
      toast("Token cleared", "ok");
      return;
    }

    if (action === "reset") {
      Api.resetDemo();
      state.cache = {};
      toast("Demo data reset", "ok");
      if (state.view === "overview") { await openOverview(); return; }
      if (state.resource) await loadResource(state.resource);
      return;
    }

    if (action === "confirm-delete") {
      const resource = resByName(trigger.dataset.res);
      if (!resource) return;
      try {
        await Api.remove(resource.name, trigger.dataset.id);
        closeModal();
        toast("Record deleted", "ok");
        await loadResource(resource.name);
      } catch (error) {
        toast("Delete failed: " + error.message, "error");
      }
    }
  });

  document.addEventListener("input", function (event) {
    if (event.target.id !== "search" || !state.resource) return;
    state.q = event.target.value;
    state.page = 1;
    const resource = resByName(state.resource);
    const area = $("#table-area");
    if (resource && area) area.innerHTML = tableHtml(resource);
  });

  document.addEventListener("submit", function (event) {
    const form = event.target;
    if (form.dataset.form === "login") { event.preventDefault(); doLogin(form); return; }
    if (form.dataset.form === "record") { event.preventDefault(); saveRecord(form); }
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") closeModal();
  });

  function init() {
    applyTheme();
    renderApp();
    if (state.authed) openOverview();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
