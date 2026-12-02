/* ==========================================================================
   CONFIG — the only file you need to edit to make this dashboard your own.
   No brand name, colour, URL or field is hardcoded in index.html or app.js.
   ========================================================================== */
window.ADMIN_CONFIG = {

  /* ---- Branding --------------------------------------------------------- */
  brand: {
    name: "Meridian",            // shown in the sidebar and login screen
    tagline: "Operations",       // small line under the name
    logoText: "M",               // 1–2 characters in the logo square
    title: "Meridian · Operations" // browser tab title
  },

  /* ---- Behaviour -------------------------------------------------------- */
  settings: {
    demoMode: true,   // true = sample data in this browser; false = use your API
    perPage: 8,       // rows per page in every table
    currency: "$"     // prefix for fields marked money: true
  },

  /* ---- Theme ------------------------------------------------------------ */
  theme: {
    accent: "#3b5bdb"
  },

  /* ---- API -------------------------------------------------------------- */
  /* Endpoints may contain {resource} and {id}; they are replaced for you.    */
  api: {
    baseUrl: "https://api.example.com",
    methods: { update: "PATCH" },   // use "PUT" if your API expects it
    auth: {
      type: "bearer",               // "none" | "bearer" | "apikey"
      tokenKey: "admin_token",      // localStorage key that remembers the token
      headerName: "X-API-Key",      // used only when type is "apikey"
      tokenField: "token"           // login response field holding the token
    },
    endpoints: {
      list:   "/{resource}",
      get:    "/{resource}/{id}",
      create: "/{resource}",
      update: "/{resource}/{id}",
      remove: "/{resource}/{id}",
      login:  "/auth/login"
    }
  },

  /* ---- Sections & fields ------------------------------------------------ */
  /* icon: one of overview | users | orders | products | tickets | settings |
     inbox | box | chart | folder | file | star | dot                        */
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
      name: "products", label: "Products", singular: "product", icon: "products", idField: "id",
      searchFields: ["name", "sku", "category"],
      fields: [
        { key: "id",       label: "SKU ID",   type: "text", readOnly: true, hideInForm: true },
        { key: "name",     label: "Name",     type: "text", required: true },
        { key: "sku",      label: "SKU",      type: "text", required: true },
        { key: "price",    label: "Price",    type: "number", money: true, step: "0.01", required: true },
        { key: "stock",    label: "Stock",    type: "number", step: "1" },
        { key: "category", label: "Category", type: "select", options: ["Audio", "Wearables", "Home", "Accessories"] }
      ],
      defaultSort: { key: "name", dir: "asc" }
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
