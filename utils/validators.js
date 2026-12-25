// =====================================================================
// utils/validators.js — Simple input validation & pricing helpers
// =====================================================================

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function isPositiveInt(value) {
  const num = Number(value);
  return Number.isInteger(num) && num > 0;
}

function isValidPhone(phone) {
  if (typeof phone !== 'string') return false;
  const digits = phone.replace(/[\s\-+()]/g, '');
  return /^\d{10,15}$/.test(digits);
}

function isValidPincode(pincode) {
  return typeof pincode === 'string' && /^\d{6}$/.test(pincode.trim());
}

function formatProduct(row) {
  if (!row) return null;
  let parsedSpecs = [];
  try {
    parsedSpecs = JSON.parse(row.specs || '[]');
  } catch {
    parsedSpecs = [];
  }

  return {
    id: row.id,
    categoryId: row.category_id,
    categorySlug: row.category_slug,
    categoryName: row.category_name,
    name: row.name,
    slug: row.slug,
    description: row.description,
    specs: parsedSpecs,
    price: row.price,
    originalPrice: row.original_price,
    stock: row.stock,
    rating: row.rating,
    reviews: row.reviews_count,
    badge: row.badge || '',
    image: row.image_url,
    featured: Boolean(row.is_featured),
    createdAt: row.created_at,
  };
}

function getShippingConfig() {
  const threshold = Number(process.env.FREE_SHIPPING_THRESHOLD);
  const fee = Number(process.env.SHIPPING_FEE);
  return {
    freeShippingThreshold: Number.isFinite(threshold) && threshold >= 0 ? threshold : 499,
    shippingFee: Number.isFinite(fee) && fee >= 0 ? fee : 49,
  };
}

function calculateShipping(amountAfterDiscount) {
  const { freeShippingThreshold, shippingFee } = getShippingConfig();
  if (amountAfterDiscount <= 0 || amountAfterDiscount >= freeShippingThreshold) {
    return 0;
  }
  return shippingFee;
}

function slugify(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function isNonNegativeInt(value) {
  const num = Number(value);
  return Number.isInteger(num) && num >= 0;
}

module.exports = {
  isValidEmail,
  isPositiveInt,
  isNonNegativeInt,
  isValidPhone,
  isValidPincode,
  slugify,
  formatProduct,
  getShippingConfig,
  calculateShipping,
};
