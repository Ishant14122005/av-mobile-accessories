// =====================================================================
// routes/product.routes.js — Get all products & single product details
// =====================================================================

const express = require('express');
const { db } = require('../config/db');
const { formatProduct, isPositiveInt } = require('../utils/validators');

const router = express.Router();

const BASE_PRODUCT_SELECT = `
  SELECT
    p.*,
    c.name AS category_name,
    c.slug AS category_slug
  FROM products p
  JOIN categories c ON c.id = p.category_id
`;

// GET /api/products — List products with optional search, category, featured & sort
router.get('/', (req, res, next) => {
  try {
    const { category, search, featured, sort } = req.query;
    const conditions = [];
    const params = {};

    if (category && category !== 'all') {
      if (isPositiveInt(category)) {
        conditions.push('p.category_id = @categoryId');
        params.categoryId = Number(category);
      } else {
        conditions.push('c.slug = @categorySlug');
        params.categorySlug = String(category).trim().toLowerCase();
      }
    }

    if (featured === 'true' || featured === '1') {
      conditions.push('p.is_featured = 1');
    }

    if (search && String(search).trim() !== '') {
      conditions.push(
        '(LOWER(p.name) LIKE @q OR LOWER(p.description) LIKE @q OR LOWER(c.name) LIKE @q)'
      );
      params.q = `%${String(search).trim().toLowerCase()}%`;
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    let orderBy = 'ORDER BY p.is_featured DESC, p.rating DESC, p.id ASC';
    switch (sort) {
      case 'price-asc':
        orderBy = 'ORDER BY p.price ASC';
        break;
      case 'price-desc':
        orderBy = 'ORDER BY p.price DESC';
        break;
      case 'rating':
        orderBy = 'ORDER BY p.rating DESC, p.reviews_count DESC';
        break;
      case 'newest':
        orderBy = 'ORDER BY p.created_at DESC, p.id DESC';
        break;
      default:
        break;
    }

    const rows = db
      .prepare(`${BASE_PRODUCT_SELECT} ${whereClause} ${orderBy}`)
      .all(params);

    const products = rows.map(formatProduct);

    res.json({
      success: true,
      count: products.length,
      products,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/products/:idOrSlug — Single product details + related products
router.get('/:idOrSlug', (req, res, next) => {
  try {
    const param = req.params.idOrSlug.trim();
    const row = isPositiveInt(param)
      ? db.prepare(`${BASE_PRODUCT_SELECT} WHERE p.id = ?`).get(Number(param))
      : db.prepare(`${BASE_PRODUCT_SELECT} WHERE p.slug = ?`).get(param.toLowerCase());

    if (!row) {
      return res.status(404).json({
        success: false,
        message: 'Product not found.',
      });
    }

    const relatedRows = db
      .prepare(`
        ${BASE_PRODUCT_SELECT}
        WHERE p.category_id = ? AND p.id != ?
        ORDER BY p.is_featured DESC, p.rating DESC
        LIMIT 4
      `)
      .all(row.category_id, row.id);

    res.json({
      success: true,
      product: formatProduct(row),
      relatedProducts: relatedRows.map(formatProduct),
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
