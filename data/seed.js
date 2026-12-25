// =====================================================================
// data/seed.js — Adds starter categories, sample products, coupons & admin
// Run manually anytime with:  npm run seed
// =====================================================================

require('dotenv').config();
const bcrypt = require('bcryptjs');
const { db, initializeDatabase } = require('../config/db');

const STARTER_CATEGORIES = [
  {
    name: 'Mobile Covers',
    slug: 'mobile-covers',
    tagline: 'Slim, MagSafe & drop-proof cases',
    image_url: 'images/cover-magsafe.svg',
    accent: 'from-blue-500/10 to-sky-500/5',
  },
  {
    name: 'Chargers',
    slug: 'chargers',
    tagline: 'Compact GaN & PD fast adapters',
    image_url: 'images/charger-65w.svg',
    accent: 'from-indigo-500/10 to-blue-500/5',
  },
  {
    name: 'Cables',
    slug: 'cables',
    tagline: 'Braided 100W fast charging leads',
    image_url: 'images/cable-usbc-100w.svg',
    accent: 'from-sky-500/10 to-cyan-500/5',
  },
  {
    name: 'Earbuds',
    slug: 'earbuds',
    tagline: 'Crisp ANC wireless audio',
    image_url: 'images/earbuds-anc.svg',
    accent: 'from-blue-600/10 to-indigo-500/5',
  },
  {
    name: 'Power Banks',
    slug: 'power-banks',
    tagline: 'High-capacity travel power',
    image_url: 'images/powerbank-20k.svg',
    accent: 'from-cyan-500/10 to-blue-500/5',
  },
];

const STARTER_PRODUCTS = [
  {
    category_slug: 'mobile-covers',
    name: 'CrystalShield MagSafe Clear Case',
    slug: 'crystalshield-magsafe-clear-case',
    description:
      'Anti-yellowing crystal-clear TPU & polycarbonate case with a strong royal-blue magnetic ring for effortless MagSafe charging and 2m drop protection.',
    specs: [
      'Compatibility: iPhone 15 / 16 Series & MagSafe mounts',
      'Protection: Raised 1.8mm camera & screen bezels',
      'Material: Anti-yellowing polycarbonate back + soft bumper',
      'Weight: 32g ultra-slim profile',
    ],
    price: 599,
    original_price: 899,
    stock: 28,
    rating: 4.8,
    reviews_count: 214,
    badge: 'Best Seller',
    image_url: 'images/cover-magsafe.svg',
    is_featured: 1,
  },
  {
    category_slug: 'mobile-covers',
    name: 'AeroMatte Liquid Silicone Cover',
    slug: 'aeromatte-liquid-silicone-cover',
    description:
      'Silky-smooth matte cobalt-blue finish with soft microfiber interior lining that prevents scratches while offering a confident non-slip grip.',
    specs: [
      'Finish: Soft-touch fingerprint-resistant matte silicone',
      'Lining: Shock-absorbing plush microfiber interior',
      'Buttons: Tactile precision-cut aluminum-feel covers',
      'Wireless Charging: 100% compatible',
    ],
    price: 449,
    original_price: 699,
    stock: 35,
    rating: 4.7,
    reviews_count: 168,
    badge: 'New',
    image_url: 'images/cover-matte.svg',
    is_featured: 1,
  },
  {
    category_slug: 'chargers',
    name: 'VoltCore 65W GaN Triple-Port Charger',
    slug: 'voltcore-65w-gan-triple-port-charger',
    description:
      'Powered by next-gen Gallium Nitride (GaN) chips to charge your phone, tablet, and ultrabook simultaneously in a pocket-sized cool-running plug.',
    specs: [
      'Output: 65W Max (2× USB-C PD 3.0 + 1× USB-A QC 3.0)',
      'Technology: GaN III with smart temperature protection',
      'Safety: BIS certified, over-voltage & short-circuit guard',
      'Size: 45% smaller than standard laptop adapters',
    ],
    price: 1699,
    original_price: 2499,
    stock: 19,
    rating: 4.9,
    reviews_count: 342,
    badge: 'Top Rated',
    image_url: 'images/charger-65w.svg',
    is_featured: 1,
  },
  {
    category_slug: 'chargers',
    name: 'PulseMini 30W PD Fast Wall Adapter',
    slug: 'pulsemini-30w-pd-fast-wall-adapter',
    description:
      'Ultra-compact satin white & blue 30W USB-C wall charger built for everyday travel. Powers most smartphones from 0% to 50% in under 30 minutes.',
    specs: [
      'Output: 30W Max USB-C PD + PPS support',
      'Fast Charge: Ready for iPhone, Pixel & Galaxy S series',
      'Build: Fire-retardant matte PC housing',
      'Warranty: 1-Year AV replacement warranty',
    ],
    price: 799,
    original_price: 1199,
    stock: 42,
    rating: 4.6,
    reviews_count: 129,
    badge: 'Save 33%',
    image_url: 'images/charger-30w.svg',
    is_featured: 0,
  },
  {
    category_slug: 'cables',
    name: 'DuraBraid 100W USB-C to USB-C Cable',
    slug: 'durabraid-100w-usbc-to-usbc-cable',
    description:
      'Double-braided cobalt-blue nylon cable with built-in E-Marker chip supporting safe 100W Power Delivery fast charging and tangle-free durability.',
    specs: [
      'Power: Up to 100W (20V/5A) with smart E-Marker chip',
      'Length: 1.5m everyday reach',
      'Durability: Tested to 25,000+ bend cycles',
      'Data Transfer: 480 Mbps high-speed sync',
    ],
    price: 399,
    original_price: 649,
    stock: 64,
    rating: 4.8,
    reviews_count: 276,
    badge: 'Best Seller',
    image_url: 'images/cable-usbc-100w.svg',
    is_featured: 1,
  },
  {
    category_slug: 'cables',
    name: 'FlexWeave 60W Fast Charging Cable',
    slug: 'flexweave-60w-fast-charging-cable',
    description:
      'Clean silver-white woven cable finished with anodized blue aluminum tips and a silicone organizer strap for neat desk and travel setups.',
    specs: [
      'Power: 60W PD fast charging supported',
      'Length: 1.2m with included tidy strap',
      'Connectors: Corrosion-resistant aluminum alloy shells',
      'Compatibility: Phones, earbuds, power banks & tablets',
    ],
    price: 349,
    original_price: 549,
    stock: 50,
    rating: 4.6,
    reviews_count: 94,
    badge: 'Value Pick',
    image_url: 'images/cable-3in1.svg',
    is_featured: 0,
  },
  {
    category_slug: 'earbuds',
    name: 'AirWave Pro ANC Wireless Earbuds',
    slug: 'airwave-pro-anc-wireless-earbuds',
    description:
      'Studio-tuned 11mm dynamic drivers paired with Hybrid Active Noise Cancellation up to 38dB, crystal-clear 4-mic calls, and a glossy pocket charging case.',
    specs: [
      'ANC: Up to 38dB Active Noise Cancellation + Transparency',
      'Battery: 36 hours total playtime with USB-C fast charge',
      'Connectivity: Bluetooth 5.4 with dual-device pairing',
      'Resistance: IPX5 sweat & splash resistant',
    ],
    price: 2299,
    original_price: 3499,
    stock: 14,
    rating: 4.9,
    reviews_count: 305,
    badge: 'Hot Deal',
    image_url: 'images/earbuds-anc.svg',
    is_featured: 1,
  },
  {
    category_slug: 'earbuds',
    name: 'BassPulse Matte Wireless Earbuds',
    slug: 'basspulse-matte-wireless-earbuds',
    description:
      'Featherlight matte navy-blue earbuds crafted for workouts, commuting, and crisp punchy bass with low-latency gaming mode.',
    specs: [
      'Audio: 10mm bass-boosted titanium drivers',
      'Latency: 50ms ultra-low latency game mode',
      'Battery: 28 hours total (10 min charge = 2 hrs audio)',
      'Controls: Intuitive touch gestures on both stems',
    ],
    price: 1399,
    original_price: 1999,
    stock: 22,
    rating: 4.5,
    reviews_count: 187,
    badge: 'Popular',
    image_url: 'images/earbuds-sport.svg',
    is_featured: 0,
  },
  {
    category_slug: 'power-banks',
    name: 'ChargeCore 20000mAh 22.5W Power Bank',
    slug: 'chargecore-20000mah-22-5w-power-bank',
    description:
      'Travel-ready 20000mAh high-density lithium-polymer power bank featuring a crisp digital LED percentage screen and 3-device simultaneous fast charging.',
    specs: [
      'Capacity: 20000mAh (74Wh) — flight cabin safe',
      'Output: 22.5W Fast Charge (2× USB-A + 1× USB-C bidirectional)',
      'Display: Precision LED battery percentage indicator',
      'Safety: 12-layer surge, heat & overcharge protection',
    ],
    price: 1899,
    original_price: 2799,
    stock: 17,
    rating: 4.8,
    reviews_count: 263,
    badge: 'Top Rated',
    image_url: 'images/powerbank-20k.svg',
    is_featured: 1,
  },
  {
    category_slug: 'power-banks',
    name: 'SnapSlim 10000mAh MagSafe Power Bank',
    slug: 'snapslim-10000mah-magsafe-power-bank',
    description:
      'Pocket-thin magnetic snap-on power bank in deep slate blue. Aligns automatically to the back of your phone for cable-free wireless top-ups on the go.',
    specs: [
      'Capacity: 10000mAh slim Li-Po battery',
      'Charging: 15W Magnetic Wireless + 20W Wired USB-C PD',
      'Design: Strong N52 magnets, soft anti-scratch pad',
      'Pass-Through: Charges both phone and bank simultaneously',
    ],
    price: 1599,
    original_price: 2299,
    stock: 25,
    rating: 4.7,
    reviews_count: 152,
    badge: 'Compact',
    image_url: 'images/powerbank-10k.svg',
    is_featured: 1,
  },
];

const STARTER_DISCOUNTS = [
  { code: 'AV10', type: 'percent', value: 10, min_order: 499, expires_at: null },
  { code: 'WELCOME100', type: 'flat', value: 100, min_order: 999, expires_at: null },
];

/**
 * Seeds starter data without duplicating existing rows.
 */
function seedDatabase() {
  initializeDatabase();

  const insertCategory = db.prepare(`
    INSERT OR IGNORE INTO categories (name, slug, tagline, image_url, accent)
    VALUES (@name, @slug, @tagline, @image_url, @accent)
  `);

  const getCategoryBySlug = db.prepare('SELECT id FROM categories WHERE slug = ?');

  const insertProduct = db.prepare(`
    INSERT OR IGNORE INTO products
      (category_id, name, slug, description, specs, price, original_price, stock, rating, reviews_count, badge, image_url, is_featured)
    VALUES
      (@category_id, @name, @slug, @description, @specs, @price, @original_price, @stock, @rating, @reviews_count, @badge, @image_url, @is_featured)
  `);

  const insertDiscount = db.prepare(`
    INSERT OR IGNORE INTO discounts (code, type, value, min_order, expires_at)
    VALUES (@code, @type, @value, @min_order, @expires_at)
  `);

  const runSeed = db.transaction(() => {
    for (const cat of STARTER_CATEGORIES) {
      insertCategory.run(cat);
    }

    for (const prod of STARTER_PRODUCTS) {
      const cat = getCategoryBySlug.get(prod.category_slug);
      if (!cat) continue;
      insertProduct.run({
        category_id: cat.id,
        name: prod.name,
        slug: prod.slug,
        description: prod.description,
        specs: JSON.stringify(prod.specs),
        price: prod.price,
        original_price: prod.original_price,
        stock: prod.stock,
        rating: prod.rating,
        reviews_count: prod.reviews_count,
        badge: prod.badge,
        image_url: prod.image_url,
        is_featured: prod.is_featured,
      });
    }

    for (const coupon of STARTER_DISCOUNTS) {
      insertDiscount.run(coupon);
    }
  });

  runSeed();

  // Seed default admin account with a secure bcrypt password hash
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@gmail.com').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@123';
  const adminName = process.env.ADMIN_NAME || 'AV Store Admin';

  const existingAdmin = db.prepare('SELECT id, role FROM users WHERE email = ?').get(adminEmail);
  if (!existingAdmin) {
    const hash = bcrypt.hashSync(adminPassword, 10);
    db.prepare(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)'
    ).run(adminName, adminEmail, hash, 'admin');
  } else if (existingAdmin.role !== 'admin') {
    db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(existingAdmin.id);
  }
}

// Allow running directly via `node data/seed.js` or `npm run seed`
if (require.main === module) {
  seedDatabase();
  const catCount = db.prepare('SELECT COUNT(*) AS count FROM categories').get().count;
  const prodCount = db.prepare('SELECT COUNT(*) AS count FROM products').get().count;
  const discCount = db.prepare('SELECT COUNT(*) AS count FROM discounts').get().count;
  console.log(`Seed complete -> Categories: ${catCount}, Products: ${prodCount}, Coupons: ${discCount}`);
}

module.exports = { seedDatabase };
