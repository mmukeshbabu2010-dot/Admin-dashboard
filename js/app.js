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
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));
  const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
  ));
  const fmtNum = (value) => Number(value || 0).toLocaleString();
  const fmtDate = (value) => {
    if (!value) return "";
    const date = new Date(value);
    if (isNaN(date.getTime())) return String(value);
    return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  };
  const currency = () => SETTINGS.currency || "$";
  const fmtMoney = (value) => currency() + Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtMoneyShort = (value) => {
    const n = Number(value) || 0;
    return currency() + (n >= 1000 ? (n / 1000).toFixed(1) + "k" : Math.round(n));
  };
  const initials = (text) => {
    const parts = String(text || "?").trim().split(/\s+/);
    return ((parts[0] || "?")[0] + (parts[1] ? parts[1][0] : "")).toUpperCase();
  };

  /* ---------- icons ---------- */
  const ICONS = {
    overview: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19c.5-2.8 2.8-4.4 5.5-4.4s5 1.6 5.5 4.4"/><path d="M16 5.2a3 3 0 0 1 0 5.6"/><path d="M17.6 14.9c1.6.5 2.8 1.8 3.1 3.5"/>',
    orders: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    products: '<path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5v-9Z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
    tickets: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9.5h7M7 13.5h10M7 17h5"/>',
    settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    inbox: '<path d="M4 13h4l1.5 3h5L16 13h4"/><path d="M5.5 5.5h13L20 13v6H4v-6l1.5-7.5Z"/>',
    box: '<rect x="3" y="3" width="18" height="18" rx="2"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    folder: '<path d="M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6Z"/>',
    file: '<path d="M6 3h8l4 4v14H6V3Z"/><path d="M14 3v4h4"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z"/>',
    dot: '<circle cx="12" cy="12" r="3"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.2-4.2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    left: '<path d="m14 6-6 6 6 6"/>',
    right: '<path d="m10 6 6 6-6 6"/>',
    up: '<path d="m6 14 6-6 6 6"/>',
    down: '<path d="m6 10 6 6 6-6"/>',
    edit: '<path d="M4 20h4l9.5-9.5-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
    trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l.9 13h9.2l.9-13"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    logout: '<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4"/><path d="m15 8 4 4-4 4M9 12h10"/>',
    check: '<path d="m5 12 4.5 4.5L19 7"/>',
    alert: '<path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 9v5M12 17h.01"/>'
  };
  const icon = (name, size) => {
    const body = ICONS[name] || ICONS.dot;
    return '<svg class="icon" width="' + (size || 18) + '" height="' + (size || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + "</svg>";
  };

  function applyTheme() {
    const root = document.documentElement;
    const accent = CONFIG.theme && CONFIG.theme.accent;
    if (accent) {
      root.style.setProperty("--accent", accent);
      const hex = String(accent).replace("#", "");
      if (/^[0-9a-f]{6}$/i.test(hex)) {
        const r = parseInt(hex.slice(0, 2), 16);
        const g = parseInt(hex.slice(2, 4), 16);
        const b = parseInt(hex.slice(4, 6), 16);
        root.style.setProperty("--accent-ring", "rgba(" + r + "," + g + "," + b + ",.12)");
      }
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

  const resByName = (name) => CONFIG.resources.find((resource) => resource.name === name);

  const TONES = {
    paid: "ok", active: "ok", resolved: "ok", delivered: "ok", complete: "ok", published: "ok",
    pending: "warn", invited: "warn", open: "warn", draft: "warn",
    refunded: "bad", suspended: "bad", urgent: "bad", failed: "bad", cancelled: "bad"
  };
  const tone = (value) => TONES[String(value).toLowerCase()] || "neutral";
  const chip = (text, kind) => '<span class="status ' + (kind || "neutral") + '">' + esc(text) + "</span>";

  const rangeLabel = () => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    const month = (d) => d.toLocaleDateString(undefined, { month: "short" });
    return month(start) + " – " + month(now) + " " + now.getFullYear();
  };

  function pageTitle() {
    if (state.view === "overview") return "Overview";
    if (state.view === "settings") return "Settings";
    const resource = resByName(state.resource);
    return resource ? resource.label : "";
  }

  function pageSubtitle() {
    if (state.view === "overview") return rangeLabel();
    if (state.view === "settings") return "Connection and data";
    const resource = resByName(state.resource);
    if (!resource) return "";
    const rows = state.cache[resource.name];
    if (rows === undefined) return "Loading…";
    return rows.length + (rows.length === 1 ? " record" : " records");
  }

  function updateSub() {
    const sub = $(".sub");
    if (sub) sub.textContent = pageSubtitle();
  }

  /* ---------- shell ---------- */
  function renderApp() {
    const app = $("#app");
    if (!state.authed) { app.innerHTML = loginView(); return; }
    app.innerHTML = shellView();
  }

  function loginView() {
    const demo = !!SETTINGS.demoMode;
    return '<div class="login"><div class="login-card">'
      + '<div class="brand" style="padding:0 0 20px"><span class="logo">' + esc(BRAND.logoText || (BRAND.name || "A").charAt(0)) + "</span>"
      + '<span class="brand-text"><b>' + esc(BRAND.name || "Admin") + "</b><small>" + esc(BRAND.tagline || "Admin access") + "</small></span></div>"
      + '<form data-form="login">'
      + '<div class="field"><label class="field-label" for="login-email">Email</label>'
      + '<input id="login-email" name="email" type="email" required placeholder="you@company.com" autocomplete="username"></div>'
      + '<div class="field"><label class="field-label" for="login-password">Password</label>'
      + '<input id="login-password" name="password" type="password" required placeholder="Your password" autocomplete="current-password"></div>'
      + '<button class="btn primary" type="submit" style="width:100%;height:36px">Sign in</button>'
      + "</form>"
      + (demo ? '<button class="btn ghost" data-act="demo-login" style="width:100%;margin-top:8px">Continue in demo</button>' : "")
      + '<p class="login-foot">' + (demo ? "Demo mode — any email and password work." : "Signs in through the login endpoint in js/config.js.") + "</p>"
      + "</div></div>";
  }

  function shellView() {
    const active = state.view;
    const demo = !!SETTINGS.demoMode;
    const nav = CONFIG.resources.map((resource) => {
      const on = active === "resource" && state.resource === resource.name;
      return '<a href="#" class="nav-item' + (on ? " active" : "") + '" data-act="nav" data-view="resource" data-res="' + esc(resource.name) + '">'
        + '<span class="nav-icon">' + icon(resource.icon || "dot", 17) + "</span>" + esc(resource.label) + "</a>";
    }).join("");
    return '<div class="app">'
      + '<aside class="sidebar">'
      + '<div class="brand"><span class="logo">' + esc(BRAND.logoText || (BRAND.name || "A").charAt(0)) + "</span>"
      + '<span class="brand-text"><b>' + esc(BRAND.name || "Admin") + "</b><small>" + (demo ? "Demo workspace" : "Live workspace") + "</small></span></div>"
      + '<nav class="nav">'
      + '<a href="#" class="nav-item' + (active === "overview" ? " active" : "") + '" data-act="nav" data-view="overview"><span class="nav-icon">' + icon("overview", 17) + "</span>Overview</a>"
      + '<p class="nav-label">Manage</p>' + nav
      + '<p class="nav-label">System</p>'
      + '<a href="#" class="nav-item' + (active === "settings" ? " active" : "") + '" data-act="nav" data-view="settings"><span class="nav-icon">' + icon("settings", 17) + "</span>Settings</a>"
      + "</nav>"
      + '<div class="sidebar-foot"><span class="env">' + (demo ? "Demo" : "Live") + '</span><a href="#" data-act="logout">Sign out</a></div>'
      + "</aside>"
      + '<main class="main">'
      + '<header class="topbar"><div class="page-head"><h1>' + esc(pageTitle()) + "</h1><p class=\"sub\">" + esc(pageSubtitle()) + "</p></div>"
      + '<div class="actions"><span class="pill' + (demo ? " demo" : "") + '">' + (demo ? "Demo data" : "Live API") + "</span>"
      + '<button class="btn ghost" data-act="refresh" aria-label="Refresh">' + icon("refresh", 15) + "Refresh</button></div></header>"
      + '<section id="view">' + viewBody() + "</section>"
      + "</main></div>";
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
      const skeleton = '<div class="metric"><div class="skel" style="height:11px;width:55%"></div><div class="skel" style="height:22px;width:40%;margin-top:10px"></div></div>';
      return '<div class="metrics">' + skeleton + skeleton + skeleton + skeleton + "</div>"
        + '<div class="split"><section class="panel"><div class="panel-head"><h2>Revenue</h2></div><div class="panel-body"><div class="skel" style="height:190px"></div></div></section>'
        + '<section class="panel"><div class="panel-head"><h2>Order status</h2></div><div class="panel-body"><div class="skel" style="height:190px"></div></div></section></div>';
    }
    const users = state.cache.users || [];
    const tickets = state.cache.tickets || [];
    const paid = orders.filter((order) => order.status !== "refunded");
    const revenue = paid.reduce((sum, order) => sum + (Number(order.amount) || 0), 0);
    const activeUsers = users.filter((user) => String(user.status).toLowerCase() === "active").length;
    const openTickets = tickets.filter((ticket) => String(ticket.status).toLowerCase() === "open").length;

    return '<div class="metrics">'
      + metric("Revenue", esc(fmtMoney(revenue)), "Paid orders")
      + metric("Orders", esc(fmtNum(orders.length)), rangeLabel())
      + metric("Active users", esc(fmtNum(activeUsers)), users.length + " total")
      + metric("Open tickets", esc(fmtNum(openTickets)), tickets.length + " total")
      + "</div>"
      + '<div class="split">'
      + '<section class="panel"><div class="panel-head"><h2>Revenue</h2><span class="muted">Last 6 months</span></div>'
      + '<div class="panel-body">' + barChart(revenueByMonth(orders)) + "</div></section>"
      + '<section class="panel"><div class="panel-head"><h2>Order status</h2></div>'
      + '<div class="panel-body">' + breakdownHtml(orders) + "</div></section>"
      + "</div>"
      + '<section class="panel" style="margin-top:16px"><div class="panel-head"><h2>Recent orders</h2>'
      + '<a class="link" href="#" data-act="nav" data-view="resource" data-res="orders">View all</a></div>'
      + recentOrders(orders) + "</section>";
  }

  function metric(label, value, note) {
    return '<div class="metric"><span class="metric-label">' + esc(label) + '</span><span class="metric-value">' + value + "</span>"
      + '<span class="metric-note">' + esc(note) + "</span></div>";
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
    points.forEach((point) => { index[point.key] = point; });
    orders.forEach((order) => {
      const key = String(order.date || "").slice(0, 7);
      if (index[key] && order.status !== "refunded") index[key].value += Number(order.amount) || 0;
    });
    return points;
  }

  function barChart(points) {
    const W = 680, H = 240, padL = 46, padR = 14, padT = 22, padB = 34;
    const max = Math.max.apply(null, points.map((point) => point.value).concat([1]));
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;
    const step = innerW / points.length;
    const barWidth = step * 0.46;
    const bars = points.map((point, i) => {
      const height = Math.max((point.value / max) * innerH, point.value > 0 ? 3 : 0);
      const x = padL + step * i + (step - barWidth) / 2;
      const y = padT + innerH - height;
      return "<g>"
        + '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barWidth.toFixed(1) + '" height="' + height.toFixed(1) + '" rx="4" fill="var(--accent)" opacity="0.9"/>'
        + '<text x="' + (x + barWidth / 2).toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" fill="#8a8f9c" font-size="11">' + esc(point.label) + "</text>"
        + (point.value > 0 ? '<text x="' + (x + barWidth / 2).toFixed(1) + '" y="' + (y - 7).toFixed(1) + '" text-anchor="middle" fill="#4b505c" font-size="10">' + esc(fmtMoneyShort(point.value)) + "</text>" : "")
        + "</g>";
    }).join("");
    return '<svg viewBox="0 0 ' + W + " " + H + '" width="100%" role="img" aria-label="Revenue by month">'
      + '<line x1="' + padL + '" y1="' + (padT + innerH) + '" x2="' + (W - padR) + '" y2="' + (padT + innerH) + '" stroke="#e8e9ed"/>'
      + bars + "</svg>";
  }

  function breakdownHtml(orders) {
    const groups = {};
    orders.forEach((order) => {
      const key = order.status || "unknown";
      groups[key] = (groups[key] || 0) + 1;
    });
    const entries = Object.keys(groups).map((key) => [key, groups[key]]).sort((a, b) => b[1] - a[1]);
    if (!entries.length) return '<p class="muted">No orders yet.</p>';
    const total = orders.length || 1;
    return entries.map((entry) => {
      const pct = (entry[1] / total) * 100;
      return '<div style="margin-bottom:14px">'
        + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
        + chip(entry[0], tone(entry[0]))
        + '<span class="muted" style="font-size:12px">' + entry[1] + " · " + Math.round(pct) + "%</span></div>"
        + '<div style="height:6px;background:#f1f2f5;border-radius:99px;overflow:hidden">'
        + '<div style="height:100%;width:' + pct.toFixed(1) + '%;background:var(--accent);border-radius:99px"></div>'
        + "</div></div>";
    }).join("");
  }

  function recentOrders(orders) {
    const rows = orders.slice().sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))).slice(0, 5);
    if (!rows.length) return '<div class="empty">' + icon("inbox") + "<p>No orders yet.</p></div>";
    return '<div class="table-scroll"><table style="min-width:520px"><thead><tr>'
      + '<th class="static">Order</th><th class="static">Customer</th><th class="static">Amount</th>'
      + '<th class="static">Status</th><th class="static">Date</th></tr></thead><tbody>'
      + rows.map((order) => '<tr>'
          + "<td>" + esc(order.id) + "</td><td>" + esc(order.customer) + "</td><td>" + esc(fmtMoney(order.amount)) + "</td>"
          + "<td>" + chip(order.status, tone(order.status)) + '</td><td class="muted">' + esc(fmtDate(order.date)) + "</td></tr>").join("")
      + "</tbody></table></div>";
  }

  /* ---------- resource list ---------- */
  function resourceHtml(resource) {
    const loaded = state.cache[resource.name] !== undefined;
    const singular = resource.singular || resource.label.replace(/s$/, "");
    return '<div class="toolbar">'
      + '<div class="search">' + icon("search", 16)
      + '<input id="search" placeholder="Search ' + esc(resource.label.toLowerCase()) + '…" value="' + esc(state.q) + '" autocomplete="off"></div>'
      + '<button class="btn primary" data-act="new">' + icon("plus", 15) + "New " + esc(singular) + "</button>"
      + "</div>"
      + '<div id="table-area">' + (loaded ? tableHtml(resource) : skeletonTable()) + "</div>";
  }

  function filteredRows(resource) {
    const rows = state.cache[resource.name] || [];
    const query = state.q.trim().toLowerCase();
    if (!query) return rows;
    const keys = resource.searchFields || resource.fields.map((field) => field.key);
    return rows.filter((row) => keys.some((key) => String(row[key] == null ? "" : row[key]).toLowerCase().indexOf(query) >= 0));
  }

  function sortedRows(resource) {
    const rows = filteredRows(resource);
    const sort = state.sort || resource.defaultSort;
    if (!sort) return rows;
    const field = resource.fields.find((item) => item.key === sort.key);
    const direction = sort.dir === "desc" ? -1 : 1;
    return rows.slice().sort((a, b) => {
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
    if (value === undefined || value === null || value === "") return '<span class="muted">—</span>';
    if (field.type === "boolean") return value ? chip("Yes", "ok") : chip("No", "neutral");
    if (field.type === "select") return chip(value, tone(value));
    if (field.type === "date") return '<span class="muted">' + esc(fmtDate(value)) + "</span>";
    if (field.type === "number") return esc(field.money ? fmtMoney(value) : fmtNum(value));
    if (field.type === "email") return '<a href="mailto:' + esc(value) + '">' + esc(value) + "</a>";
    const text = String(value);
    return esc(text.length > 48 ? text.slice(0, 45) + "…" : text);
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
    const columns = resource.fields.filter((field) => !field.hideInTable);
    const currentSort = state.sort || resource.defaultSort || {};

    const head = columns.map((field) => {
      const active = currentSort.key === field.key;
      return '<th data-act="sort" data-key="' + esc(field.key) + '">' + esc(field.label)
        + (active ? icon(currentSort.dir === "desc" ? "down" : "up", 12) : "") + "</th>";
    }).join("") + '<th class="static" style="text-align:right">Actions</th>';

    let body;
    if (rows.length) {
      body = rows.map((row) => {
        const id = row[resource.idField];
        return "<tr>" + columns.map((field) => "<td>" + cellValue(field, row) + "</td>").join("")
          + '<td class="actions">'
          + '<button class="icon-btn" data-act="edit" data-id="' + esc(id) + '" title="Edit" aria-label="Edit">' + icon("edit", 16) + "</button>"
          + '<button class="icon-btn danger" data-act="del" data-id="' + esc(id) + '" title="Delete" aria-label="Delete">' + icon("trash", 16) + "</button>"
          + "</td></tr>";
      }).join("");
    } else {
      body = '<tr><td colspan="' + (columns.length + 1) + '"><div class="empty">' + icon("inbox")
        + "<p>" + (state.q ? "No results for “" + esc(state.q) + "”" : "Nothing here yet.") + "</p>"
        + (state.q ? "" : '<button class="btn primary" data-act="new">' + icon("plus", 15) + "Create the first one</button>")
        + "</div></td></tr>";
    }

    return '<div class="table-wrap"><table><thead><tr>' + head + "</tr></thead><tbody>" + body + "</tbody></table></div>"
      + '<div class="pager"><span>' + (total ? "Showing " + (start + 1) + "–" + Math.min(start + perPage, total) + " of " + total : "0 records") + "</span>"
      + '<div class="pager-controls">'
      + '<button class="icon-btn" data-act="page" data-page="' + (state.page - 1) + '"' + (state.page <= 1 ? " disabled" : "") + ' aria-label="Previous page">' + icon("left", 16) + "</button>"
      + '<span class="pager-count">' + state.page + " / " + pages + "</span>"
      + '<button class="icon-btn" data-act="page" data-page="' + (state.page + 1) + '"' + (state.page >= pages ? " disabled" : "") + ' aria-label="Next page">' + icon("right", 16) + "</button>"
      + "</div></div>";
  }

  function skeletonTable() {
    const row = '<div class="skel" style="height:34px;margin-bottom:8px"></div>';
    return '<div class="table-wrap" style="padding:14px">' + row + row + row + row + row + row + "</div>";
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
      ["Mode", SETTINGS.demoMode ? "Demo — sample data in this browser" : "Live API"],
      ["Base URL", api.baseUrl],
      ["Auth type", api.auth.type],
      ["List endpoint", api.endpoints.list],
      ["Update method", (api.methods && api.methods.update) || "PATCH"],
      ["Login endpoint", api.endpoints.login]
    ].map((row) => '<div><dt>' + esc(row[0]) + "</dt><dd><code>" + esc(row[1]) + "</code></dd></div>").join("");

    return '<div class="split">'
      + '<section class="panel"><div class="panel-head"><h2>Connection</h2></div><div class="panel-body">'
      + '<dl class="defs">' + rows + "</dl>"
      + '<div class="panel-actions"><button class="btn" data-act="test">Test connection</button>'
      + '<button class="btn" data-act="refresh">Reload data</button></div>'
      + '<p class="hint">To point this dashboard at your platform, edit <code>js/config.js</code> and set <code>settings.demoMode</code> to <code>false</code>.</p>'
      + "</div></section>"
      + '<section class="panel"><div class="panel-head"><h2>API token</h2></div><div class="panel-body">'
      + '<p class="hint" style="margin:0 0 12px">Only used in live mode. Stored in this browser.</p>'
      + '<label class="field-label" for="token-input">Token</label>'
      + '<input id="token-input" type="password" placeholder="Paste your token…" value="' + esc(Api.token()) + '">'
      + '<div class="panel-actions"><button class="btn primary" data-act="save-token">Save token</button>'
      + '<button class="btn" data-act="clear-token">Clear</button></div>'
      + "</div></section></div>"
      + '<section class="panel" style="margin-top:16px"><div class="panel-head"><h2>Demo data</h2></div><div class="panel-body">'
      + '<p class="hint" style="margin:0 0 12px">Demo edits stay in this browser. Reset brings back the original records.</p>'
      + '<button class="btn" data-act="reset">Reset demo data</button></div></section>';
  }

  /* ---------- feedback ---------- */
  function toast(message, kind) {
    const wrap = $("#toasts");
    if (!wrap) return;
    const element = document.createElement("div");
    element.className = "toast " + (kind === "error" ? "error" : kind === "ok" ? "ok" : "");
    element.textContent = message;
    wrap.appendChild(element);
    setTimeout(() => {
      element.style.transition = ".25s";
      element.style.opacity = "0";
      setTimeout(() => element.remove(), 260);
    }, 3400);
  }

  function closeModal() {
    $$(".overlay").forEach((overlay) => overlay.remove());
  }

  /* ---------- forms & modal ---------- */
  function fieldInput(field, value) {
    const id = "f-" + field.key;
    const label = '<label class="field-label" for="' + id + '">' + esc(field.label) + "</label>";
    let control;
    if (field.type === "select") {
      const options = (field.options || []).map((option) =>
        '<option value="' + esc(option) + '"' + (String(value) === String(option) ? " selected" : "") + ">" + esc(option) + "</option>"
      ).join("");
      control = '<select id="' + id + '" name="' + esc(field.key) + '"' + (field.required ? " required" : "") + ">"
        + '<option value="">Select…</option>' + options + "</select>";
    } else if (field.type === "boolean") {
      return '<div class="field wide"><label class="check"><input type="checkbox" name="' + esc(field.key) + '"' + (value ? " checked" : "") + ">" + esc(field.label) + "</label></div>";
    } else {
      const type = field.type === "number" ? "number" : field.type === "date" ? "date" : field.type === "email" ? "email" : "text";
      const step = field.step ? ' step="' + esc(field.step) + '"' : "";
      control = '<input id="' + id + '" name="' + esc(field.key) + '" type="' + type + '" value="' + esc(value == null ? "" : value) + '"'
        + step + (field.required ? " required" : "") + ">";
    }
    const wide = field.wide || field.type === "email" ? ' class="field wide"' : ' class="field"';
    return "<div" + wide + ">" + label + control + "</div>";
  }

  function openForm(resource, row) {
    const editing = !!row;
    const fields = resource.fields.filter((field) => !field.hideInForm && !field.readOnly);
    const values = row || {};
    const title = (editing ? "Edit " : "New ") + (resource.singular || resource.label);
    const modal = '<div class="overlay" data-overlay>'
      + '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">'
      + '<div class="modal-head"><h2 class="modal-title" id="modal-title">' + esc(title) + "</h2>"
      + '<button class="icon-btn" data-act="close" aria-label="Close">' + icon("close", 16) + "</button></div>"
      + '<form data-form="resource" data-res="' + esc(resource.name) + '" data-id="' + esc(editing ? row[resource.idField] : "") + '">'
      + '<div class="form-grid">' + fields.map((field) => fieldInput(field, values[field.key])).join("") + "</div>"
      + '<div class="modal-foot"><button type="button" class="btn" data-act="close">Cancel</button>'
      + '<button type="submit" class="btn primary">' + (editing ? "Save changes" : "Create " + esc(resource.singular || "record")) + "</button></div>"
      + "</form></div></div>";
    document.body.insertAdjacentHTML("beforeend", modal);
    const overlay = $("[data-overlay]");
    const first = overlay && overlay.querySelector("input,select,textarea");
    if (first) first.focus();
  }

  function confirmDelete(resource, row) {
    const id = row[resource.idField];
    const label = row.name || row.subject || row.customer || id;
    const modal = '<div class="overlay" data-overlay>'
      + '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" style="max-width:420px">'
      + '<div class="modal-head"><h2 class="modal-title" id="modal-title">Delete ' + esc(resource.singular || "record") + "</h2>"
      + '<button class="icon-btn" data-act="close" aria-label="Close">' + icon("close", 16) + "</button></div>"
      + '<p class="hint" style="margin:0 0 4px">This removes <strong>' + esc(label) + "</strong> permanently.</p>"
      + '<div class="modal-foot"><button type="button" class="btn" data-act="close">Cancel</button>'
      + '<button type="button" class="btn danger" data-act="confirm-del" data-id="' + esc(id) + '">Delete</button></div>'
      + "</div></div>";
    document.body.insertAdjacentHTML("beforeend", modal);
  }

  function readForm(form) {
    const data = {};
    $$("[name]", form).forEach((input) => {
      data[input.name] = input.type === "checkbox" ? input.checked : input.value;
    });
    return data;
  }

  /* ---------- data loading ---------- */
  function loadResource(name) {
    return Api.list(name).then((result) => {
      state.cache[name] = Api.normalizeList(result).rows;
      if (state.view === "resource" && state.resource === name) {
        refreshTable();
        updateSub();
      }
      if (state.view === "overview") {
        const view = $("#view");
        if (view) view.innerHTML = viewBody();
      }
      if (state.view === "settings") {
        const view = $("#view");
        if (view) view.innerHTML = viewBody();
      }
    }).catch((error) => {
      toast(error.message || "Could not load " + name, "error");
      state.cache[name] = [];
      if (state.view === "resource" && state.resource === name) refreshTable();
    });
  }

  function loadAll() {
    const names = CONFIG.resources.map((resource) => resource.name);
    return Promise.all(names.map((name) => loadResource(name)));
  }

  function loadCurrent() {
    if (state.view === "overview") return Promise.all(["orders", "users", "tickets"].filter((name) => resByName(name)).map(loadResource));
    if (state.view === "resource" && state.resource) return loadResource(state.resource);
    return Promise.resolve();
  }

  /* ---------- navigation ---------- */
  function go(view, resource) {
    state.view = view;
    state.resource = view === "resource" ? resource : null;
    state.q = "";
    state.page = 1;
    state.sort = null;
    renderApp();
    updateSub();
    loadCurrent();
    window.scrollTo(0, 0);
  }

  /* ---------- event handling ---------- */
  document.addEventListener("click", (event) => {
    const target = event.target.closest("[data-act]");
    if (!target) {
      const overlay = event.target.closest("[data-overlay]");
      if (overlay && event.target === overlay) closeModal();
      return;
    }
    const act = target.getAttribute("data-act");
    if (act === "nav") {
      event.preventDefault();
      go(target.getAttribute("data-view"), target.getAttribute("data-res"));
      return;
    }
    if (act === "logout") {
      event.preventDefault();
      Api.logout();
      state.authed = false;
      state.cache = {};
      state.view = "overview";
      state.resource = null;
      state.q = "";
      state.page = 1;
      renderApp();
      return;
    }
    if (act === "close") { closeModal(); return; }
    if (act === "refresh") {
      event.preventDefault();
      loadAll().then(() => toast("Data refreshed", "ok"));
      return;
    }
    if (act === "new" && state.resource) {
      openForm(resByName(state.resource), null);
      return;
    }
    if (act === "edit" && state.resource) {
      const resource = resByName(state.resource);
      const id = target.getAttribute("data-id");
      const row = (state.cache[resource.name] || []).find((item) => String(item[resource.idField]) === String(id));
      if (row) openForm(resource, row);
      return;
    }
    if (act === "del" && state.resource) {
      const resource = resByName(state.resource);
      const id = target.getAttribute("data-id");
      const row = (state.cache[resource.name] || []).find((item) => String(item[resource.idField]) === String(id));
      if (row) confirmDelete(resource, row);
      return;
    }
    if (act === "confirm-del" && state.resource) {
      const resource = resByName(state.resource);
      const id = target.getAttribute("data-id");
      closeModal();
      Api.remove(resource.name, id).then(() => {
        toast("Deleted", "ok");
        return loadResource(resource.name);
      }).catch((error) => toast(error.message || "Delete failed", "error"));
      return;
    }
    if (act === "sort" && state.resource) {
      const key = target.getAttribute("data-key");
      const resource = resByName(state.resource);
      const base = state.sort || resource.defaultSort || {};
      state.sort = { key: key, dir: base.key === key && base.dir === "asc" ? "desc" : "asc" };
      state.page = 1;
      refreshTable();
      return;
    }
    if (act === "page") {
      const page = Number(target.getAttribute("data-page"));
      if (page > 0) { state.page = page; refreshTable(); }
      return;
    }
    if (act === "save-token") {
      const input = $("#token-input");
      if (input) { Api.setToken(input.value.trim()); toast(input.value.trim() ? "Token saved" : "Token cleared", "ok"); }
      return;
    }
    if (act === "clear-token") {
      Api.setToken("");
      renderApp();
      return;
    }
    if (act === "test") {
      const button = target;
      button.disabled = true;
      Api.ping().then((info) => {
        toast(info && info.demo ? "Demo mode is working" : "Connected to API", "ok");
      }).catch((error) => {
        toast(error.message || "Connection failed", "error");
      }).then(() => { button.disabled = false; });
      return;
    }
    if (act === "reset") {
      Api.resetDemo();
      state.cache = {};
      renderApp();
      loadCurrent();
      toast("Demo data reset", "ok");
      return;
    }
    if (act === "demo-login") {
      Api.login("demo@example.com", "demo").then(() => {
        state.authed = true;
        renderApp();
        loadCurrent();
      }).catch((error) => toast(error.message || "Login failed", "error"));
      return;
    }
  });

  document.addEventListener("submit", (event) => {
    const form = event.target;
    const kind = form.getAttribute("data-form");
    if (kind === "login") {
      event.preventDefault();
      const data = readForm(form);
      Api.login(data.email, data.password).then(() => {
        state.authed = true;
        renderApp();
        loadCurrent();
      }).catch((error) => toast(error.message || "Login failed", "error"));
      return;
    }
    if (kind === "resource") {
      event.preventDefault();
      const resource = resByName(form.getAttribute("data-res"));
      const id = form.getAttribute("data-id");
      const data = readForm(form);
      const done = (message) => {
        closeModal();
        toast(message, "ok");
        loadResource(resource.name);
      };
      if (id) {
        Api.update(resource.name, id, data).then(() => done("Saved")).catch((error) => toast(error.message || "Save failed", "error"));
      } else {
        Api.create(resource.name, data).then(() => done("Created")).catch((error) => toast(error.message || "Create failed", "error"));
      }
      return;
    }
  });

  document.addEventListener("input", (event) => {
    if (event.target.id !== "search") return;
    state.q = event.target.value;
    state.page = 1;
    refreshTable();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeModal();
  });

  /* ---------- boot ---------- */
  applyTheme();
  renderApp();
  if (state.authed) loadAll();
})();
