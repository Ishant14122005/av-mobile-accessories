// =====================================================================
// config/db.js — Connects to SQLite using Node.js built-in node:sqlite
// No C++ compiler / Visual Studio needed on Windows, Linux, or Render!
// Exposes a clean better-sqlite3-compatible API (exec, pragma, prepare, transaction).
// =====================================================================

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

// On Vercel serverless functions, only /tmp is writable.
// Locally and on Render, use ./data/shop.db (or custom DB_PATH from .env).
const defaultDbPath = process.env.VERCEL
  ? path.join('/tmp', 'shop.db')
  : path.join(__dirname, '..', 'data', 'shop.db');
const dbPath = path.resolve(process.env.DB_PATH || defaultDbPath);

// Ensure the parent folder exists before opening the SQLite file
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const rawDb = new DatabaseSync(dbPath);

/**
 * Tiny compatibility wrapper so all route files keep clean sync SQL calls.
 */
const db = {
  exec(sql) {
    return rawDb.exec(sql);
  },

  pragma(statement) {
    return rawDb.exec(`PRAGMA ${statement};`);
  },

  prepare(sql) {
    const stmt = rawDb.prepare(sql);
    return {
      run(...args) {
        const res = stmt.run(...args);
        return {
          changes: Number(res.changes),
          lastInsertRowid: Number(res.lastInsertRowid),
        };
      },
      get(...args) {
        return stmt.get(...args);
      },
      all(...args) {
        return stmt.all(...args);
      },
    };
  },

  transaction(fn) {
    return (...args) => {
      rawDb.exec('BEGIN IMMEDIATE;');
      try {
        const result = fn(...args);
        rawDb.exec('COMMIT;');
        return result;
      } catch (err) {
        rawDb.exec('ROLLBACK;');
        throw err;
      }
    };
  },
};

// Enable safer concurrency and enforce foreign-key relationships
try {
  db.pragma('journal_mode = WAL');
} catch {
  // Ignore on serverless/read-limited filesystems
}
db.pragma('foreign_keys = ON');

/**
 * Creates all database tables if they do not exist yet.
 * Safe to call every time the server starts.
 */
function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      tagline TEXT DEFAULT '',
      image_url TEXT DEFAULT '',
      accent TEXT DEFAULT 'from-blue-500/10 to-sky-500/5',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL,
      specs TEXT NOT NULL DEFAULT '[]',
      price INTEGER NOT NULL CHECK (price >= 0),
      original_price INTEGER CHECK (original_price IS NULL OR original_price >= 0),
      stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
      rating REAL NOT NULL DEFAULT 4.5,
      reviews_count INTEGER NOT NULL DEFAULT 0,
      badge TEXT DEFAULT '',
      image_url TEXT DEFAULT '',
      is_featured INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS discounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL CHECK (type IN ('percent', 'flat')),
      value INTEGER NOT NULL CHECK (value > 0),
      min_order INTEGER NOT NULL DEFAULT 0 CHECK (min_order >= 0),
      is_active INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, product_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL,
      discount_code TEXT,
      subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
      discount_amount INTEGER NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
      shipping_fee INTEGER NOT NULL DEFAULT 0 CHECK (shipping_fee >= 0),
      total INTEGER NOT NULL CHECK (total >= 0),
      shipping_name TEXT NOT NULL,
      shipping_phone TEXT NOT NULL,
      shipping_address TEXT NOT NULL,
      city TEXT NOT NULL,
      pincode TEXT NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'COD',
      status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      product_id INTEGER,
      product_name TEXT NOT NULL,
      product_image TEXT DEFAULT '',
      unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
    CREATE INDEX IF NOT EXISTS idx_cart_user ON cart_items(user_id);
  `);
}

module.exports = { db, dbPath, initializeDatabase };
