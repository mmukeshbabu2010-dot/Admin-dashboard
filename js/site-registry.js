/* Generic website registry — stores display metadata only, never credentials. */
(function (global) {
  "use strict";
  // v2 intentionally starts empty: this product must not ship with any owner's websites.
  const KEY = "admin_dashboard_sites_v2";
  const PROVIDERS = ["supabase", "firebase", "cloudflare-d1", "custom-rest", "custom"];
  function validUrl(value) {
    let url;
    try { url = new URL(String(value || "").trim()); } catch (_) { throw new Error("Enter a valid website URL."); }
    if (url.protocol !== "https:") throw new Error("Use an HTTPS website URL.");
    if (url.username || url.password) throw new Error("Website URLs must not contain credentials.");
    return url.href;
  }
  function list() {
    try {
      const saved = JSON.parse(global.localStorage.getItem(KEY) || "[]");
      if (Array.isArray(saved)) return saved.filter((site) => {
        if (!site || typeof site !== "object" || !site.id || !site.name) return false;
        try { site.url = validUrl(site.url); return true; } catch (_) { return false; }
      }).slice(0, 30);
    } catch (_) { /* Empty registry if storage is unavailable or invalid. */ }
    return [];
  }
  function save(sites) {
    try { global.localStorage.setItem(KEY, JSON.stringify(sites)); return true; }
    catch (_) { throw new Error("Could not save this website list in this browser."); }
  }
  function add(input) {
    const sites = list();
    if (sites.length >= 30) throw new Error("You can register up to 30 websites.");
    const url = validUrl(input.url);
    const host = new URL(url).hostname.toLowerCase();
    if (sites.some((site) => new URL(site.url).hostname.toLowerCase() === host)) throw new Error("This website is already in your list.");
    const name = String(input.name || "").trim();
    if (!name) throw new Error("Enter a name for this website.");
    let id;
    do {
      const randomId = global.crypto && typeof global.crypto.randomUUID === "function"
        ? global.crypto.randomUUID()
        : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
      id = "site-" + randomId;
    } while (sites.some((existing) => existing.id === id));
    const provider = String(input.provider || "custom");
    if (!PROVIDERS.includes(provider)) throw new Error("Choose a supported backend provider.");
    const site = { id, name: name.slice(0, 80), url, provider, category: String(input.category || "Other").slice(0, 32), repo: String(input.repo || "").trim().slice(0, 120), builtIn: false };
    sites.push(site);
    save(sites);
    return site;
  }
  function remove(id) {
    const sites = list();
    if (!sites.some((item) => item.id === id)) throw new Error("Website not found.");
    save(sites.filter((item) => item.id !== id));
  }
  global.SiteRegistry = { list, add, remove, validUrl, providers: PROVIDERS.slice() };
})(window);
