// =====================================================================
// server.js — Main entry point for AV Mobile Accessories backend
// Run with:  npm start  (or  npm run dev  for auto-restart)
// =====================================================================

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');

const { db, dbPath, initializeDatabase } = require('./config/db');
const { seedDatabase } = require('./data/seed');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const authRoutes = require('./routes/auth.routes');
const categoryRoutes = require('./routes/category.routes');
const productRoutes = require('./routes/product.routes');
const cartRoutes = require('./routes/cart.routes');
const orderRoutes = require('./routes/order.routes');
const adminRoutes = require('./routes/admin.routes');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Needed on Render so secure cookies & client IPs work behind its proxy
app.set('trust proxy', 1);

// Basic security headers (lightweight & beginner-friendly)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Middleware to read JSON bodies and cookies
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Initialize SQLite tables & auto-seed sample data if the database is brand new
initializeDatabase();
const categoryCount = db.prepare('SELECT COUNT(*) AS count FROM categories').get().count;
if (categoryCount === 0) {
  console.log('Empty database detected — seeding starter categories, products & coupons...');
  seedDatabase();
}

// Health check endpoint (used by Render to verify server is healthy)
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    status: 'ok',
    store: 'AV Mobile Accessories',
    database: 'connected',
  });
});

// REST API Routes
app.use('/api/auth', authRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/products', productRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/admin', adminRoutes);

// JSON 404 for unknown API paths
app.use('/api', notFoundHandler);

// Clean SEO-friendly Blog URLs (no .html extension)
app.get('/blog/index.html', (req, res) => res.redirect(301, '/blog'));
app.get('/blog', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'blog', 'index.html'));
});
app.get('/blog/:slug.html', (req, res, next) => {
  const safeSlug = path.basename(req.params.slug);
  if (!/^[a-z0-9-]+$/i.test(safeSlug)) return next();
  res.redirect(301, `/blog/${safeSlug}`);
});
app.get('/blog/:slug', (req, res, next) => {
  const safeSlug = path.basename(req.params.slug);
  if (!/^[a-z0-9-]+$/i.test(safeSlug)) return next();
  const articlePath = path.join(__dirname, 'public', 'blog', `${safeSlug}.html`);
  if (fs.existsSync(articlePath)) {
    return res.sendFile(articlePath);
  }
  next();
});

// Serve the static frontend from /public
app.use(express.static(path.join(__dirname, 'public')));

// Fallback: serve homepage for unknown browser URLs
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Centralized error handler (must be registered last)
app.use(errorHandler);

// Only bind a port when run directly (`node server.js` / Render).
// On Vercel serverless, we export `app` instead.
if (require.main === module && !process.env.VERCEL) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AV Mobile Accessories server running at http://localhost:${PORT}`);
    console.log(`SQLite database: ${dbPath}`);
  });
}

module.exports = app;
