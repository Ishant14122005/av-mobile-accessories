// =====================================================================
// routes/admin.routes.js — Protected Admin Dashboard APIs
// Every single route below requires a valid Admin session cookie.
// =====================================================================

const express = require('express');
const { db } = require('../config/db');
const { requireAdmin } = require('../middleware/auth');
const {
  isPositiveInt,
  isNonNegativeInt,
  slugify,
  formatProduct,
} = require('../utils/validators');

const router = express.Router();

const VALID_ORDER_STATUSES = ['Pending', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled'];

const BASE_PRODUCT_SELECT = `
  SELECT
    p.*,
    c.name AS category_name,
    c.slug AS category_slug
  FROM products p
  JOIN categories c ON c.id = p.category_id
`;

// Protect EVERY admin endpoint with authentication + admin role check
router.use(requireAdmin);

/**
 * Allows only safe local paths or http(s) image URLs (blocks javascript:/data:).
 */
function sanitizeImageUrl(rawUrl, fallback = 'images/cover-magsafe.svg') {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return fallback;
  const trimmed = rawUrl.trim();
  if (/^(https?:\/\/|\/|images\/)[a-zA-Z0-9._\-/%?&=:#+]+$/.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

/**
 * Generates a unique slug for a given table (products or categories).
 */
function ensureUniqueSlug(table, baseText, excludeId = null) {
  const base = slugify(baseText) || `${table}-item`;
  let candidate = base;
  let counter = 2;

  const checkStmt = excludeId
    ? db.prepare(`SELECT id FROM ${table} WHERE slug = ? AND id != ?`)
    : db.prepare(`SELECT id FROM ${table} WHERE slug = ?`);

  while (excludeId ? checkStmt.get(candidate, excludeId) : checkStmt.get(candidate)) {
    candidate = `${base}-${counter}`;
    counter += 1;
  }

  return candidate;
}

/**
 * Normalizes product specs input (array or newline-separated string) into JSON text.
 */
function normalizeSpecs(input) {
  if (Array.isArray(input)) {
    return JSON.stringify(
      input.map((s) => String(s).trim()).filter(Boolean)
    );
  }
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return '[]';
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return JSON.stringify(parsed.map((s) => String(s).trim()).filter(Boolean));
      }
    } catch {
      // Treat as newline-separated bullet lines
    }
    return JSON.stringify(
      trimmed
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
    );
  }
  return '[]';
}

/**
 * Helper: attaches nested items[] and customer info to an order row.
 */
function formatAdminOrder(row) {
  const items = db
    .prepare(`
      SELECT
        id,
        product_id AS productId,
        product_name AS productName,
        product_image AS productImage,
        unit_price AS unitPrice,
        quantity,
        (unit_price * quantity) AS lineTotal
      FROM order_items
      WHERE order_id = ?
      ORDER BY id ASC
    `)
    .all(row.id);

  return {
    id: row.id,
    orderNumber: row.order_number,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    discountCode: row.discount_code,
    subtotal: row.subtotal,
    discountAmount: row.discount_amount,
    shippingFee: row.shipping_fee,
    total: row.total,
    shipping: {
      name: row.shipping_name,
      phone: row.shipping_phone,
      address: row.shipping_address,
      city: row.city,
      pincode: row.pincode,
    },
    paymentMethod: row.payment_method,
    status: row.status,
    createdAt: row.created_at,
    items,
  };
}

// =====================================================================
// 1. DASHBOARD OVERVIEW STATS
// =====================================================================
router.get('/stats', (req, res, next) => {
  try {
    const totalProducts = db.prepare('SELECT COUNT(*) AS count FROM products').get().count;
    const totalCategories = db.prepare('SELECT COUNT(*) AS count FROM categories').get().count;
    const totalOrders = db.prepare('SELECT COUNT(*) AS count FROM orders').get().count;
    const totalCustomers = db
      .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'customer'")
      .get().count;
    const pendingOrders = db
      .prepare("SELECT COUNT(*) AS count FROM orders WHERE status = 'Pending'")
      .get().count;
    const totalRevenue = db
      .prepare("SELECT COALESCE(SUM(total), 0) AS sum FROM orders WHERE status != 'Cancelled'")
      .get().sum;
    const lowStockCount = db
      .prepare('SELECT COUNT(*) AS count FROM products WHERE stock <= 10')
      .get().count;
    const activeDiscounts = db
      .prepare('SELECT COUNT(*) AS count FROM discounts WHERE is_active = 1')
      .get().count;

    const recentRows = db
      .prepare(`
        SELECT o.*, u.name AS customer_name, u.email AS customer_email
        FROM orders o
        JOIN users u ON u.id = o.user_id
        ORDER BY o.created_at DESC, o.id DESC
        LIMIT 5
      `)
      .all();

    res.json({
      success: true,
      stats: {
        totalProducts,
        totalCategories,
        totalOrders,
        totalCustomers,
        pendingOrders,
        totalRevenue,
        lowStockCount,
        activeDiscounts,
      },
      recentOrders: recentRows.map(formatAdminOrder),
    });
  } catch (err) {
    next(err);
  }
});

// =====================================================================
// 2. PRODUCTS MANAGEMENT (List, Add, Edit / Set Price, Delete)
// =====================================================================
router.get('/products', (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const rows = search
      ? db
          .prepare(`
            ${BASE_PRODUCT_SELECT}
            WHERE LOWER(p.name) LIKE ? OR LOWER(c.name) LIKE ?
            ORDER BY p.id DESC
          `)
          .all(`%${search}%`, `%${search}%`)
      : db.prepare(`${BASE_PRODUCT_SELECT} ORDER BY p.id DESC`).all();

    res.json({
      success: true,
      count: rows.length,
      products: rows.map(formatProduct),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/products — Add a new product
router.post('/products', (req, res, next) => {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const description =
      typeof req.body.description === 'string' ? req.body.description.trim() : '';
    const categoryId = req.body.categoryId;
    const price = Number(req.body.price);
    const hasOriginal =
      req.body.originalPrice !== undefined &&
      req.body.originalPrice !== null &&
      String(req.body.originalPrice).trim() !== '';
    const originalPrice = hasOriginal ? Number(req.body.originalPrice) : null;
    const stock = req.body.stock === undefined ? 0 : Number(req.body.stock);
    const badge = typeof req.body.badge === 'string' ? req.body.badge.trim().slice(0, 24) : '';
    const imageUrl = sanitizeImageUrl(req.body.imageUrl, 'images/cover-magsafe.svg');
    const isFeatured = req.body.featured ? 1 : 0;

    if (name.length < 2 || name.length > 120) {
      return res.status(400).json({
        success: false,
        message: 'Product name must be between 2 and 120 characters.',
      });
    }
    if (!isPositiveInt(categoryId)) {
      return res.status(400).json({
        success: false,
        message: 'Please select a valid category.',
      });
    }
    const categoryExists = db.prepare('SELECT id FROM categories WHERE id = ?').get(Number(categoryId));
    if (!categoryExists) {
      return res.status(400).json({
        success: false,
        message: 'Selected category does not exist.',
      });
    }
    if (!isNonNegativeInt(price)) {
      return res.status(400).json({
        success: false,
        message: 'Price must be a non-negative whole number.',
      });
    }
    if (originalPrice !== null && !isNonNegativeInt(originalPrice)) {
      return res.status(400).json({
        success: false,
        message: 'Original price must be a non-negative whole number.',
      });
    }
    if (!isNonNegativeInt(stock)) {
      return res.status(400).json({
        success: false,
        message: 'Stock must be a non-negative whole number.',
      });
    }
    if (description.length < 5) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a short product description (at least 5 characters).',
      });
    }

    const slug = ensureUniqueSlug('products', name);
    const specsJson = normalizeSpecs(req.body.specs);

    const result = db
      .prepare(`
        INSERT INTO products (
          category_id, name, slug, description, specs,
          price, original_price, stock, badge, image_url, is_featured
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        Number(categoryId),
        name,
        slug,
        description,
        specsJson,
        price,
        originalPrice,
        stock,
        badge,
        imageUrl,
        isFeatured
      );

    const created = db
      .prepare(`${BASE_PRODUCT_SELECT} WHERE p.id = ?`)
      .get(result.lastInsertRowid);

    res.status(201).json({
      success: true,
      message: `Product "${name}" added successfully.`,
      product: formatProduct(created),
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/admin/products/:id — Edit product details, stock, or price
router.put('/products/:id', (req, res, next) => {
  try {
    if (!isPositiveInt(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid product ID.' });
    }
    const productId = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Product not found.' });
    }

    const name =
      req.body.name !== undefined ? String(req.body.name).trim() : existing.name;
    const description =
      req.body.description !== undefined
        ? String(req.body.description).trim()
        : existing.description;
    const categoryId =
      req.body.categoryId !== undefined ? Number(req.body.categoryId) : existing.category_id;
    const price = req.body.price !== undefined ? Number(req.body.price) : existing.price;

    let originalPrice = existing.original_price;
    if (req.body.originalPrice !== undefined) {
      originalPrice =
        req.body.originalPrice === null || String(req.body.originalPrice).trim() === ''
          ? null
          : Number(req.body.originalPrice);
    }

    const stock = req.body.stock !== undefined ? Number(req.body.stock) : existing.stock;
    const badge =
      req.body.badge !== undefined ? String(req.body.badge).trim().slice(0, 24) : existing.badge;
    const imageUrl =
      req.body.imageUrl !== undefined
        ? sanitizeImageUrl(req.body.imageUrl, existing.image_url)
        : existing.image_url;
    const isFeatured =
      req.body.featured !== undefined ? (req.body.featured ? 1 : 0) : existing.is_featured;
    const specsJson =
      req.body.specs !== undefined ? normalizeSpecs(req.body.specs) : existing.specs;

    if (name.length < 2 || name.length > 120) {
      return res.status(400).json({
        success: false,
        message: 'Product name must be between 2 and 120 characters.',
      });
    }
    if (!isPositiveInt(categoryId)) {
      return res.status(400).json({ success: false, message: 'Invalid category ID.' });
    }
    const categoryExists = db.prepare('SELECT id FROM categories WHERE id = ?').get(categoryId);
    if (!categoryExists) {
      return res.status(400).json({ success: false, message: 'Category does not exist.' });
    }
    if (!isNonNegativeInt(price)) {
      return res.status(400).json({
        success: false,
        message: 'Price must be a non-negative whole number.',
      });
    }
    if (originalPrice !== null && !isNonNegativeInt(originalPrice)) {
      return res.status(400).json({
        success: false,
        message: 'Original price must be a non-negative whole number.',
      });
    }
    if (!isNonNegativeInt(stock)) {
      return res.status(400).json({
        success: false,
        message: 'Stock must be a non-negative whole number.',
      });
    }

    const slug =
      name !== existing.name ? ensureUniqueSlug('products', name, productId) : existing.slug;

    db.prepare(`
      UPDATE products
      SET
        category_id = ?,
        name = ?,
        slug = ?,
        description = ?,
        specs = ?,
        price = ?,
        original_price = ?,
        stock = ?,
        badge = ?,
        image_url = ?,
        is_featured = ?
      WHERE id = ?
    `).run(
      categoryId,
      name,
      slug,
      description,
      specsJson,
      price,
      originalPrice,
      stock,
      badge,
      imageUrl,
      isFeatured,
      productId
    );

    const updated = db.prepare(`${BASE_PRODUCT_SELECT} WHERE p.id = ?`).get(productId);
    res.json({
      success: true,
      message: `Product "${name}" updated successfully.`,
      product: formatProduct(updated),
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/admin/products/:id — Delete a product
router.delete('/products/:id', (req, res, next) => {
  try {
    if (!isPositiveInt(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid product ID.' });
    }
    const productId = Number(req.params.id);
    const existing = db.prepare('SELECT id, name FROM products WHERE id = ?').get(productId);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Product not found.' });
    }

    db.prepare('DELETE FROM products WHERE id = ?').run(productId);
    res.json({
      success: true,
      message: `Product "${existing.name}" deleted.`,
    });
  } catch (err) {
    next(err);
  }
});

// =====================================================================
// 3. CATEGORIES MANAGEMENT (List, Add, Delete)
// =====================================================================
router.get('/categories', (req, res, next) => {
  try {
    const rows = db
      .prepare(`
        SELECT
          c.id,
          c.name,
          c.slug,
          c.tagline,
          c.image_url AS image,
          c.accent,
          COUNT(p.id) AS productCount
        FROM categories c
        LEFT JOIN products p ON p.category_id = c.id
        GROUP BY c.id
        ORDER BY c.id ASC
      `)
      .all();

    res.json({ success: true, count: rows.length, categories: rows });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/categories — Add a new category
router.post('/categories', (req, res, next) => {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const tagline = typeof req.body.tagline === 'string' ? req.body.tagline.trim() : '';
    const imageUrl = sanitizeImageUrl(req.body.imageUrl, 'images/cover-magsafe.svg');

    if (name.length < 2 || name.length > 60) {
      return res.status(400).json({
        success: false,
        message: 'Category name must be between 2 and 60 characters.',
      });
    }

    const dup = db
      .prepare('SELECT id FROM categories WHERE LOWER(name) = LOWER(?)')
      .get(name);
    if (dup) {
      return res.status(409).json({
        success: false,
        message: `Category "${name}" already exists.`,
      });
    }

    const slug = ensureUniqueSlug('categories', name);
    const result = db
      .prepare('INSERT INTO categories (name, slug, tagline, image_url) VALUES (?, ?, ?, ?)')
      .run(name, slug, tagline, imageUrl);

    const created = db
      .prepare('SELECT id, name, slug, tagline, image_url AS image, accent FROM categories WHERE id = ?')
      .get(result.lastInsertRowid);

    res.status(201).json({
      success: true,
      message: `Category "${name}" added.`,
      category: { ...created, productCount: 0 },
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/admin/categories/:id — Remove empty category
router.delete('/categories/:id', (req, res, next) => {
  try {
    if (!isPositiveInt(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid category ID.' });
    }
    const catId = Number(req.params.id);
    const category = db.prepare('SELECT id, name FROM categories WHERE id = ?').get(catId);
    if (!category) {
      return res.status(404).json({ success: false, message: 'Category not found.' });
    }

    const prodCount = db
      .prepare('SELECT COUNT(*) AS count FROM products WHERE category_id = ?')
      .get(catId).count;

    if (prodCount > 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot delete "${category.name}" while ${prodCount} product(s) still belong to it.`,
      });
    }

    db.prepare('DELETE FROM categories WHERE id = ?').run(catId);
    res.json({
      success: true,
      message: `Category "${category.name}" deleted.`,
    });
  } catch (err) {
    next(err);
  }
});

// =====================================================================
// 4. DISCOUNTS / COUPONS MANAGEMENT (List, Add, Toggle, Delete)
// =====================================================================
router.get('/discounts', (req, res, next) => {
  try {
    const rows = db
      .prepare(`
        SELECT
          id,
          code,
          type,
          value,
          min_order AS minOrder,
          is_active AS isActive,
          expires_at AS expiresAt,
          created_at AS createdAt
        FROM discounts
        ORDER BY id DESC
      `)
      .all()
      .map((r) => ({ ...r, isActive: Boolean(r.isActive) }));

    res.json({ success: true, count: rows.length, discounts: rows });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/discounts — Create a new discount coupon
router.post('/discounts', (req, res, next) => {
  try {
    const code = typeof req.body.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    const type = req.body.type === 'flat' ? 'flat' : req.body.type === 'percent' ? 'percent' : '';
    const value = Number(req.body.value);
    const minOrder = req.body.minOrder === undefined || req.body.minOrder === '' ? 0 : Number(req.body.minOrder);
    const expiresAt =
      typeof req.body.expiresAt === 'string' && req.body.expiresAt.trim()
        ? req.body.expiresAt.trim()
        : null;
    const isActive = req.body.isActive === false ? 0 : 1;

    if (!/^[A-Z0-9_-]{3,20}$/.test(code)) {
      return res.status(400).json({
        success: false,
        message: 'Coupon code must be 3–20 letters/numbers (e.g. SAVE15).',
      });
    }
    if (!type) {
      return res.status(400).json({
        success: false,
        message: 'Discount type must be either "percent" or "flat".',
      });
    }
    if (!isPositiveInt(value)) {
      return res.status(400).json({
        success: false,
        message: 'Discount value must be a positive whole number.',
      });
    }
    if (type === 'percent' && value > 90) {
      return res.status(400).json({
        success: false,
        message: 'Percentage discount cannot exceed 90%.',
      });
    }
    if (!isNonNegativeInt(minOrder)) {
      return res.status(400).json({
        success: false,
        message: 'Minimum order amount must be 0 or higher.',
      });
    }

    const exists = db.prepare('SELECT id FROM discounts WHERE code = ?').get(code);
    if (exists) {
      return res.status(409).json({
        success: false,
        message: `Coupon code "${code}" already exists.`,
      });
    }

    const result = db
      .prepare(`
        INSERT INTO discounts (code, type, value, min_order, is_active, expires_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(code, type, value, minOrder, isActive, expiresAt);

    const created = db
      .prepare(`
        SELECT id, code, type, value, min_order AS minOrder, is_active AS isActive, expires_at AS expiresAt, created_at AS createdAt
        FROM discounts
        WHERE id = ?
      `)
      .get(result.lastInsertRowid);

    res.status(201).json({
      success: true,
      message: `Discount code "${code}" created.`,
      discount: { ...created, isActive: Boolean(created.isActive) },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/admin/discounts/:id — Toggle active state
router.patch('/discounts/:id', (req, res, next) => {
  try {
    if (!isPositiveInt(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid discount ID.' });
    }
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM discounts WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Discount not found.' });
    }

    const nextActive =
      req.body.isActive !== undefined ? (req.body.isActive ? 1 : 0) : existing.is_active ? 0 : 1;

    db.prepare('UPDATE discounts SET is_active = ? WHERE id = ?').run(nextActive, id);

    res.json({
      success: true,
      message: `Coupon "${existing.code}" is now ${nextActive ? 'active' : 'paused'}.`,
      discount: {
        id: existing.id,
        code: existing.code,
        type: existing.type,
        value: existing.value,
        minOrder: existing.min_order,
        isActive: Boolean(nextActive),
        expiresAt: existing.expires_at,
      },
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/admin/discounts/:id — Delete a coupon
router.delete('/discounts/:id', (req, res, next) => {
  try {
    if (!isPositiveInt(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid discount ID.' });
    }
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT id, code FROM discounts WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Discount not found.' });
    }

    db.prepare('DELETE FROM discounts WHERE id = ?').run(id);
    res.json({
      success: true,
      message: `Coupon "${existing.code}" deleted.`,
    });
  } catch (err) {
    next(err);
  }
});

// =====================================================================
// 5. ORDERS MANAGEMENT (View All Orders & Update Order Status)
// =====================================================================
router.get('/orders', (req, res, next) => {
  try {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const rows =
      statusFilter && VALID_ORDER_STATUSES.includes(statusFilter)
        ? db
            .prepare(`
              SELECT o.*, u.name AS customer_name, u.email AS customer_email
              FROM orders o
              JOIN users u ON u.id = o.user_id
              WHERE o.status = ?
              ORDER BY o.created_at DESC, o.id DESC
            `)
            .all(statusFilter)
        : db
            .prepare(`
              SELECT o.*, u.name AS customer_name, u.email AS customer_email
              FROM orders o
              JOIN users u ON u.id = o.user_id
              ORDER BY o.created_at DESC, o.id DESC
            `)
            .all();

    res.json({
      success: true,
      count: rows.length,
      orders: rows.map(formatAdminOrder),
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/admin/orders/:id/status — Update order fulfillment status
router.put('/orders/:id/status', (req, res, next) => {
  try {
    if (!isPositiveInt(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid order ID.' });
    }
    const orderId = Number(req.params.id);
    const nextStatus = typeof req.body.status === 'string' ? req.body.status.trim() : '';

    if (!VALID_ORDER_STATUSES.includes(nextStatus)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status. Allowed: ${VALID_ORDER_STATUSES.join(', ')}.`,
      });
    }

    const existing = db.prepare('SELECT id, order_number FROM orders WHERE id = ?').get(orderId);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(nextStatus, orderId);

    const updated = db
      .prepare(`
        SELECT o.*, u.name AS customer_name, u.email AS customer_email
        FROM orders o
        JOIN users u ON u.id = o.user_id
        WHERE o.id = ?
      `)
      .get(orderId);

    res.json({
      success: true,
      message: `Order ${existing.order_number} marked as ${nextStatus}.`,
      order: formatAdminOrder(updated),
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
