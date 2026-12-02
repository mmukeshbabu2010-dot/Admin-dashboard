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
  products: [
    { id: "PRD-201", name: "Aurora Headphones", sku: "AUR-01", price: 249.00, stock: 42,  category: "Audio" },
    { id: "PRD-202", name: "Pulse Smartwatch",  sku: "PLS-02", price: 189.50, stock: 18,  category: "Wearables" },
    { id: "PRD-203", name: "Nimbus Speaker",    sku: "NMB-03", price: 129.99, stock: 7,   category: "Audio" },
    { id: "PRD-204", name: "Halo Lamp",         sku: "HAL-04", price: 74.00,  stock: 63,  category: "Home" },
    { id: "PRD-205", name: "Drift Keyboard",    sku: "DRF-05", price: 99.00,  stock: 0,   category: "Accessories" },
    { id: "PRD-206", name: "Terra Mug",         sku: "TRR-06", price: 24.00,  stock: 120, category: "Home" },
    { id: "PRD-207", name: "Flux Charger",      sku: "FLX-07", price: 39.00,  stock: 31,  category: "Accessories" },
    { id: "PRD-208", name: "Echo Buds",         sku: "ECH-08", price: 149.00, stock: 12,  category: "Audio" }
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
