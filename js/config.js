/* ==========================================================================
   CONFIG — the only file you need to edit to make this dashboard your own.
   No brand name, colour, URL or field is hardcoded in index.html or app.js.
   ========================================================================== */
window.ADMIN_CONFIG = {

  /* ---- Branding --------------------------------------------------------- */
  brand: {
    name: "Meridian",            // shown in the sidebar and login screen
    tagline: "Operations",       // small line under the name
    logoText: "M",               // 1-2 characters in the logo square
    title: "Meridian · Operations" // browser tab title
  },

  /* ---- Behaviour -------------------------------------------------------- */
  settings: {
    demoMode: true,   // true = sample data in this browser; false = use your API
    perPage: 8,       // rows per page in every table
    currency: "$",    // prefix for fields marked money: true
    site: {
      // Live-site / explorer details (brand & accent defaults live in brand/theme).
      // The dashboard editor (Settings → Site & portfolio) overrides these at runtime.
      liveUrl: "",          // e.g. "https://your-site.com"
      blogEnabled: true     // show the blog/explorer section on the live site
    }
  },

  /* ---- Theme ------------------------------------------------------------ */
  theme: {
    accent: "#3b5bdb"
  },

  /* ---- API -------------------------------------------------------------- */
  /* Endpoints may contain {resource} and {id}; they are replaced for you.    */
  api: {
    baseUrl: "https://api.example.com",
    allowedHosts: ["api.example.com"], // exact HTTPS host allowlist for authenticated requests
    methods: { update: "PATCH" },   // use "PUT" if your API expects it
    // Enable only when your list endpoint supports these query parameters.
    pagination: {
      enabled: false,
      pageParam: "page",
      perPageParam: "per_page",
      searchParam: "q",
      sortParam: "sort_by",
      directionParam: "sort_dir"
    },
    auth: {
      type: "cookie",               // "none" | "cookie"; cookies must be HttpOnly, Secure and SameSite
      credentials: "include"        // use "include" for a cross-origin API with credentialed CORS
    },
    endpoints: {
      list:   "/{resource}",
      get:    "/{resource}/{id}",
      create: "/{resource}",
      update: "/{resource}/{id}",
      remove: "/{resource}/{id}",
      login:  "/auth/login",
      logout: "/auth/logout",
      session: "/auth/session",
      site:   "/site/settings"
    }
  },

  /* ---- Sections & fields ------------------------------------------------ */
  /* icon: one of overview | users | orders | posts | products | portfolio | tickets | settings | inbox | box | chart | folder | file | star | dot */
  // Preview view-to-resource mapping; this is not live adapter capability discovery.
  viewResources: {
    overview: ["orders", "users", "tickets"],
    analytics: ["posts", "products", "orders"]
  },

  resources: [
    {
      name: "users", label: "Users", singular: "user", icon: "users", idField: "id",
      searchFields: ["name", "email", "role"],
      fields: [
        { key: "id",     label: "ID",     type: "text", readOnly: true, hideInForm: true },
        { key: "name",   label: "Name",   type: "text", required: true },
        { key: "email",  label: "Email",  type: "email", required: true },
        { key: "role",   label: "Role",   type: "select", options: ["admin", "editor", "viewer"], required: true },
        { key: "status", label: "Status", type: "select", options: ["active", "invited", "suspended"] },
        { key: "joined", label: "Joined", type: "date", readOnly: true }
      ],
      defaultSort: { key: "joined", dir: "desc" }
    },
    {
      name: "orders", label: "Orders", singular: "order", icon: "orders", idField: "id",
      searchFields: ["id", "customer", "product", "status"],
      fields: [
        { key: "id",       label: "Order",    type: "text", readOnly: true, hideInForm: true },
        { key: "customer", label: "Customer", type: "text", required: true },
        { key: "product",  label: "Product",  type: "text", required: true },
        { key: "amount",   label: "Amount",   type: "number", money: true, step: "0.01", required: true },
        { key: "status",   label: "Status",   type: "select", options: ["paid", "pending", "refunded"] },
        { key: "date",     label: "Date",     type: "date" }
      ],
      defaultSort: { key: "date", dir: "desc" }
    },
    {
      name: "posts", label: "Posts", singular: "post", icon: "posts", idField: "id",
      searchFields: ["id", "title", "slug", "category"],
      fields: [
        { key: "id",       label: "ID",       type: "text", readOnly: true, hideInForm: true },
        { key: "title",    label: "Title",    type: "text", required: true },
        { key: "slug",     label: "Slug",     type: "text", required: true },
        { key: "category", label: "Category", type: "select", options: ["Engineering", "Design", "Product", "Marketing"] },
        { key: "status",   label: "Status",   type: "select", options: ["draft", "published", "featured"] },
        { key: "views",    label: "Views",    type: "number", step: "1" },
        { key: "summary",  label: "Summary",  type: "textarea", wide: true, required: true },
        { key: "body",     label: "Body",     type: "textarea", wide: true },
        { key: "updatedAt", label: "Updated", type: "date", readOnly: true }
      ],
      defaultSort: { key: "updatedAt", dir: "desc" }
    },
    {
      name: "products", label: "Products", singular: "product", icon: "products", idField: "id",
      searchFields: ["name", "sku", "category"],
      fields: [
        { key: "id",       label: "SKU ID",   type: "text", readOnly: true, hideInForm: true },
        { key: "name",     label: "Name",     type: "text", required: true },
        { key: "sku",      label: "SKU",      type: "text", required: true },
        { key: "price",    label: "Price",    type: "number", money: true, step: "0.01", required: true },
        { key: "stock",    label: "Stock",    type: "number", step: "1" },
        { key: "category", label: "Category", type: "select", options: ["Audio", "Wearables", "Home", "Accessories"] },
        { key: "unitsSold", label: "Units sold", type: "number", step: "1" },
        { key: "views",    label: "Views",    type: "number", step: "1" },
        { key: "revenue",  label: "Revenue",  type: "number", money: true, step: "0.01" }
      ],
      defaultSort: { key: "name", dir: "asc" }
    },
    {
      name: "portfolio", label: "Portfolio", singular: "project", icon: "portfolio", idField: "id",
      searchFields: ["id", "projectTitle", "client", "role"],
      fields: [
        { key: "id",           label: "ID",       type: "text", readOnly: true, hideInForm: true },
        { key: "projectTitle", label: "Project", type: "text", required: true },
        { key: "client",       label: "Client",  type: "text" },
        { key: "year",         label: "Year",    type: "number", step: "1" },
        { key: "role",         label: "Role",    type: "text" },
        { key: "featured",    label: "Featured", type: "select", options: ["yes", "no"] },
        { key: "liveUrl",      label: "Live URL", type: "text" },
        { key: "summary",      label: "Summary", type: "textarea", wide: true }
      ],
      defaultSort: { key: "year", dir: "desc" }
    },
    {
      name: "tickets", label: "Tickets", singular: "ticket", icon: "tickets", idField: "id",
      searchFields: ["id", "subject", "status", "priority"],
      fields: [
        { key: "id",       label: "Ticket",   type: "text", readOnly: true, hideInForm: true },
        { key: "subject",  label: "Subject",  type: "text", required: true },
        { key: "priority", label: "Priority", type: "select", options: ["low", "normal", "high", "urgent"] },
        { key: "status",   label: "Status",   type: "select", options: ["open", "pending", "resolved"] },
        { key: "created",  label: "Created",  type: "date", readOnly: true }
      ],
      defaultSort: { key: "created", dir: "desc" }
    }
  ]
};
