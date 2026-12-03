# Admin Dashboard Template

A config-driven admin panel you can point at **any** platform — e-commerce, portfolio, SaaS, internal tools — by editing a single file. No framework, no build step, no dependencies.

Open `index.html` and it runs. Change `js/config.js` and it becomes yours.

**Live demo:** https://mmukeshbabu2010-dot.github.io/Admin-dashboard/

---

## What's inside

- **Overview** — revenue (paid orders only), orders, users and open tickets, a six-month revenue chart, status breakdown and recent orders
- **Analytics** — top posts and products, category breakdowns, engagement and sales summaries computed from your live data
- **CRUD tables** — search, sort (mouse or keyboard), paginate, create, edit and delete records
- **Site & portfolio editor** — change brand name, tagline, logo text, accent, currency and live-site details from Settings; saved to this browser (and synced to your API in live mode)
- **Login screen** — demo bypass or a real token login against your API (or no login at all with `auth.type: "none"`)
- **Settings screen** — connection summary, API token, connection test, demo reset
- **Light, precise interface** — hairline borders, restrained accent, real SVG icons, responsive down to phone width
- **Demo mode** — works with sample data before you have a backend

Everything runs in the browser. There is no server to deploy.

---

## Quick start

**Option A — just open it**
Download the repo, open `index.html` in a browser. Demo mode is on by default.

**Option B — clone it**

```bash
git clone https://github.com/mmukeshbabu2010-dot/Admin-dashboard.git
cd Admin-dashboard
python3 -m http.server 8080
```

Then visit `http://localhost:8080`.

**Demo login:** any email and password work while `settings.demoMode` is `true`.

---

## Project structure

```
Admin-dashboard/
├── index.html          page shell — no branding or settings inside
├── css/
│   └── styles.css      layout, theme, responsive rules
├── js/
│   ├── config.js       ← the only file you edit
│   ├── sample-data.js  demo records
│   ├── api.js          REST adapter and demo store
│   └── app.js          screens, state and interactions
├── assets/
│   └── favicon.svg
└── README.md
```

---

## Make it yours

Open `js/config.js`. Everything you'd normally hunt for is here:

```js
window.ADMIN_CONFIG = {
  brand: {
    name: "Acme Admin",
    tagline: "Store operations",
    logoText: "A",
    title: "Acme Admin"
  },
  settings: {
    demoMode: false,   // false = use your API
    perPage: 10,
    currency: "$"
  },
  theme: {
    accent: "#22c55e"
  },
  api: {
    baseUrl: "https://api.acme.com",
    methods: { update: "PATCH" },
    auth: {
      type: "bearer",          // "none" | "bearer" | "apikey"
      tokenKey: "acme_token",
      headerName: "X-API-Key", // only for type "apikey"
      tokenField: "token"      // login response field holding the token
    },
    endpoints: {
      list:   "/admin/{resource}",
      get:    "/admin/{resource}/{id}",
      create: "/admin/{resource}",
      update: "/admin/{resource}/{id}",
      remove: "/admin/{resource}/{id}",
      login:  "/auth/login"
    }
  },
  resources: [ /* sections and their fields */ ]
};
```

`{resource}` and `{id}` are replaced for you from each section's `name` and `idField`.

---

## Connect your own backend

1. Set `settings.demoMode` to `false`.
2. Set `api.baseUrl` to your server.
3. Adjust `api.endpoints` if your routes differ.
4. Pick your `api.auth.type` — `bearer` or `apikey` for token login, or `"none"` to skip the login screen entirely. In live mode paste a token in **Settings** or sign in through the login endpoint.
5. Edit `resources` so each section matches your data.

### What your API should return

| Action | Default route | Expected response |
|---|---|---|
| List | `GET /{resource}` | An array, or `{ "data": [...] }`, `{ "items": [...] }`, `{ "results": [...] }` (optionally with `total`) |
| Read one | `GET /{resource}/{id}` | A single object |
| Create | `POST /{resource}` | The created object (JSON body sent) |
| Update | `PATCH /{resource}/{id}` | The updated object (switch to `PUT` in `methods.update` if needed) |
| Delete | `DELETE /{resource}/{id}` | Anything, as long as the status is 2xx |
| Login | `POST /auth/login` | `{ "token": "..." }` or `{ "access_token": "..." }` |
| Site settings | `PATCH /site/settings` | Anything 2xx — saves the Site & portfolio form (also kept in `localStorage`, so this call is optional) |

If your API wraps errors, `message`, `error` or `detail` are shown in the toast.

### Server-side pagination (optional)

The dashboard keeps client-side pagination by default for compatibility. To enable server-side pagination, set `api.pagination.enabled` to `true` in `js/config.js`. The configured list endpoint then receives `page`, `per_page`, `q`, `sort_by` and `sort_dir` query parameters (parameter names can be customized in that config object). The list response must include the current page's rows and the overall matching `total`, for example:

```json
{ "data": [{ "id": 1, "name": "Example" }], "total": 250 }
```

When the response contains fewer rows than `total`, the dashboard treats it as a server-paged response and requests the selected page, search and sort from the API. The backend must implement those query parameters consistently; if it returns the complete collection, the dashboard falls back to client-side paging.


---

## Sections and fields

A section looks like this:

```js
{
  name: "orders",           // used in the URL as {resource}
  label: "Orders",          // sidebar and page title
  singular: "order",        // "New order" button
  icon: "orders",           // sidebar icon name (see the icon list below)
  idField: "id",            // which key identifies a row
  searchFields: ["id", "customer", "product", "status"],
  fields: [
    { key: "id", label: "Order", type: "text", readOnly: true, hideInForm: true },
    { key: "customer", label: "Customer", type: "text", required: true },
    { key: "amount", label: "Amount", type: "number", money: true, step: "0.01" },
    { key: "status", label: "Status", type: "select", options: ["paid", "pending", "refunded"] },
    { key: "date", label: "Date", type: "date" }
  ],
  defaultSort: { key: "date", dir: "desc" }
}
```

### Field options

| Option | What it does |
|---|---|
| `type` | `text`, `email`, `number`, `select`, `boolean`, `date` or `textarea` |
| `options` | Choices for a `select` field |
| `required` | Blocks saving when empty |
| `readOnly` | Shown in the table, cannot be edited |
| `hideInForm` | Hides the field from the create/edit form |
| `hideInTable` | Hides the field from the table |
| `money` | Formats a number with the configured currency |
| `step` | Step value for number inputs (use `1` for whole numbers) |
| `default` | Starting value in the create form |

### Icon names

Use one of: `overview`, `users`, `orders`, `posts`, `products`, `portfolio`, `tickets`, `settings`, `inbox`, `box`, `chart`, `folder`, `file`, `star`, `dot`. Unknown names fall back to `dot`.

### Example: a portfolio section

```js
{
  name: "projects", label: "Projects", singular: "project", icon: "folder", idField: "id",
  searchFields: ["title", "status"],
  fields: [
    { key: "id", label: "ID", type: "text", readOnly: true, hideInForm: true },
    { key: "title", label: "Title", type: "text", required: true },
    { key: "url", label: "Link", type: "text" },
    { key: "status", label: "Status", type: "select", options: ["draft", "published"] },
    { key: "year", label: "Year", type: "number", step: "1" }
  ],
  defaultSort: { key: "year", dir: "desc" }
}
```

Add matching demo rows to `js/sample-data.js` under the same key (`projects: [...]`) or let your API provide them.

---

## Common setups

- **E-commerce** — keep Orders, Products and Users; add Customers or Coupons.
- **Portfolio** — Projects, Messages, Testimonials.
- **SaaS** — Customers, Subscriptions, Invoices, Support tickets.
- **Internal tool** — any table your team edits daily.

---

## Deploying

**GitHub Pages** (free, this repo already uses it):

1. Repo → **Settings** → **Pages**
2. Source: **Deploy from a branch**
3. Branch: `main`, folder: `/ (root)`
4. Save, then open `https://<user>.github.io/<repo>/`

Any static host works the same way — Netlify, Cloudflare Pages, Vercel, or a folder on your own server.

---

## Security notes

- The token is kept in the browser's `localStorage` for convenience. Use HTTPS.
- This is a front-end template: **your API must enforce who is allowed to do what.** Hiding a button is not security.
- Never commit real tokens or API keys to the repository.

---

## Troubleshooting

**Table is empty in live mode** — check the list route returns an array or one of the supported wrappers, and that `idField` matches the key your API uses for IDs.

**401 / 403** — wrong `auth.type`, missing token, or the token expired. Save a fresh one in Settings.

**CORS error in the console** — the request is blocked by your API, not by the dashboard. Allow the dashboard's origin on the server (or test from the same domain).

**Login does nothing** — the login route must return a token in the field named by `api.auth.tokenField`.

**Demo edits disappeared** — demo data is stored per browser. Use **Settings → Reset demo data** to start clean.

**Search finds nothing** — search filters the rows already loaded; add the key to `searchFields` to widen it.

---

Built with plain HTML, CSS and JavaScript. No trackers, no dependencies, no build step.


## Universal website control workspace

The **Websites** workspace lets an administrator register multiple HTTPS websites in one dashboard. It starts with Mukesh Portfolio, Eshwar Home Products and ICSE Study Vault, and supports adding other websites. Site metadata is stored in the current browser; credentials are not collected by this feature.

**Important:** this is currently a site registry and integration setup screen, not a universal remote editor. A public URL does not grant admin access. Demo login is not real authentication; do not enable live write adapters until server-side authentication and authorization are configured. Each website needs its own authenticated server-side adapter before content, products, study resources, settings or publishing can be changed. The dashboard deliberately shows `Integration needed` until those adapters are implemented.

See [`docs/website-integration.md`](docs/website-integration.md) for the recommended control API, security requirements and site-specific integration plan. Do not store provider tokens in browser storage or public JavaScript.
