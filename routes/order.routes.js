// =====================================================================
// routes/order.routes.js — Place COD orders, coupons & order history
// All routes require authentication. Totals are ALWAYS calculated server-side.
// =====================================================================

const express = require('express');
const { db } = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const {
  isPositiveInt,
  isValidPhone,
  isValidPincode,
  calculateShipping,
} = require('../utils/validators');

const router = express.Router();

// Protect all order routes
router.use(requireAuth);

/**
 * Helper: validates a coupon code against SQLite and returns discount details.
 */
function evaluateCoupon(rawCode, subtotal) {
  if (!rawCode || typeof rawCode !== 'string' || !rawCode.trim()) {
    return { valid: true, code: null, discountAmount: 0 };
  }

  const code = rawCode.trim().toUpperCase();
  const coupon = db.prepare('SELECT * FROM discounts WHERE code = ?').get(code);

  if (!coupon || coupon.is_active !== 1) {
    return { valid: false, message: `Coupon code "${code}" is invalid or inactive.` };
  }

  if (coupon.expires_at) {
    // Treat YYYY-MM-DD expiry dates as inclusive through end of day UTC
    const expiryIso = /^\d{4}-\d{2}-\d{2}$/.test(coupon.expires_at)
      ? `${coupon.expires_at}T23:59:59.999Z`
      : coupon.expires_at;
    if (new Date(expiryIso).getTime() < Date.now()) {
      return { valid: false, message: `Coupon code "${code}" has expired.` };
    }
  }

  if (subtotal < coupon.min_order) {
    return {
      valid: false,
      message: `Minimum order of ₹${coupon.min_order} required for code "${code}".`,
    };
  }

  const discountAmount =
    coupon.type === 'percent'
      ? Math.round((subtotal * coupon.value) / 100)
      : Math.min(coupon.value, subtotal);

  return {
    valid: true,
    code: coupon.code,
    discountAmount,
  };
}

/**
 * Helper: attaches items[] to each order record.
 */
function attachOrderItems(orderRow) {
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
    .all(orderRow.id);

  return {
    id: orderRow.id,
    orderNumber: orderRow.order_number,
    discountCode: orderRow.discount_code,
    subtotal: orderRow.subtotal,
    discountAmount: orderRow.discount_amount,
    shippingFee: orderRow.shipping_fee,
    total: orderRow.total,
    shipping: {
      name: orderRow.shipping_name,
      phone: orderRow.shipping_phone,
      address: orderRow.shipping_address,
      city: orderRow.city,
      pincode: orderRow.pincode,
    },
    paymentMethod: orderRow.payment_method,
    status: orderRow.status,
    createdAt: orderRow.created_at,
    items,
  };
}

// POST /api/orders/validate-coupon — Preview coupon savings before checkout
router.post('/validate-coupon', (req, res, next) => {
  try {
    const code = req.body.code;
    const subtotalRow = db
      .prepare(`
        SELECT COALESCE(SUM(ci.quantity * p.price), 0) AS subtotal
        FROM cart_items ci
        JOIN products p ON p.id = ci.product_id
        WHERE ci.user_id = ?
      `)
      .get(req.user.id);

    const subtotal = Number(req.body.subtotal) > 0 ? Number(req.body.subtotal) : subtotalRow.subtotal;
    const result = evaluateCoupon(code, subtotal);

    if (!result.valid) {
      return res.status(400).json({ success: false, message: result.message });
    }

    const afterDiscount = Math.max(0, subtotal - result.discountAmount);
    const shippingFee = calculateShipping(afterDiscount);

    res.json({
      success: true,
      code: result.code,
      subtotal,
      discountAmount: result.discountAmount,
      shippingFee,
      total: afterDiscount + shippingFee,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/orders — Place a new Cash on Delivery (COD) order
router.post('/', (req, res, next) => {
  try {
    const shippingName =
      typeof req.body.shippingName === 'string' ? req.body.shippingName.trim() : '';
    const shippingPhone =
      typeof req.body.shippingPhone === 'string' ? req.body.shippingPhone.trim() : '';
    const shippingAddress =
      typeof req.body.shippingAddress === 'string' ? req.body.shippingAddress.trim() : '';
    const city = typeof req.body.city === 'string' ? req.body.city.trim() : '';
    const pincode = typeof req.body.pincode === 'string' ? req.body.pincode.trim() : '';
    const couponCode =
      typeof req.body.couponCode === 'string' ? req.body.couponCode.trim() : '';

    // Validate shipping details
    if (shippingName.length < 2) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid recipient name.',
      });
    }
    if (!isValidPhone(shippingPhone)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid 10–15 digit phone number.',
      });
    }
    if (shippingAddress.length < 5) {
      return res.status(400).json({
        success: false,
        message: 'Please enter your complete street address.',
      });
    }
    if (city.length < 2) {
      return res.status(400).json({
        success: false,
        message: 'Please enter your city.',
      });
    }
    if (!isValidPincode(pincode)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid 6-digit pincode.',
      });
    }

    // Run everything inside a SQLite transaction so stock & orders stay in sync
    const placeOrderTransaction = db.transaction(() => {
      // Load requested items from client payload OR fall back to the saved DB cart
      let requestedItems = [];
      if (Array.isArray(req.body.items) && req.body.items.length > 0) {
        requestedItems = req.body.items.map((item) => {
          if (!isPositiveInt(item.productId) || !isPositiveInt(item.quantity)) {
            const err = new Error('Each order item must have a valid productId and quantity.');
            err.statusCode = 400;
            throw err;
          }
          return { productId: Number(item.productId), quantity: Number(item.quantity) };
        });
      } else {
        requestedItems = db
          .prepare('SELECT product_id AS productId, quantity FROM cart_items WHERE user_id = ?')
          .all(req.user.id);
      }

      if (requestedItems.length === 0) {
        const err = new Error('Your cart is empty. Add products before placing an order.');
        err.statusCode = 400;
        throw err;
      }

      // Fetch live product prices & verify stock
      const getProduct = db.prepare('SELECT id, name, price, stock, image_url FROM products WHERE id = ?');
      const verifiedItems = [];
      let subtotal = 0;

      for (const reqItem of requestedItems) {
        const product = getProduct.get(reqItem.productId);
        if (!product) {
          const err = new Error(`Product ID ${reqItem.productId} does not exist.`);
          err.statusCode = 404;
          throw err;
        }
        if (product.stock < reqItem.quantity) {
          const err = new Error(
            `Only ${product.stock} unit(s) of "${product.name}" left in stock.`
          );
          err.statusCode = 400;
          throw err;
        }

        verifiedItems.push({
          productId: product.id,
          name: product.name,
          image: product.image_url,
          unitPrice: product.price,
          quantity: reqItem.quantity,
        });
        subtotal += product.price * reqItem.quantity;
      }

      // Validate optional discount code on server
      const couponResult = evaluateCoupon(couponCode, subtotal);
      if (!couponResult.valid) {
        const err = new Error(couponResult.message);
        err.statusCode = 400;
        throw err;
      }

      const afterDiscount = Math.max(0, subtotal - couponResult.discountAmount);
      const shippingFee = calculateShipping(afterDiscount);
      const total = afterDiscount + shippingFee;

      const year = new Date().getFullYear();
      const tempNumber = `AV-${year}-${Date.now()}`;

      const insertOrder = db
        .prepare(`
          INSERT INTO orders (
            order_number, user_id, discount_code, subtotal, discount_amount,
            shipping_fee, total, shipping_name, shipping_phone,
            shipping_address, city, pincode, payment_method, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'COD', 'Pending')
        `)
        .run(
          tempNumber,
          req.user.id,
          couponResult.code,
          subtotal,
          couponResult.discountAmount,
          shippingFee,
          total,
          shippingName,
          shippingPhone,
          shippingAddress,
          city,
          pincode
        );

      const orderId = insertOrder.lastInsertRowid;
      const friendlyOrderNumber = `AV-${year}-${String(1000 + Number(orderId))}`;
      db.prepare('UPDATE orders SET order_number = ? WHERE id = ?').run(
        friendlyOrderNumber,
        orderId
      );

      const insertItem = db.prepare(`
        INSERT INTO order_items (order_id, product_id, product_name, product_image, unit_price, quantity)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      const decrementStock = db.prepare(
        'UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?'
      );

      for (const item of verifiedItems) {
        insertItem.run(orderId, item.productId, item.name, item.image, item.unitPrice, item.quantity);
        const stockResult = decrementStock.run(item.quantity, item.productId, item.quantity);
        if (stockResult.changes === 0) {
          const err = new Error(`Insufficient stock for "${item.name}".`);
          err.statusCode = 400;
          throw err;
        }
      }

      // Clear customer's saved cart after order succeeds
      db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(req.user.id);

      return db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    });

    const createdOrder = placeOrderTransaction();

    res.status(201).json({
      success: true,
      message: 'Order placed successfully! Payment method: Cash on Delivery.',
      order: attachOrderItems(createdOrder),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/orders — Get logged-in customer's orders (newest first)
router.get('/', (req, res, next) => {
  try {
    const rows = db
      .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC')
      .all(req.user.id);

    res.json({
      success: true,
      count: rows.length,
      orders: rows.map(attachOrderItems),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/orders/:id — Get one specific order (owned by customer or admin)
router.get('/:id', (req, res, next) => {
  try {
    if (!isPositiveInt(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID.',
      });
    }

    const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(Number(req.params.id));
    if (!row) {
      return res.status(404).json({
        success: false,
        message: 'Order not found.',
      });
    }

    if (row.user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to view this order.',
      });
    }

    res.json({
      success: true,
      order: attachOrderItems(row),
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
