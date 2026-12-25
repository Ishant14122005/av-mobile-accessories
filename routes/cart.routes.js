// =====================================================================
// routes/cart.routes.js — Logged-in customer shopping cart (SQLite)
// All routes require authentication.
// =====================================================================

const express = require('express');
const { db } = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const {
  isPositiveInt,
  getShippingConfig,
  calculateShipping,
} = require('../utils/validators');

const router = express.Router();

// Protect all cart endpoints
router.use(requireAuth);

/**
 * Helper: loads the logged-in user's full cart with live prices & totals.
 */
function buildCartResponse(userId) {
  const rows = db
    .prepare(`
      SELECT
        ci.product_id AS productId,
        ci.quantity,
        p.name,
        p.slug,
        p.price,
        p.original_price AS originalPrice,
        p.stock,
        p.image_url AS image,
        c.name AS categoryName
      FROM cart_items ci
      JOIN products p ON p.id = ci.product_id
      JOIN categories c ON c.id = p.category_id
      WHERE ci.user_id = ?
      ORDER BY ci.id DESC
    `)
    .all(userId);

  const items = rows.map((row) => ({
    ...row,
    lineTotal: row.price * row.quantity,
  }));

  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const shipping = calculateShipping(subtotal);
  const total = subtotal + shipping;
  const { freeShippingThreshold } = getShippingConfig();

  return {
    items,
    itemCount,
    subtotal,
    shipping,
    total,
    freeShippingThreshold,
  };
}

// GET /api/cart — Get current user's cart
router.get('/', (req, res, next) => {
  try {
    res.json({
      success: true,
      cart: buildCartResponse(req.user.id),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/cart/items — Add a product to cart (or increase quantity)
router.post('/items', (req, res, next) => {
  try {
    const productId = req.body.productId;
    const quantity = req.body.quantity === undefined ? 1 : req.body.quantity;

    if (!isPositiveInt(productId)) {
      return res.status(400).json({
        success: false,
        message: 'A valid productId is required.',
      });
    }
    if (!isPositiveInt(quantity) || Number(quantity) > 99) {
      return res.status(400).json({
        success: false,
        message: 'Quantity must be a whole number between 1 and 99.',
      });
    }

    const pid = Number(productId);
    const qtyToAdd = Number(quantity);

    const product = db.prepare('SELECT id, name, stock FROM products WHERE id = ?').get(pid);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found.',
      });
    }
    if (product.stock <= 0) {
      return res.status(400).json({
        success: false,
        message: `"${product.name}" is currently out of stock.`,
      });
    }

    const existing = db
      .prepare('SELECT quantity FROM cart_items WHERE user_id = ? AND product_id = ?')
      .get(req.user.id, pid);

    const newQty = (existing ? existing.quantity : 0) + qtyToAdd;
    if (newQty > product.stock) {
      return res.status(400).json({
        success: false,
        message: `Only ${product.stock} unit(s) of "${product.name}" available in stock.`,
      });
    }

    if (existing) {
      db.prepare(
        "UPDATE cart_items SET quantity = ?, updated_at = datetime('now') WHERE user_id = ? AND product_id = ?"
      ).run(newQty, req.user.id, pid);
    } else {
      db.prepare(
        'INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)'
      ).run(req.user.id, pid, newQty);
    }

    res.status(201).json({
      success: true,
      message: `Added "${product.name}" to your cart.`,
      cart: buildCartResponse(req.user.id),
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/cart/items/:productId — Set exact quantity (0 removes item)
router.put('/items/:productId', (req, res, next) => {
  try {
    if (!isPositiveInt(req.params.productId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID.',
      });
    }
    const pid = Number(req.params.productId);
    const qty = Number(req.body.quantity);

    if (!Number.isInteger(qty) || qty < 0 || qty > 99) {
      return res.status(400).json({
        success: false,
        message: 'Quantity must be a whole number between 0 and 99.',
      });
    }

    const existing = db
      .prepare('SELECT id FROM cart_items WHERE user_id = ? AND product_id = ?')
      .get(req.user.id, pid);

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: 'Item not found in your cart.',
      });
    }

    if (qty === 0) {
      db.prepare('DELETE FROM cart_items WHERE user_id = ? AND product_id = ?').run(
        req.user.id,
        pid
      );
      return res.json({
        success: true,
        message: 'Item removed from cart.',
        cart: buildCartResponse(req.user.id),
      });
    }

    const product = db.prepare('SELECT name, stock FROM products WHERE id = ?').get(pid);
    if (!product || qty > product.stock) {
      return res.status(400).json({
        success: false,
        message: `Only ${product ? product.stock : 0} unit(s) available in stock.`,
      });
    }

    db.prepare(
      "UPDATE cart_items SET quantity = ?, updated_at = datetime('now') WHERE user_id = ? AND product_id = ?"
    ).run(qty, req.user.id, pid);

    res.json({
      success: true,
      message: 'Cart updated.',
      cart: buildCartResponse(req.user.id),
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/cart/items/:productId — Remove one product from cart
router.delete('/items/:productId', (req, res, next) => {
  try {
    if (!isPositiveInt(req.params.productId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID.',
      });
    }

    const result = db
      .prepare('DELETE FROM cart_items WHERE user_id = ? AND product_id = ?')
      .run(req.user.id, Number(req.params.productId));

    if (result.changes === 0) {
      return res.status(404).json({
        success: false,
        message: 'Item not found in your cart.',
      });
    }

    res.json({
      success: true,
      message: 'Item removed from cart.',
      cart: buildCartResponse(req.user.id),
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/cart — Clear all items in cart
router.delete('/', (req, res, next) => {
  try {
    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(req.user.id);
    res.json({
      success: true,
      message: 'Cart cleared.',
      cart: buildCartResponse(req.user.id),
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
