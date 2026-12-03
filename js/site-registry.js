/* Multi-site registry — stores website metadata only, never credentials. */
(function (global) {
  "use strict";
  const KEY = "admin_dashboard_sites_v1";
  const DEFAULTS = [
    { id: "portfolio", name: "Mukesh Portfolio", url: "https://mmukeshbabu2010-dot.github.io/mukesh-portfolio/", category: "Portfolio", repo: "mmukeshbabu2010-dot/mukesh-portfolio", builtIn: true },
    { id: "eshwar-store", name: "Eshwar Home Products", url: "https://eshwar-home-products.vercel.app/", category: "Store", repo: "", builtIn: true },
    { id: "icse-study-vault", name: "ICSE Study Vault", url: "https://icse-study-vault-preview.vercel.app/", category: "Education", repo: "", builtIn: true }
  ];
  function validUrl(value) {
    let url;
    try { url = new URL(String(value || "").trim()); } catch (_) { throw new Error("Enter a valid website URL."); }
    if (url.protocol !== "https:") throw new Error("Use an HTTPS website URL.");
    if (url.username || url.password) throw new Error("Website URLs must not contain credentials.");
    return url.href;
  }
  function list() {
    try {
      const saved = JSON.parse(global.localStorage.getItem(KEY) || "null");
      if (Array.isArray(saved)) return saved.filter((site) => {
        if (!site || typeof site !== "object" || !site.id || !site.name) return false;
        try { site.url = validUrl(site.url); return true; } catch (_) { return false; }
      }).slice(0, 30);
    } catch (_) { /* Use defaults if browser storage is unavailable or invalid. */ }
    return DEFAULTS.map((site) => Object.assign({}, site));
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
    const site = { id: "site-" + Date.now().toString(36), name: name.slice(0, 80), url, category: String(input.category || "Other").slice(0, 32), repo: String(input.repo || "").trim().slice(0, 120), builtIn: false };
    sites.push(site);
    save(sites);
    return site;
  }
  function remove(id) {
    const sites = list();
    const site = sites.find((item) => item.id === id);
    if (!site) throw new Error("Website not found.");
    if (site.builtIn) throw new Error("Default websites cannot be removed.");
    save(sites.filter((item) => item.id !== id));
  }
  global.SiteRegistry = { list, add, remove, validUrl };
})(window);
