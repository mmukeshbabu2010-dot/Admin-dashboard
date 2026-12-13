/* ==========================================================================
   APP — state, screens and interactions.
   Everything brand- or environment-specific comes from window.ADMIN_CONFIG.
   ========================================================================== */
(function () {
  "use strict";

  const CONFIG = window.ADMIN_CONFIG;
  const Api = window.AdminApi;
  const ModalAccessibility = window.AdminModalAccessibility || createModalAccessibilityFallback();
  const SETTINGS = CONFIG.settings || {};

  // Keep dialogs usable if the optional shared helper script fails to load.
  function createModalAccessibilityFallback() {
    const selector = 'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), iframe, object, embed, [contenteditable="true"], [tabindex]:not([tabindex="-1"])';
    return {
      activate(body, overlay) {
        if (!body || !overlay) return;
        body.classList.add("modal-open");
        const target = overlay.querySelector("input:not([type=hidden]), select, textarea") || overlay.querySelector("button");
        if (target) target.focus();
      },
      deactivate(body) {
        if (body) body.classList.remove("modal-open");
      },
      trapFocus(event, overlay, activeElement) {
        if (!event || event.key !== "Tab" || !overlay) return false;
        const focusables = Array.prototype.slice.call(overlay.querySelectorAll(selector))
          .filter((element) => element.getClientRects().length && element.getAttribute("aria-hidden") !== "true");
        if (!focusables.length) {
          event.preventDefault();
          const dialog = overlay.querySelector('[role="dialog"]');
          if (dialog) { dialog.setAttribute("tabindex", "-1"); dialog.focus(); }
          return true;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const inside = typeof overlay.contains === "function" && overlay.contains(activeElement);
        if (event.shiftKey && (activeElement === first || !inside)) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && (activeElement === last || !inside)) { event.preventDefault(); first.focus(); }
        return true;
      }
    };
  }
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
    const date = AdminFormValues.parseDate(value);
    if (!date) return String(value);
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
    posts: '<path d="M6 3h9l4 4v14H6V3Z"/><path d="M14 3v4h4M9 11h7M9 15h7M9 18h4"/>',
    products: '<path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5v-9Z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
    portfolio: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/>',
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
    alert: '<path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 9v5M12 17h.01"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>',
    'shopping-bag': '<path d="M5 8h14l1 13H4L5 8Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/>',
    'book-open': '<path d="M3 5.5A2.5 2.5 0 0 1 5.5 3H12v17H5.5A2.5 2.5 0 0 0 3 22V5.5ZM21 5.5A2.5 2.5 0 0 0 18.5 3H12v17h6.5A2.5 2.5 0 0 1 21 22V5.5Z"/>',
    github: '<path d="M9 19c-4.5 1.5-4.5-2.5-6-3m12 6v-3.9a3.4 3.4 0 0 0-.9-2.6c3-.3 6.1-1.5 6.1-6.7a5.2 5.2 0 0 0-1.4-3.6 4.8 4.8 0 0 0-.1-3.6S17.5.8 15 2.8a13 13 0 0 0-7 0C5.5.8 4.3 1.6 4.3 1.6a4.8 4.8 0 0 0-.1 3.6 5.2 5.2 0 0 0-1.4 3.6c0 5.2 3.1 6.4 6.1 6.7A3.4 3.4 0 0 0 8 18v4"/>',
    'external-link': '<path d="M14 3h7v7M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    'shield-check': '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
    lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/>',
    'arrow-up-right': '<path d="M7 17 17 7M7 7h10v10"/>'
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
    errors: {},
    totals: {},
    serverPaged: {},
    requestIds: {},
    requestSequence: 0,
    reloadPending: false,
    authed: !Api.authRequired() || !!Api.token()
  };

  let modalTrigger = null;

  const resByName = (name) => CONFIG.resources.find((resource) => resource.name === name);

  /* Site overrides saved from the dashboard (Settings → Site & portfolio). */
  const DEFAULTS = JSON.parse(JSON.stringify({ brand: CONFIG.brand, theme: CONFIG.theme, settings: SETTINGS }));

  // `settings.site` is the canonical home for live-site options. Values written
  // by older builds lived at the top level; migrate them once on boot.
  function siteSettings() {
    if (!SETTINGS.site || typeof SETTINGS.site !== "object" || Array.isArray(SETTINGS.site)) SETTINGS.site = {};
    return SETTINGS.site;
  }

  // Replace object contents in place and drop keys that are no longer defaults,
  // so a reset cannot leave stale overrides behind.
  function replaceObject(target, source) {
    Object.keys(target).forEach((key) => { delete target[key]; });
    Object.assign(target, JSON.parse(JSON.stringify(source)));
  }

  function applySiteOverrides() {
    const site = siteSettings();
    if (site.liveUrl === undefined && typeof SETTINGS.liveUrl === "string") site.liveUrl = SETTINGS.liveUrl;
    if (site.blogEnabled === undefined && typeof SETTINGS.blogEnabled === "boolean") site.blogEnabled = SETTINGS.blogEnabled;
    delete SETTINGS.liveUrl;
    delete SETTINGS.blogEnabled;
    const overrides = Api.getSite ? Api.getSite() : null;
    if (!overrides) return;
    if (overrides.name) BRAND.name = overrides.name;
    if (overrides.tagline) BRAND.tagline = overrides.tagline;
    if (overrides.logoText) BRAND.logoText = overrides.logoText;
    if (overrides.accent) CONFIG.theme.accent = overrides.accent;
    if (overrides.currency) SETTINGS.currency = overrides.currency;
    if (overrides.liveUrl !== undefined) site.liveUrl = overrides.liveUrl;
    if (overrides.blogEnabled !== undefined) site.blogEnabled = overrides.blogEnabled;
  }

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
    if (state.view === "analytics") return "Analytics";
    if (state.view === "sites") return "Websites";
    if (state.view === "settings") return "Settings";
    const resource = resByName(state.resource);
    return resource ? resource.label : "";
  }

  function pageSubtitle() {
    if (state.view === "overview") return "Workspace status and available modules";
    if (state.view === "analytics") return "Posts, products and sales";
    if (state.view === "sites") return "One control center for all your websites";
    if (state.view === "settings") return "Connection, site and data";
    const resource = resByName(state.resource);
    if (!resource) return "";
    const rows = state.cache[resource.name];
    if (rows === undefined) return "Loading…";
    const reported = state.totals[resource.name];
    const total = reported != null && Number.isFinite(Number(reported)) ? Number(reported) : rows.length;
    return total + (total === 1 ? " record" : " records");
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
       + '<a href="#" class="nav-item' + (active === "sites" ? " active" : "") + '" data-act="nav" data-view="sites"><span class="nav-icon">' + icon("globe", 17) + "</span>Websites</a>"
      + '<a href="#" class="nav-item' + (active === "analytics" ? " active" : "") + '" data-act="nav" data-view="analytics"><span class="nav-icon">' + icon("chart", 17) + "</span>Analytics</a>"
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
    if (state.view === "analytics") return analyticsHtml();
    if (state.view === "sites") return sitesHtml();
    if (state.view === "settings") return settingsHtml();
    const resource = resByName(state.resource);
    return resource ? resourceHtml(resource) : "";
  }

  /* ---------- overview ---------- */
  function overviewHtml() {
    const model = window.AdminWorkspaceOverview.build({
      brand: BRAND,
      settings: SETTINGS,
      resources: CONFIG.resources,
      viewResources: CONFIG.viewResources,
      cache: state.cache,
      errors: state.errors,
      totals: state.totals
    });

    const cards = model.resources.map((resource) => {
      let value = "—";
      let note = "Loading records…";
      let status = '<span class="workspace-state">Loading</span>';
      if (resource.status === "ready") {
        value = esc(fmtNum(resource.count));
        note = resource.count === 1 ? "1 record available" : "Records available";
        status = '<span class="workspace-state ready">Available</span>';
      } else if (resource.status === "error") {
        value = resource.count === null ? "—" : esc(fmtNum(resource.count));
        note = resource.count === null ? "Could not load this module" : "Showing cached records · refresh failed";
        status = '<span class="workspace-state error">Needs attention</span>';
      }
      const action = resource.status === "error"
        ? '<button class="workspace-retry" type="button" data-act="retry" data-res="' + esc(resource.name) + '">Retry</button>'
        : '<a class="workspace-open" href="#" data-act="nav" data-view="resource" data-res="' + esc(resource.name) + '" aria-label="Open ' + esc(resource.label) + '">Open ' + icon("right", 13) + '</a>';
      return '<article class="workspace-resource">'
        + '<div class="workspace-resource-top"><span class="workspace-resource-icon">' + icon(resource.icon || "box", 18) + '</span>' + status + '</div>'
        + '<h3>' + esc(resource.label) + '</h3><strong class="workspace-resource-count">' + value + '</strong>'
        + '<p>' + esc(note) + '</p><div class="workspace-resource-action">' + action + '</div></article>';
    }).join("");

    const modules = model.resources.length
      ? '<div class="workspace-resource-grid" aria-live="polite">' + cards + '</div>'
      : '<div class="panel"><div class="empty">' + icon("box") + '<p><strong>No overview modules configured.</strong></p><p>Add supported resources to <code>viewResources.overview</code> in the configuration to show them here.</p></div></div>';

    const siteLine = model.siteUrl
      ? '<p class="workspace-site-url">' + icon("globe", 14) + '<span>' + esc(model.siteUrl) + '</span></p>'
      : '<p class="workspace-site-url muted">No primary website URL configured</p>';

    return '<section class="workspace-context" aria-label="Workspace context">'
      + '<div class="workspace-context-main"><p class="eyebrow">WORKSPACE</p><h2>' + esc(model.name) + '</h2>'
      + '<p>' + esc(model.tagline || "Manage the resources exposed by your website integration.") + '</p>' + siteLine + '</div>'
      + '<div class="workspace-context-side"><span class="workspace-mode">' + esc(model.modeLabel) + '</span>'
      + '<strong>' + esc(model.connectionTitle) + '</strong><p>' + esc(model.connectionNote) + '</p>'
      + '<a class="link" href="#" data-act="nav" data-view="settings">Connection settings ' + icon("right", 12) + '</a></div>'
      + '</section>'
      + '<div class="workspace-section-head"><div><h2>Available modules</h2><p>Only resources configured for this workspace are shown.</p></div>'
      + '<span class="muted">' + model.resources.length + (model.resources.length === 1 ? " module" : " modules") + '</span></div>'
      + modules;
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
      if (index[key] && order.status === "paid") index[key].value += Number(order.amount) || 0;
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

  /* ---------- multi-site workspace ---------- */
  function siteHost(value) {
    try { return new URL(value).hostname; } catch (_) { return String(value || ""); }
  }

  function sitesHtml() {
    const sites = window.SiteRegistry ? SiteRegistry.list() : [];
    const cards = sites.map((site) => {
      const host = siteHost(site.url);
      const repo = site.repo ? '<p class="site-repo">' + icon("github", 13) + '<span>' + esc(site.repo) + '</span></p>' : '<p class="site-repo muted">No repository linked yet</p>';
      const providerLabels = { supabase: "Supabase", firebase: "Firebase", "cloudflare-d1": "Cloudflare D1", "custom-rest": "Custom REST API", custom: "Self-hosted / Other" };
      const providerLabel = providerLabels[site.provider] || providerLabels.custom;
      return '<article class="site-card">'
        + '<div class="site-card-top"><span class="site-mark">' + icon(site.category === "Store" ? "shopping-bag" : site.category === "Education" ? "book-open" : "globe", 20) + '</span>'
        + '<span class="status warn">Integration needed</span></div>'
        + '<div class="site-card-title"><h2>' + esc(site.name) + '</h2><span class="site-category">' + esc(site.category || "Other") + '</span></div>'
        + '<p class="site-url">' + esc(host) + '</p>' + repo
        + '<div class="site-capabilities"><span>Backend: ' + esc(providerLabel) + '</span></div>'
        + '<p class="site-note">Website registered. Editing and publishing become available after a secure site adapter is installed.</p>'
        + '<div class="site-card-actions"><a class="btn" href="' + esc(site.url) + '" target="_blank" rel="noopener noreferrer">Open website ' + icon("external-link", 13) + '</a>'
        + '<button class="btn primary" data-act="site-guide" data-site="' + esc(site.id) + '">Set up control</button>'
        + (site.builtIn ? '' : '<button class="icon-btn" data-act="site-remove" data-site="' + esc(site.id) + '" aria-label="Remove website" title="Remove website">' + icon("trash", 15) + '</button>')
        + '</div></article>';
    }).join("");
    const emptyState = sites.length ? '' : '<div class="empty"><span class="empty-icon">' + icon("globe") + '</span><p><strong>No websites connected yet.</strong></p><p>Add a website to begin its integration setup. This dashboard starts clean for every owner.</p></div>';
    return '<div class="sites-intro"><div><p class="eyebrow">UNIVERSAL WEBSITE MANAGEMENT</p><h2>One dashboard. Any website.</h2><p>Connect websites you own or are authorised to administer. Each one brings its own secure adapter and supported capabilities.</p></div>'
      + '<button class="btn primary" data-act="site-add">' + icon("plus", 15) + ' Add website</button></div>'
      + '<div class="site-security-note">' + icon("shield-check", 17) + '<span><strong>Local demo registry</strong> — website entries are stored in this browser profile, are not private per signed-in user, and are not synced. Do not use this list for sensitive customer details or shared-browser accounts. Provider pairing is not wired into this screen yet; credentials and provider secrets belong on each website server.</span></div>'
      + (SETTINGS.demoMode ? '<div class="site-security-note site-warning">' + icon("alert", 17) + '<span><strong>Demo mode is active.</strong> Demo sign-in is not real authentication. Do not connect live write-capable adapters until real server-side authentication and site-level authorization are configured.</span></div>' : '')
      + emptyState + (sites.length ? '<div class="site-grid">' + cards + '</div>' : '')
      + '<section class="panel site-next"><div class="panel-head"><h2>How integration works</h2><span class="status neutral">Adapter-based</span></div><div class="panel-body"><div class="site-steps">'
      + '<div><span>01</span><strong>Connect</strong><p>Register a website you own or are authorised to manage.</p></div>'
      + '<div><span>02</span><strong>Integrate</strong><p>Install the SDK and a server-side adapter in that the website codebase.</p></div>'
      + '<div><span>03</span><strong>Manage</strong><p>The dashboard discovers only the capabilities the adapter exposes.</p></div>'
      + '</div><p class="hint">Registering a URL does not grant access. Live management requires a verified integration, server-side authentication and per-site authorization.</p>'
      + '<a class="link" href="https://github.com/mmukeshbabu2010-dot/Admin-dashboard/blob/main/docs/website-integration.md" target="_blank" rel="noopener noreferrer">Read the developer integration guide ' + icon("arrow-up-right", 13) + '</a></div></section>';
  }

  function openSiteForm() {
    modalTrigger = document.activeElement;
    const modal = '<div class="overlay" data-overlay><div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">'
      + '<div class="modal-head"><h2 class="modal-title" id="modal-title">Add a website</h2><button class="icon-btn" data-act="close" aria-label="Close">' + icon("close", 16) + '</button></div>'
      + '<form data-form="site-connect"><div class="modal-body"><div class="field"><label class="field-label" for="site-connect-name">Website name</label><input id="site-connect-name" name="name" required maxlength="80" placeholder="My website"></div>'
      + '<div class="field"><label class="field-label" for="site-connect-url">Public URL</label><input id="site-connect-url" name="url" type="url" required placeholder="https://example.com"></div>'
      + '<div class="field"><label class="field-label" for="site-connect-provider">Website backend</label><select id="site-connect-provider" name="provider" required><option value="" selected disabled>Choose a backend</option><option value="supabase">Supabase</option><option value="firebase">Firebase / Firestore</option><option value="cloudflare-d1">Cloudflare Workers / D1</option><option value="custom-rest">Custom REST API</option><option value="custom">Self-hosted / Other</option></select><p class="hint">Choose the backend this website already uses. Different websites can use different providers.</p></div>'
      + '<div class="field"><label class="field-label" for="site-connect-category">Website type</label><select id="site-connect-category" name="category"><option>Portfolio</option><option>Store</option><option>Education</option><option>Business</option><option>Blog</option><option>Other</option></select></div>'
      + '<div class="field"><label class="field-label" for="site-connect-repo">GitHub repository (optional)</label><input id="site-connect-repo" name="repo" placeholder="owner/repository"></div>'
      + '<p class="hint">This saves the website and provider choice in this browser only. It does not connect the backend. Never paste API keys, passwords or deployment tokens here.</p></div>'
      + '<div class="modal-foot"><button type="button" class="btn" data-act="close">Cancel</button><button type="submit" class="btn primary">Register website</button></div></form></div></div>';
    document.body.insertAdjacentHTML("beforeend", modal);
    focusFirstIn($("[data-overlay]"));
  }

  function openSiteGuide(id) {
    const site = SiteRegistry.list().find((item) => item.id === id);
    if (!site) return;
    modalTrigger = document.activeElement;
    const providerLabels = { supabase: "Supabase", firebase: "Firebase / Firestore", "cloudflare-d1": "Cloudflare Workers / D1", "custom-rest": "Custom REST API", custom: "Self-hosted / Other" };
    const providerLabel = providerLabels[site.provider] || providerLabels.custom;
    const details = ["Confirm ownership and the dashboard user's permissions", "Create the provider SDK client or binding on the website server", "Install the matching server-side connector for " + providerLabel, "Map only approved resources, fields and operations", "Test authorization, audit logging and failure handling"];
    const list = details.map((item) => '<li>' + esc(item) + '</li>').join("");
    const modal = '<div class="overlay" data-overlay><div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">'
      + '<div class="modal-head"><h2 class="modal-title" id="modal-title">Connect ' + esc(site.name) + '</h2><button class="icon-btn" data-act="close" aria-label="Close">' + icon("close", 16) + '</button></div>'
      + '<div class="modal-body"><p><strong>' + esc(site.url) + '</strong></p><span class="status warn">Not connected for editing</span>'
      + '<p class="hint">The provider choice is only local setup metadata. This website is not connected yet. Add the matching connector and adapter in the website server codebase. The dashboard does not inject code into the site or gain access from its public URL.</p>'
      + '<h3 class="site-guide-heading">Integration checklist</h3><ul class="site-guide-list">' + list + '</ul>'
      + '<div class="site-security-note compact">' + icon("lock", 16) + '<span>Keep provider tokens on the server. Never place them in <code>js/config.js</code>, browser storage or public source files.</span></div></div>'
      + '<div class="modal-foot"><a class="link" href="https://github.com/mmukeshbabu2010-dot/Admin-dashboard/blob/main/docs/website-integration.md" target="_blank" rel="noopener noreferrer">Integration guide</a><button class="btn primary" data-act="close">Got it</button></div>'
      + '</div></div>';
    document.body.insertAdjacentHTML("beforeend", modal);
    focusFirstIn($("[data-overlay]"));
  }

  /* ---------- analytics ---------- */
  function groupSum(rows, keyField, valueField) {
    const groups = {};
    rows.forEach((row) => {
      const key = row[keyField] || "other";
      groups[key] = (groups[key] || 0) + (Number(row[valueField]) || 0);
    });
    return Object.keys(groups)
      .map((label) => ({ label: label, value: groups[label] }))
      .sort((a, b) => b.value - a.value);
  }

  function barsHtml(entries, display) {
    if (!entries.length) return '<p class="muted">No data yet.</p>';
    const max = Math.max.apply(null, entries.map((entry) => entry.value).concat([1]));
    return entries.map((entry) => {
      const pct = (entry.value / max) * 100;
      return '<div style="margin-bottom:14px">'
        + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
        + '<span style="font-size:13px">' + esc(entry.label) + "</span>"
        + '<span class="muted" style="font-size:12px">' + esc(display(entry.value)) + "</span></div>"
        + '<div style="height:6px;background:#f1f2f5;border-radius:99px;overflow:hidden">'
        + '<div style="height:100%;width:' + pct.toFixed(1) + '%;background:var(--accent);border-radius:99px"></div>'
        + "</div></div>";
    }).join("");
  }

  function rankList(items) {
    if (!items.length) return '<p class="muted">No data yet.</p>';
    return '<ul class="rank-list">' + items.map((item, i) => (
      '<li><span class="rank">' + (i + 1) + "</span>"
      + '<span class="rank-main"><b>' + esc(item.title) + "</b><small>" + esc(item.sub) + "</small></span>"
      + '<span class="rank-value">' + esc(item.value) + "</span></li>"
    )).join("") + "</ul>";
  }

  function analyticsHtml() {
    const failed = ["posts", "products", "orders"].filter((name) => state.errors[name] && state.cache[name] === undefined);
    if (failed.length) {
      return '<section class="panel"><div class="panel-head"><h2>Analytics</h2></div><div class="panel-body">'
        + failed.map((name) => errorState(state.errors[name], name)).join("") + "</div></section>";
    }
    const posts = state.cache.posts;
    const products = state.cache.products;
    if (posts === undefined || products === undefined) {
      const skeleton = '<div class="metric"><div class="skel" style="height:11px;width:55%"></div><div class="skel" style="height:22px;width:40%;margin-top:10px"></div></div>';
      return '<div class="metrics">' + skeleton + skeleton + skeleton + skeleton + "</div>";
    }
    const orders = state.cache.orders || [];
    const totalViews = posts.reduce((sum, post) => sum + (Number(post.views) || 0), 0);
    const published = posts.filter((post) => ["published", "featured"].indexOf(String(post.status).toLowerCase()) >= 0).length;
    const revenue = products.reduce((sum, product) => sum + (Number(product.revenue) || 0), 0);
    const units = products.reduce((sum, product) => sum + (Number(product.unitsSold) || 0), 0);
    const paidOrders = orders.filter((order) => order.status === "paid");
    const windowStart = new Date(new Date().getFullYear(), new Date().getMonth() - 5, 1).getTime();
    const paidRevenue = paidOrders
      .filter((order) => (Date.parse(order.date) || 0) >= windowStart)
      .reduce((sum, order) => sum + (Number(order.amount) || 0), 0);

    const topPosts = posts.slice()
      .sort((a, b) => (Number(b.views) || 0) - (Number(a.views) || 0))
      .slice(0, 5)
      .map((post) => ({ title: post.title, sub: post.category + " · " + post.status, value: fmtNum(post.views) + " views" }));

    const topProducts = products.slice()
      .sort((a, b) => (Number(b.revenue) || 0) - (Number(a.revenue) || 0))
      .slice(0, 5)
      .map((product) => ({ title: product.name, sub: product.sku + " · " + product.category, value: fmtMoneyShort(product.revenue) }));

    const postCats = groupSum(posts, "category", "views");
    const salesCats = groupSum(products, "category", "revenue");
    const avgViews = posts.length ? Math.round(totalViews / posts.length) : 0;
    const topPostCat = postCats.length ? postCats[0].label : "—";
    const topSalesCat = salesCats.length ? salesCats[0].label : "—";

    return '<div class="metrics">'
      + metric("Post views", esc(fmtNum(totalViews)), avgViews + " avg per post")
      + metric("Published posts", esc(fmtNum(published)), posts.length + " total")
      + metric("Product revenue", esc(fmtMoney(revenue)), "Lifetime")
      + metric("Units sold", esc(fmtNum(units)), paidOrders.length + " paid orders")
      + "</div>"
      + '<div class="split">'
      + '<section class="panel"><div class="panel-head"><h2>Top posts</h2><span class="muted">By views</span></div>'
      + '<div class="panel-body">' + rankList(topPosts) + "</div></section>"
      + '<section class="panel"><div class="panel-head"><h2>Top products</h2><span class="muted">By revenue</span></div>'
      + '<div class="panel-body">' + rankList(topProducts) + "</div></section>"
      + "</div>"
      + '<div class="split">'
      + '<section class="panel"><div class="panel-head"><h2>Posts by category</h2><span class="muted">Views</span></div>'
      + '<div class="panel-body">' + barsHtml(postCats, (value) => fmtNum(value) + " views") + "</div></section>"
      + '<section class="panel"><div class="panel-head"><h2>Sales by category</h2><span class="muted">Revenue</span></div>'
      + '<div class="panel-body">' + barsHtml(salesCats, (value) => fmtMoneyShort(value)) + "</div></section>"
      + "</div>"
      + '<section class="panel" style="margin-top:16px"><div class="panel-head"><h2>Engagement &amp; sales summary</h2></div>'
      + '<div class="panel-body"><dl class="defs">'
      + '<div><dt>Views across all posts</dt><dd>' + esc(fmtNum(totalViews)) + "</dd></div>"
      + '<div><dt>Average views per post</dt><dd>' + esc(fmtNum(avgViews)) + "</dd></div>"
      + '<div><dt>Top post category</dt><dd>' + esc(topPostCat) + "</dd></div>"
      + '<div><dt>Top sales category</dt><dd>' + esc(topSalesCat) + "</dd></div>"
      + '<div><dt>Paid order revenue (6-month window)</dt><dd>' + esc(fmtMoney(paidRevenue)) + "</dd></div>"
      + '<div><dt>Product revenue (lifetime)</dt><dd>' + esc(fmtMoney(revenue)) + "</dd></div>"
      + "</dl></div></section>";
  }

  /* ---------- resource list ---------- */
  function resourceHtml(resource) {
    const loaded = state.cache[resource.name] !== undefined;
    const error = state.errors[resource.name];
    const singular = resource.singular || resource.label.replace(/s$/, "");
    return '<div class="toolbar">'
      + '<div class="search">' + icon("search", 16)
      + '<input id="search" placeholder="Search ' + esc(resource.label.toLowerCase()) + '…" value="' + esc(state.q) + '" autocomplete="off"></div>'
      + '<button class="btn primary" data-act="new">' + icon("plus", 15) + "New " + esc(singular) + "</button>"
      + "</div>"
      + '<div id="table-area">' + (error ? errorState(error, resource.name) : loaded ? tableHtml(resource) : skeletonTable()) + "</div>";
  }

  function errorState(message, name) {
    return '<div class="error-state" role="alert">'
      + '<strong>Could not load ' + esc(name) + "</strong>"
      + "<p>" + esc(message) + "</p>"
      + '<button class="btn" data-act="retry" data-res="' + esc(name) + '">Try again</button>'
      + "</div>";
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
      else if (field && field.type === "date") {
        const leftDate = AdminFormValues.parseDate(left);
        const rightDate = AdminFormValues.parseDate(right);
        left = leftDate ? leftDate.getTime() : 0;
        right = rightDate ? rightDate.getTime() : 0;
      }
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
    const loadedTotal = all.length;
    const serverTotal = Number(state.totals[resource.name]);
    const total = isFinite(serverTotal) && serverTotal >= loadedTotal ? serverTotal : loadedTotal;
    const perPage = state.perPage;
    const pages = Math.max(1, Math.ceil(total / perPage));
    if (state.page > pages) state.page = pages;
    if (state.page < 1) state.page = 1;
    const start = (state.page - 1) * perPage;
    const rows = state.serverPaged[resource.name] ? all : all.slice(start, start + perPage);
    const columns = resource.fields.filter((field) => !field.hideInTable);
    const currentSort = state.sort || resource.defaultSort || {};

    const head = columns.map((field) => {
      const active = currentSort.key === field.key;
      const ariaSort = active ? (currentSort.dir === "desc" ? "descending" : "ascending") : "none";
      return '<th scope="col" aria-sort="' + ariaSort + '"><button type="button" class="table-sort" data-act="sort" data-key="' + esc(field.key) + '">' + esc(field.label)
        + (active ? icon(currentSort.dir === "desc" ? "down" : "up", 12) : "") + "</button></th>";
    }).join("") + '<th class="static" scope="col" style="text-align:right">Actions</th>';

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
    const error = state.errors[resource.name];
    area.innerHTML = error ? errorState(error, resource.name)
      : state.cache[resource.name] !== undefined ? tableHtml(resource) : skeletonTable();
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
      + '<button class="btn" data-act="reload-data"' + (state.reloadPending ? ' disabled' : '') + '>Reload all configured data</button></div>'
      + '<p class="hint">To point this dashboard at your platform, edit <code>js/config.js</code> and set <code>settings.demoMode</code> to <code>false</code>.</p>'
      + "</div></section>"
      + '<section class="panel"><div class="panel-head"><h2>API token</h2></div><div class="panel-body">'
      + '<p class="hint" style="margin:0 0 12px">Only used in live mode. Stored in this browser.</p>'
      + '<label class="field-label" for="token-input">Token</label>'
      + '<input id="token-input" type="password" placeholder="Paste your token…" value="' + esc(Api.token()) + '">'
      + '<div class="panel-actions"><button class="btn primary" data-act="save-token">Save token</button>'
      + '<button class="btn" data-act="clear-token">Clear</button></div>'
      + "</div></section></div>"
      + '<section class="panel" style="margin-top:16px"><div class="panel-head"><h2>Site &amp; portfolio</h2></div><div class="panel-body">'
      + '<p class="hint" style="margin:0 0 14px">Brand, accent and explorer details. Saved to this browser, and synced to your API when <code>demoMode</code> is off.</p>'
      + '<form data-form="site"><div class="form-grid">'
      + '<div class="field"><label class="field-label" for="site-name">Brand name</label>'
      + '<input id="site-name" name="name" value="' + esc(BRAND.name) + '" required></div>'
      + '<div class="field"><label class="field-label" for="site-tagline">Tagline</label>'
      + '<input id="site-tagline" name="tagline" value="' + esc(BRAND.tagline) + '"></div>'
      + '<div class="field"><label class="field-label" for="site-logo">Logo text</label>'
      + '<input id="site-logo" name="logoText" maxlength="2" value="' + esc(BRAND.logoText) + '"></div>'
      + '<div class="field"><label class="field-label" for="site-accent">Accent colour</label>'
      + '<input id="site-accent" name="accent" type="color" value="' + esc((CONFIG.theme && CONFIG.theme.accent) || "#3b5bdb") + '"></div>'
      + '<div class="field"><label class="field-label" for="site-currency">Currency</label>'
      + '<input id="site-currency" name="currency" maxlength="4" value="' + esc(SETTINGS.currency) + '"></div>'
      + '<div class="field"><label class="field-label" for="site-url">Live site URL</label>'
      + '<input id="site-url" name="liveUrl" type="url" placeholder="https://your-site.com" value="' + esc(siteSettings().liveUrl || "") + '"></div>'
      + '<div class="field wide"><label class="check"><input type="checkbox" name="blogEnabled"'
      + (siteSettings().blogEnabled === false ? "" : " checked") + ">Show blog / explorer on the live site</label></div>"
      + "</div>"
      + '<div class="panel-actions"><button class="btn primary" type="submit">Save site settings</button>'
      + '<button class="btn" type="button" data-act="reset-site">Reset to defaults</button></div>'
      + "</form></div></section>"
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
    const overlays = $$(".overlay");
    if (!overlays.length) return;
    overlays.forEach((overlay) => overlay.remove());
    ModalAccessibility.deactivate(document.body);
    if (modalTrigger && document.contains(modalTrigger)) modalTrigger.focus();
    modalTrigger = null;
  }

  function focusFirstIn(overlay) {
    ModalAccessibility.activate(document.body, overlay);
  }

  /* ---------- forms & modal ---------- */
  function fieldInput(field, value) {
    const id = "f-" + field.key;
    const label = '<label class="field-label" for="' + id + '">' + esc(field.label) + "</label>";
    let control;
    if (field.type === "select") {
      const options = AdminFormValues.selectOptions(field.options, value).map((option) =>
        '<option value="' + esc(option) + '"' + (String(value) === String(option) ? " selected" : "") + ">" + esc(option) + "</option>"
      ).join("");
      control = '<select id="' + id + '" name="' + esc(field.key) + '"' + (field.required ? " required" : "") + ">"
        + '<option value="">Select…</option>' + options + "</select>";
    } else if (field.type === "boolean") {
      return '<div class="field wide"><label class="check"><input type="checkbox" name="' + esc(field.key) + '"' + (value ? " checked" : "") + ">" + esc(field.label) + "</label></div>";
    } else if (field.type === "textarea") {
      control = '<textarea id="' + id + '" name="' + esc(field.key) + '"' + (field.required ? " required" : "") + ">"
        + esc(value == null ? "" : value) + "</textarea>";
    } else {
      const type = field.type === "number" ? "number" : field.type === "date" ? "date" : field.type === "email" ? "email" : "text";
      const inputValue = field.type === "date" ? AdminFormValues.dateInputValue(value) : value == null ? "" : value;
      const step = field.step ? ' step="' + esc(field.step) + '"' : "";
      control = '<input id="' + id + '" name="' + esc(field.key) + '" type="' + type + '" value="' + esc(inputValue) + '"'
        + step + (field.required ? " required" : "") + ">";
    }
    const wide = field.wide || field.type === "email" || field.type === "textarea" ? ' class="field wide"' : ' class="field"';
    return "<div" + wide + ">" + label + control + "</div>";
  }

  function openForm(resource, row) {
    const editing = !!row;
    const fields = resource.fields.filter((field) => !field.hideInForm && !field.readOnly);
    const values = row || {};
    const title = (editing ? "Edit " : "New ") + (resource.singular || resource.label);
    modalTrigger = document.activeElement;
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
    focusFirstIn($("[data-overlay]"));
  }

  function confirmDelete(resource, row) {
    const id = row[resource.idField];
    const label = row.name || row.subject || row.customer || id;
    modalTrigger = document.activeElement;
    const modal = '<div class="overlay" data-overlay>'
      + '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" style="max-width:420px">'
      + '<div class="modal-head"><h2 class="modal-title" id="modal-title">Delete ' + esc(resource.singular || "record") + "</h2>"
      + '<button class="icon-btn" data-act="close" aria-label="Close">' + icon("close", 16) + "</button></div>"
      + '<p class="hint" style="margin:0 0 4px">This removes <strong>' + esc(label) + "</strong> permanently.</p>"
      + '<div class="modal-foot"><button type="button" class="btn" data-act="close">Cancel</button>'
      + '<button type="button" class="btn danger" data-act="confirm-del" data-id="' + esc(id) + '">Delete</button></div>'
      + "</div></div>";
    document.body.insertAdjacentHTML("beforeend", modal);
    focusFirstIn($("[data-overlay]"));
  }

  function readForm(form) {
    const data = {};
    $$("[name]", form).forEach((input) => {
      data[input.name] = input.type === "checkbox" ? input.checked : input.value;
    });
    return data;
  }

  /* ---------- data loading ---------- */
  function renderLoaded(name) {
    if (state.view === "resource" && state.resource === name) {
      refreshTable();
      updateSub();
    }
    if (window.AdminReloadState.shouldRerenderView(state.view)) {
      const view = $("#view");
      if (view) view.innerHTML = viewBody();
    }
  }

  function loadResource(name) {
    const requestId = ++state.requestSequence;
    state.requestIds[name] = requestId;
    const pagination = (CONFIG.api && CONFIG.api.pagination) || {};
    const query = {};
    if (pagination.enabled) {
      query[pagination.pageParam || "page"] = state.page;
      query[pagination.perPageParam || "per_page"] = state.perPage;
      if (state.q) query[pagination.searchParam || "q"] = state.q;
      const sort = state.sort || (resByName(name) && resByName(name).defaultSort) || {};
      if (sort.key) query[pagination.sortParam || "sort_by"] = sort.key;
      if (sort.dir) query[pagination.directionParam || "sort_dir"] = sort.dir;
    }
    return Api.list(name, Object.keys(query).length ? query : undefined).then((result) => {
      if (state.requestIds[name] !== requestId) return { name: name, ok: false, stale: true };
      const normalized = Api.normalizeList(result);
      state.cache[name] = normalized.rows;
      state.totals[name] = normalized.total;
      state.serverPaged[name] = !!(pagination.enabled && normalized.total > normalized.rows.length);
      delete state.errors[name];
      renderLoaded(name);
      return { name: name, ok: true };
    }).catch((error) => {
      if (state.requestIds[name] !== requestId) return { name: name, ok: false, stale: true };
      state.errors[name] = error.message || "Could not load " + name;
      renderLoaded(name);
      return { name: name, ok: false, error: state.errors[name] };
    });
  }

  function loadCurrent() {
    const names = window.AdminViewLoadPlan.resourcesForView(
      state.view, state.resource, CONFIG.resources, CONFIG.viewResources
    );
    return Promise.all(names.map(loadResource));
  }

  function updateReloadButton() {
    const button = $('[data-act="reload-data"]');
    if (button) button.disabled = state.reloadPending;
  }

  // Explicit recovery action only; normal navigation and refresh remain view-scoped.
  function loadConfiguredResources() {
    const names = window.AdminViewLoadPlan.allConfiguredResources(CONFIG.resources);
    return Promise.all(names.map(loadResource));
  }

  function notifyReloadResults(results, successMessage) {
    if (!window.AdminReloadState.shouldNotify(results)) return;
    const failed = results.filter((result) => !result.ok);
    if (failed.length) {
      toast("Reload failed: " + failed.map((result) => result.name).join(", "), "error");
    } else {
      toast(successMessage, "ok");
    }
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
      state.authed = SETTINGS.demoMode ? false : !Api.authRequired();
      state.cache = {};
      state.errors = {};
      state.totals = {};
      state.serverPaged = {};
      state.requestIds = {};
      state.view = "overview";
      state.resource = null;
      state.q = "";
      state.page = 1;
      renderApp();
      if (state.authed) loadCurrent();
      return;
    }
    if (act === "close") { closeModal(); return; }
    if (act === "site-add") { openSiteForm(); return; }
    if (act === "site-guide") { openSiteGuide(target.getAttribute("data-site")); return; }
    if (act === "site-remove") {
      const id = target.getAttribute("data-site");
      if (window.confirm("Remove this website from the dashboard list? This does not delete the website.")) {
        try { SiteRegistry.remove(id); renderApp(); toast("Website removed from this list", "ok"); }
        catch (error) { toast(error.message || "Could not remove website", "error"); }
      }
      return;
    }
    if (act === "refresh") {
      event.preventDefault();
      if (state.view === "sites") { renderApp(); toast("Website list refreshed", "ok"); return; }
      const button = target;
      if (button.disabled) return;
      button.disabled = true;
      loadCurrent().then((results) => {
        if (!results.length) {
          toast("Nothing to refresh on this screen");
          return;
        }
        const failed = results.filter((result) => !result.ok);
        if (failed.length) {
          toast("Refresh failed: " + failed.map((result) => result.name).join(", "), "error");
        } else {
          toast("Data refreshed", "ok");
        }
      }).finally(() => {
        button.disabled = false;
      });
      return;
    }
    if (act === "reload-data") {
      event.preventDefault();
      if (state.reloadPending) return;
      state.reloadPending = true;
      updateReloadButton();
      loadConfiguredResources().then((results) => {
        if (!results.length) toast("No configured resources to reload");
        else notifyReloadResults(results, "All configured data reloaded");
      }).finally(() => {
        state.reloadPending = false;
        updateReloadButton();
      });
      return;
    }
    if (act === "retry") {
      const name = target.getAttribute("data-res");
      if (!name) return;
      target.disabled = true;
      loadResource(name).then((result) => {
        if (result.ok) toast("Loaded " + name, "ok");
      });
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
      if (state.serverPaged[state.resource]) loadResource(state.resource);
      else refreshTable();
      return;
    }
    if (act === "page") {
      const page = Number(target.getAttribute("data-page"));
      if (page > 0) {
        state.page = page;
        if (state.serverPaged[state.resource]) loadResource(state.resource);
        else refreshTable();
      }
      return;
    }
    if (act === "save-token") {
      const input = $("#token-input");
      if (!input) return;
      const token = input.value.trim();
      const previousToken = Api.token();
      Api.setToken(token);
      if (previousToken !== token) {
        window.AdminResourceState.invalidateResources(state, window.AdminViewLoadPlan.allConfiguredResources(CONFIG.resources));
      }
      if (!token && Api.authRequired()) {
        state.authed = false;
        state.cache = {};
        state.errors = {};
        state.totals = {};
        state.serverPaged = {};
        state.requestIds = {};
        state.view = "overview";
        state.resource = null;
        renderApp();
        toast("Signed out — token cleared", "ok");
        return;
      }
      if (previousToken !== token) {
        renderApp();
        const names = window.AdminViewLoadPlan.allConfiguredResources(CONFIG.resources);
        if (!names.length) toast(token ? "Token saved" : "Token cleared", "ok");
        else loadConfiguredResources().then((results) => {
          notifyReloadResults(results, token ? "Token saved and data reloaded" : "Token cleared and public data reloaded");
        });
      } else {
        toast(token ? "Token saved" : "Token cleared", "ok");
      }
      return;
    }
    if (act === "clear-token") {
      const previousToken = Api.token();
      Api.setToken("");
      if (previousToken) {
        window.AdminResourceState.invalidateResources(state, window.AdminViewLoadPlan.allConfiguredResources(CONFIG.resources));
      }
      if (Api.authRequired()) {
        state.authed = false;
        state.cache = {};
        state.errors = {};
        state.totals = {};
        state.serverPaged = {};
        state.requestIds = {};
        state.view = "overview";
        state.resource = null;
        renderApp();
        toast("Signed out", "ok");
        return;
      }
      renderApp();
      if (previousToken) {
        const names = window.AdminViewLoadPlan.allConfiguredResources(CONFIG.resources);
        if (!names.length) toast("Token cleared", "ok");
        else loadConfiguredResources().then((results) => {
          notifyReloadResults(results, "Token cleared and public data reloaded");
        });
      } else {
        toast("Token cleared", "ok");
      }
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
    if (act === "reset-site") {
      Api.clearSite();
      replaceObject(BRAND, DEFAULTS.brand);
      replaceObject(CONFIG.theme, DEFAULTS.theme);
      replaceObject(SETTINGS, DEFAULTS.settings);
      applyTheme();
      renderApp();
      toast("Site settings reset", "ok");
      return;
    }
    if (act === "reset") {
      Api.resetDemo();
      state.cache = {};
      state.errors = {};
      state.totals = {};
      state.serverPaged = {};
      state.requestIds = {};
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
    // A slow save must not run twice when the button is clicked twice.
    if (form.dataset.submitting === "true") { event.preventDefault(); return; }
    const submitButton = form.querySelector('button[type="submit"]');
    const lock = () => { form.dataset.submitting = "true"; if (submitButton) submitButton.disabled = true; };
    const unlock = () => { delete form.dataset.submitting; if (submitButton) submitButton.disabled = false; };
    if (kind === "login") {
      event.preventDefault();
      lock();
      const data = readForm(form);
      Api.login(data.email, data.password).then(() => {
        state.authed = true;
        renderApp();
        loadCurrent();
      }).catch((error) => { unlock(); toast(error.message || "Login failed", "error"); });
      return;
    }
    if (kind === "resource") {
      event.preventDefault();
      lock();
      const resource = resByName(form.getAttribute("data-res"));
      const id = form.getAttribute("data-id");
      const data = readForm(form);
      const payload = {};
      resource.fields.forEach((field) => {
        if (!(field.key in data)) return;
        const value = data[field.key];
        payload[field.key] = (field.type === "number" || field.money) && value !== "" ? Number(value) : value;
      });
      const done = (message) => {
        closeModal();
        toast(message, "ok");
        loadResource(resource.name);
      };
      if (id) {
        Api.update(resource.name, id, payload).then(() => done("Saved")).catch((error) => { unlock(); toast(error.message || "Save failed", "error"); });
      } else {
        Api.create(resource.name, payload).then(() => done("Created")).catch((error) => { unlock(); toast(error.message || "Create failed", "error"); });
      }
      return;
    }
    if (kind === "site-connect") {
      event.preventDefault();
      lock();
      const data = readForm(form);
      try {
        SiteRegistry.add(data);
        closeModal();
        renderApp();
        toast("Website registered — integration setup is still required", "ok");
      } catch (error) { unlock(); toast(error.message || "Could not register website", "error"); }
      return;
    }
    if (kind === "site") {
      event.preventDefault();
      lock();
      const data = readForm(form);
      const overrides = {
        name: String(data.name || "").trim() || DEFAULTS.brand.name,
        tagline: String(data.tagline || "").trim(),
        logoText: String(data.logoText || "").trim().slice(0, 2) || DEFAULTS.brand.logoText,
        accent: data.accent || DEFAULTS.theme.accent,
        currency: String(data.currency || "").trim() || "$",
        liveUrl: String(data.liveUrl || "").trim(),
        blogEnabled: !!data.blogEnabled
      };
      const commit = () => {
        applySiteOverrides();
        applyTheme();
        renderApp();
      };
      Api.saveSite(overrides).then(() => {
        commit();
        toast("Site settings saved", "ok");
      }).catch((error) => {
        commit();
        toast((error.message || "Save failed") + " — kept locally", "error");
      });
      return;
    }
  });

  document.addEventListener("input", (event) => {
    if (event.target.id !== "search") return;
    state.q = event.target.value;
    state.page = 1;
    if (state.serverPaged[state.resource]) loadResource(state.resource);
    else refreshTable();
  });

  document.addEventListener("keydown", (event) => {
    const overlay = $(".overlay");
    if (event.key === "Escape") {
      if (overlay) { event.preventDefault(); closeModal(); }
      return;
    }
    if (event.key === "Tab" && overlay) {
      ModalAccessibility.trapFocus(event, overlay, document.activeElement);
      return;
    }
  });

  /* ---------- boot ---------- */
  applySiteOverrides();
  applyTheme();
  renderApp();
  if (state.authed) loadCurrent();
})();
