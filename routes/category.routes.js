// =====================================================================
// routes/category.routes.js — Public category listing API
// =====================================================================

const express = require('express');
const { db } = require('../config/db');

const router = express.Router();

// GET /api/categories — Get all categories with product counts
router.get('/', (req, res, next) => {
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

    res.json({
      success: true,
      count: rows.length,
      categories: rows,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
