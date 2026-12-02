/* ==========================================================================
   SAMPLE DATA — used only when ADMIN_CONFIG.settings.demoMode is true.
   Replace these records with your own demo rows, or delete the file and
   remove its <script> tag from index.html once you connect a real API.
   ========================================================================== */
window.SAMPLE_DATA = {
  users: [
    { id: 1,  name: "Ava Thompson",  email: "ava@example.com",   role: "admin",  status: "active",    joined: "2026-03-12" },
    { id: 2,  name: "Liam Chen",     email: "liam@example.com",  role: "editor", status: "active",    joined: "2026-04-02" },
    { id: 3,  name: "Noor Haddad",   email: "noor@example.com",  role: "editor", status: "invited",   joined: "2026-06-18" },
    { id: 4,  name: "Mateo Rossi",   email: "mateo@example.com", role: "viewer", status: "active",    joined: "2026-07-05" },
    { id: 5,  name: "Sofia Almeida", email: "sofia@example.com", role: "admin",  status: "active",    joined: "2026-07-21" },
    { id: 6,  name: "Ethan Park",    email: "ethan@example.com", role: "viewer", status: "suspended", joined: "2026-08-09" },
    { id: 7,  name: "Priya Nair",    email: "priya@example.com", role: "editor", status: "active",    joined: "2026-08-27" },
    { id: 8,  name: "Jonas Weber",   email: "jonas@example.com", role: "viewer", status: "active",    joined: "2026-09-14" },
    { id: 9,  name: "Amara Okafor",  email: "amara@example.com", role: "editor", status: "active",    joined: "2026-10-01" },
    { id: 10, name: "Kenji Sato",    email: "kenji@example.com", role: "viewer", status: "invited",   joined: "2026-11-08" }
  ],
  orders: [
    { id: "ORD-1041", customer: "Ava Thompson",  product: "Aurora Headphones", amount: 249.00, status: "paid",     date: "2026-07-08" },
    { id: "ORD-1042", customer: "Liam Chen",     product: "Pulse Smartwatch",  amount: 189.50, status: "paid",     date: "2026-07-19" },
    { id: "ORD-1043", customer: "Noor Haddad",   product: "Halo Lamp",         amount: 74.00,  status: "refunded", date: "2026-08-03" },
    { id: "ORD-1044", customer: "Mateo Rossi",   product: "Aurora Headphones", amount: 249.00, status: "paid",     date: "2026-08-21" },
    { id: "ORD-1045", customer: "Sofia Almeida", product: "Nimbus Speaker",    amount: 129.99, status: "pending",  date: "2026-09-02" },
    { id: "ORD-1046", customer: "Ethan Park",    product: "Pulse Smartwatch",  amount: 189.50, status: "paid",     date: "2026-09-17" },
    { id: "ORD-1047", customer: "Priya Nair",    product: "Drift Keyboard",    amount: 99.00,  status: "paid",     date: "2026-10-04" },
    { id: "ORD-1048", customer: "Jonas Weber",   product: "Halo Lamp",         amount: 74.00,  status: "paid",     date: "2026-10-22" },
    { id: "ORD-1049", customer: "Amara Okafor",  product: "Nimbus Speaker",    amount: 129.99, status: "paid",     date: "2026-11-05" },
    { id: "ORD-1050", customer: "Kenji Sato",    product: "Drift Keyboard",    amount: 99.00,  status: "pending",  date: "2026-11-18" }
  ],
  posts: [
    { id: "POST-501", title: "Designing a quieter dashboard", slug: "designing-a-quieter-dashboard", category: "Design", status: "featured", views: 8420, summary: "Why we removed gradients, glows and card soup — and what replaced them.", body: "The first version looked like every other generated admin panel. This is the story of the second version: fewer surfaces, one accent, and typography doing the work.", updatedAt: "2026-11-24" },
    { id: "POST-502", title: "What we learned shipping v2", slug: "what-we-learned-shipping-v2", category: "Product", status: "published", views: 5210, summary: "Three months of feedback, condensed into the changes that mattered.", body: "We shipped in small slices, watched where people hesitated, and cut everything that did not earn its place.", updatedAt: "2026-11-12" },
    { id: "POST-503", title: "A practical guide to REST pagination", slug: "practical-guide-rest-pagination", category: "Engineering", status: "published", views: 3960, summary: "Offset, cursor and page metadata — when each one is the right call.", body: "Pagination is easy to add and hard to get right. Start with a stable sort key, return a total, and never trust page numbers alone.", updatedAt: "2026-10-28" },
    { id: "POST-504", title: "The case for fewer metrics", slug: "the-case-for-fewer-metrics", category: "Product", status: "draft", views: 640, summary: "A dashboard with forty numbers answers no questions.", body: "Pick the four numbers that change behaviour. Put everything else behind a link.", updatedAt: "2026-10-19" },
    { id: "POST-505", title: "How we cut bundle size by 40%", slug: "cut-bundle-size-40-percent", category: "Engineering", status: "published", views: 7180, summary: "No framework rewrite — just a hard look at what was actually loading.", body: "The biggest win was deleting unused icon sets and fonts. The second was deferring everything below the fold.", updatedAt: "2026-10-02" },
    { id: "POST-506", title: "Writing release notes people read", slug: "writing-release-notes-people-read", category: "Marketing", status: "published", views: 2140, summary: "Lead with the change, not the version number.", body: "A release note is a product message. Say what is different for the person reading it.", updatedAt: "2026-09-15" },
    { id: "POST-507", title: "Portfolio refresh: autumn 2026", slug: "portfolio-refresh-autumn-2026", category: "Design", status: "draft", views: 310, summary: "A quieter grid, larger project imagery, and fewer words.", body: "The portfolio now leads with the work. Case studies are shorter and the contact path is one click.", updatedAt: "2026-09-03" },
    { id: "POST-508", title: "Q4 roadmap", slug: "q4-roadmap", category: "Product", status: "featured", views: 4530, summary: "What we are building before the year closes.", body: "Three themes: faster editing, clearer analytics, and a live site editor that does not require code.", updatedAt: "2026-08-21" }
  ],
  products: [
    { id: "PRD-201", name: "Aurora Headphones", sku: "AUR-01", price: 249.00, stock: 42,  category: "Audio",       unitsSold: 132, views: 2410, revenue: 32868.00 },
    { id: "PRD-202", name: "Pulse Smartwatch",  sku: "PLS-02", price: 189.50, stock: 18,  category: "Wearables",   unitsSold: 98,  views: 1875, revenue: 18571.00 },
    { id: "PRD-203", name: "Nimbus Speaker",    sku: "NMB-03", price: 129.99, stock: 7,   category: "Audio",       unitsSold: 76,  views: 1220, revenue: 9879.24 },
    { id: "PRD-204", name: "Halo Lamp",         sku: "HAL-04", price: 74.00,  stock: 63,  category: "Home",        unitsSold: 64,  views: 940,  revenue: 4736.00 },
    { id: "PRD-205", name: "Drift Keyboard",    sku: "DRF-05", price: 99.00,  stock: 0,   category: "Accessories", unitsSold: 41,  views: 1510, revenue: 4059.00 },
    { id: "PRD-206", name: "Terra Mug",         sku: "TRR-06", price: 24.00,  stock: 120, category: "Home",        unitsSold: 210, views: 780,  revenue: 5040.00 },
    { id: "PRD-207", name: "Flux Charger",      sku: "FLX-07", price: 39.00,  stock: 31,  category: "Accessories", unitsSold: 154, views: 1120, revenue: 6006.00 },
    { id: "PRD-208", name: "Echo Buds",         sku: "ECH-08", price: 149.00, stock: 12,  category: "Audio",       unitsSold: 88,  views: 1680, revenue: 13112.00 }
  ],
  portfolio: [
    { id: "PRJ-701", projectTitle: "Northwind Commerce", client: "Northwind", year: 2026, role: "Design & build", featured: "yes", liveUrl: "https://northwind.example.com", summary: "A storefront and operations dashboard for a independent outdoor retailer." },
    { id: "PRJ-702", projectTitle: "Atlas Analytics",    client: "Atlas Labs", year: 2026, role: "Front-end",     featured: "yes", liveUrl: "https://atlas.example.com", summary: "Dense reporting screens that stay readable at 4K and on a phone." },
    { id: "PRJ-703", projectTitle: "Field Notes",        client: "Field Notes Co.", year: 2025, role: "Editorial design", featured: "no", liveUrl: "https://fieldnotes.example.com", summary: "A writing-first explorer with fast search and quiet typography." },
    { id: "PRJ-704", projectTitle: "Parcel",             client: "Parcel", year: 2025, role: "Product design", featured: "no", liveUrl: "https://parcel.example.com", summary: "Tracking and delivery updates for a small logistics team." },
    { id: "PRJ-705", projectTitle: "Studio Kite",        client: "Studio Kite", year: 2024, role: "Design & build", featured: "yes", liveUrl: "https://studiokite.example.com", summary: "Portfolio site for an architecture practice, built around large imagery." },
    { id: "PRJ-706", projectTitle: "Local Market Guide", client: "Civic Works", year: 2024, role: "Research & build", featured: "no", liveUrl: "https://market.example.com", summary: "A searchable directory of independent markets and makers." }
  ],
  tickets: [
    { id: "TCK-301", subject: "Refund for ORD-1043",            priority: "high",   status: "open",     created: "2026-08-05" },
    { id: "TCK-302", subject: "Where is my order?",             priority: "normal", status: "pending",  created: "2026-09-19" },
    { id: "TCK-303", subject: "App crashes on checkout",        priority: "urgent", status: "open",     created: "2026-10-07" },
    { id: "TCK-304", subject: "Wrong color received",           priority: "normal", status: "resolved", created: "2026-09-28" },
    { id: "TCK-305", subject: "Invoice needed for company",     priority: "low",    status: "resolved", created: "2026-08-14" },
    { id: "TCK-306", subject: "Can I change shipping address?", priority: "high",   status: "pending",  created: "2026-11-11" },
    { id: "TCK-307", subject: "Discount code not working",      priority: "normal", status: "open",     created: "2026-11-20" },
    { id: "TCK-308", subject: "Damaged packaging",              priority: "high",   status: "resolved", created: "2026-10-30" }
  ]
};
