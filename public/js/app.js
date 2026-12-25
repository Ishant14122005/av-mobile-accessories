/* =====================================================================
   public/js/app.js — Storefront connected to Express + SQLite Backend
   Features: live search, categories, cart sync, auth, COD checkout
   ===================================================================== */

const state = {
  user: null,
  categories: [],
  allProducts: [],
  products: [],
  activeCategory: 'all',
  searchQuery: '',
  sortBy: 'featured',
  pendingCheckoutAfterAuth: false,
  usingOfflineFallback: false,
};

let searchDebounceTimer = null;

function getDiscountPercent(price, originalPrice) {
  if (!originalPrice || originalPrice <= price) return 0;
  return Math.round(((originalPrice - price) / originalPrice) * 100);
}

/* ---------- Toast Notifications ---------- */
function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const isErr = type === 'error';
  const toast = document.createElement('div');
  const icon = isErr
    ? `<span class="w-5 h-5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">!</span>`
    : type === 'success'
    ? `<span class="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">✓</span>`
    : `<span class="w-5 h-5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">i</span>`;

  toast.className = `toast-enter pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-xl bg-white dark:bg-slate-800 border shadow-lg text-sm font-medium ${
    isErr
      ? 'border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300'
      : 'border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100'
  }`;
  toast.innerHTML = `${icon}<span>${escapeHtml(message)}</span>`;

  container.appendChild(toast);
  setTimeout(() => {
    toast.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(8px)';
    setTimeout(() => toast.remove(), 260);
  }, 2700);
}

/* ---------- Star Rating Helper ---------- */
function renderStars(rating) {
  const full = Math.round(Number(rating || 4.5));
  let html = '';
  for (let i = 1; i <= 5; i++) {
    html += `<svg class="w-3.5 h-3.5 ${
      i <= full ? 'text-amber-400' : 'text-slate-300 dark:text-slate-600'
    }" fill="currentColor" viewBox="0 0 20 20"><path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"/></svg>`;
  }
  return html;
}

/* ---------- Load Live Data From Backend (with Graceful Fallback) ---------- */
function normalizeFallbackData() {
  state.categories = CATEGORIES.map((c, idx) => ({
    id: idx + 1,
    slug: c.id,
    name: c.name,
    tagline: c.tagline,
    image: c.image,
    accent: c.accent,
    productCount: PRODUCTS.filter((p) => p.categoryId === c.id).length,
  }));
  state.allProducts = PRODUCTS.map((p) => ({
    ...p,
    categorySlug: p.categoryId,
  }));
  state.products = [...state.allProducts];
  state.usingOfflineFallback = true;
}

async function loadInitialCatalog() {
  try {
    const [catRes, prodRes] = await Promise.all([
      API.get('/api/categories'),
      API.get('/api/products'),
    ]);
    state.categories = catRes.categories || [];
    state.allProducts = prodRes.products || [];
    state.products = [...state.allProducts];
    state.usingOfflineFallback = false;
  } catch {
    normalizeFallbackData();
  }

  renderCategories();
  renderFilterPills();
  renderProducts();
}

async function fetchFilteredProducts() {
  if (state.usingOfflineFallback) {
    let list = [...state.allProducts];
    if (state.activeCategory !== 'all') {
      list = list.filter((p) => p.categorySlug === state.activeCategory);
    }
    if (state.searchQuery.trim()) {
      const q = state.searchQuery.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q)
      );
    }
    if (state.sortBy === 'price-asc') list.sort((a, b) => a.price - b.price);
    else if (state.sortBy === 'price-desc') list.sort((a, b) => b.price - a.price);
    else if (state.sortBy === 'rating') list.sort((a, b) => b.rating - a.rating);
    state.products = list;
    renderProducts();
    return;
  }

  try {
    const params = new URLSearchParams();
    if (state.activeCategory !== 'all') params.set('category', state.activeCategory);
    if (state.searchQuery.trim()) params.set('search', state.searchQuery.trim());
    if (state.sortBy) params.set('sort', state.sortBy);

    const res = await API.get(`/api/products?${params.toString()}`);
    state.products = res.products || [];
    renderProducts();
  } catch (err) {
    showToast(err.message || 'Could not load products.', 'error');
  }
}

async function refreshUserSession() {
  try {
    const res = await API.get('/api/auth/me');
    state.user = res.user;
    Cart.isLoggedIn = true;
    await Cart.loadFromServer();
  } catch {
    state.user = null;
    Cart.isLoggedIn = false;
    Cart.loadGuestCart();
    Cart.render();
  }
  renderAuthControls();
}

/* ---------- Render Navbar User Controls ---------- */
function renderAuthControls() {
  const desktopArea = document.getElementById('nav-auth-area');
  const mobileArea = document.getElementById('mobile-auth-area');

  if (state.user) {
    const firstName = escapeHtml(state.user.name.split(' ')[0]);
    const adminLink =
      state.user.role === 'admin'
        ? `<a href="admin.html" class="block px-4 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800 hover:text-blue-600">Admin Dashboard</a>`
        : '';

    if (desktopArea) {
      desktopArea.innerHTML = `
        <div class="relative group hidden sm:block ml-1">
          <button
            type="button"
            class="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-blue-50 dark:bg-slate-800 border border-blue-200/80 dark:border-slate-700 text-blue-700 dark:text-blue-300 text-sm font-semibold hover:bg-blue-100 dark:hover:bg-slate-700 transition"
          >
            <span class="w-6 h-6 rounded-full bg-blue-600 text-white text-xs flex items-center justify-center font-bold uppercase">${escapeHtml(state.user.name.charAt(0))}</span>
            <span>${firstName}</span>
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5"/></svg>
          </button>
          <div class="invisible opacity-0 group-hover:visible group-hover:opacity-100 focus-within:visible focus-within:opacity-100 transition absolute right-0 top-full pt-2 w-48 z-50">
            <div class="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl py-2">
              <div class="px-4 py-2 border-b border-slate-100 dark:border-slate-800">
                <p class="text-xs font-bold text-slate-900 dark:text-white truncate">${escapeHtml(state.user.name)}</p>
                <p class="text-[11px] text-slate-500 truncate">${escapeHtml(state.user.email)}</p>
              </div>
              <a href="orders.html" class="block px-4 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800 hover:text-blue-600">My Orders</a>
              ${adminLink}
              <button type="button" onclick="logoutCustomer()" class="w-full text-left px-4 py-2 text-sm text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10">Logout</button>
            </div>
          </div>
        </div>
      `;
    }

    if (mobileArea) {
      mobileArea.innerHTML = `
        <div class="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
          <p class="px-3 text-xs font-semibold text-slate-500">Signed in as ${escapeHtml(state.user.name)}</p>
          <a href="orders.html" class="block px-3 py-2.5 rounded-xl hover:bg-blue-50 dark:hover:bg-slate-800 text-blue-600 dark:text-blue-400 font-semibold">My Orders</a>
          ${state.user.role === 'admin' ? `<a href="admin.html" class="block px-3 py-2.5 rounded-xl hover:bg-blue-50 dark:hover:bg-slate-800">Admin Dashboard</a>` : ''}
          <button type="button" onclick="logoutCustomer()" class="w-full text-left px-3 py-2.5 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 font-semibold">Logout</button>
        </div>
      `;
    }
  } else {
    if (desktopArea) {
      desktopArea.innerHTML = `
        <button
          type="button"
          onclick="openAuthModal('login')"
          class="hidden sm:inline-flex items-center gap-1.5 ml-1 px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm shadow-blue-600/20 transition"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
          </svg>
          Login
        </button>
      `;
    }
    if (mobileArea) {
      mobileArea.innerHTML = `
        <button
          type="button"
          onclick="openAuthModal('login')"
          class="sm:hidden mt-2 w-full px-4 py-2.5 rounded-xl bg-blue-600 text-white font-semibold text-center"
        >
          Login / Register
        </button>
      `;
    }
  }
}

async function logoutCustomer() {
  try {
    await API.post('/api/auth/logout');
  } catch {
    // Ignore errors
  }
  state.user = null;
  Cart.isLoggedIn = false;
  Cart.items = [];
  Cart.appliedCoupon = null;
  Cart.serverDiscountAmount = 0;
  localStorage.removeItem(COUPON_STORAGE_KEY);
  Cart.render();
  renderAuthControls();
  showToast('Logged out successfully.', 'info');
}

/* ---------- Render Product Categories ---------- */
function renderCategories() {
  const grid = document.getElementById('categories-grid');
  if (!grid) return;

  grid.innerHTML = state.categories
    .map((cat) => {
      const slug = cat.slug || cat.id;
      const count = cat.productCount ?? state.allProducts.filter((p) => p.categorySlug === slug).length;
      const accent = cat.accent || 'from-blue-500/10 to-sky-500/5';
      return `
        <button
          type="button"
          onclick="selectCategory('${escapeHtml(slug)}', true)"
          class="product-card group text-left rounded-2xl p-4 sm:p-5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-500 shadow-sm hover:shadow-md hover:shadow-blue-500/10 flex flex-col items-center sm:items-start"
        >
          <div class="w-full aspect-square rounded-xl bg-gradient-to-br ${accent} dark:from-slate-800 dark:to-slate-800/70 p-3 flex items-center justify-center overflow-hidden mb-4">
            <img
              src="${escapeHtml(cat.image || 'images/cover-magsafe.svg')}"
              alt="${escapeHtml(cat.name)}"
              loading="lazy"
              class="product-img w-full h-full object-contain rounded-lg"
            />
          </div>
          <h3 class="text-sm sm:text-base font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition">
            ${escapeHtml(cat.name)}
          </h3>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-1 text-center sm:text-left line-clamp-2">
            ${escapeHtml(cat.tagline || 'Explore accessories')}
          </p>
          <span class="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400">
            ${count} product${count === 1 ? '' : 's'}
            <svg class="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3"/>
            </svg>
          </span>
        </button>
      `;
    })
    .join('');
}

/* ---------- Render Filter Pills ---------- */
function renderFilterPills() {
  const container = document.getElementById('category-filters');
  if (!container) return;

  const pills = [
    { slug: 'all', name: 'All Products' },
    ...state.categories.map((c) => ({ slug: c.slug || c.id, name: c.name })),
  ];

  container.innerHTML = pills
    .map((pill) => {
      const isActive = state.activeCategory === pill.slug;
      return `
        <button
          type="button"
          onclick="selectCategory('${escapeHtml(pill.slug)}', false)"
          class="px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition border ${
            isActive
              ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-600/25'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400'
          }"
        >
          ${escapeHtml(pill.name)}
        </button>
      `;
    })
    .join('');
}

/* ---------- Render Product Cards ---------- */
function renderProducts() {
  const grid = document.getElementById('products-grid');
  const countLabel = document.getElementById('products-count');
  if (!grid) return;

  const list = state.products;

  if (countLabel) {
    const searchNote = state.searchQuery.trim()
      ? ` for "${state.searchQuery.trim()}"`
      : '';
    countLabel.textContent = `Showing ${list.length} of ${state.allProducts.length} accessories${searchNote}`;
  }

  if (list.length === 0) {
    grid.innerHTML = `
      <div class="col-span-full rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 py-14 px-6 text-center">
        <div class="w-12 h-12 rounded-xl bg-blue-100 dark:bg-slate-800 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto mb-3">
          <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z"/>
          </svg>
        </div>
        <h3 class="font-semibold text-slate-900 dark:text-white">No matching accessories found</h3>
        <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Try a different keyword or reset your category filter.</p>
        <button onclick="resetFilters()" class="mt-4 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition">
          Clear Filters
        </button>
      </div>
    `;
    return;
  }

  grid.innerHTML = list
    .map((p) => {
      const off = getDiscountPercent(p.price, p.originalPrice);
      const outOfStock = p.stock <= 0;
      return `
        <article class="product-card group flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-blue-400/80 dark:hover:border-blue-500/80 shadow-sm hover:shadow-xl hover:shadow-blue-500/10 overflow-hidden">
          <div class="relative aspect-square bg-slate-50 dark:bg-slate-800/80 p-5 flex items-center justify-center overflow-hidden">
            ${
              off > 0
                ? `<span class="absolute top-3 left-3 z-10 px-2.5 py-1 rounded-full bg-blue-600 text-white text-[11px] font-bold tracking-wide shadow-sm">-${off}%</span>`
                : ''
            }
            ${
              p.badge
                ? `<span class="absolute top-3 right-3 z-10 px-2.5 py-1 rounded-full bg-white/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold">${escapeHtml(p.badge)}</span>`
                : ''
            }
            <img
              src="${escapeHtml(p.image || 'images/cover-magsafe.svg')}"
              alt="${escapeHtml(p.name)}"
              loading="lazy"
              class="product-img w-full h-full object-contain rounded-xl cursor-pointer"
              onclick="openQuickView(${p.id})"
            />
            <button
              type="button"
              onclick="openQuickView(${p.id})"
              class="absolute bottom-3 left-1/2 -translate-x-1/2 translate-y-2 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 focus:opacity-100 focus:translate-y-0 px-3.5 py-1.5 rounded-full bg-white/95 dark:bg-slate-900/95 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-md text-xs font-semibold transition-all whitespace-nowrap hover:text-blue-600 dark:hover:text-blue-400"
            >
              Quick View
            </button>
          </div>

          <div class="p-4 sm:p-5 flex-1 flex flex-col">
            <div class="flex items-center justify-between gap-2 text-xs mb-1.5">
              <span class="font-semibold text-blue-600 dark:text-blue-400">${escapeHtml(p.categoryName)}</span>
              <span class="${outOfStock ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'} font-medium">
                ${outOfStock ? 'Out of Stock' : p.stock > 10 ? 'In Stock' : `Only ${p.stock} left`}
              </span>
            </div>

            <h3
              onclick="openQuickView(${p.id})"
              class="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug line-clamp-2 cursor-pointer hover:text-blue-600 dark:hover:text-blue-400 transition"
            >
              ${escapeHtml(p.name)}
            </h3>

            <div class="mt-2 flex items-center gap-1.5">
              <div class="flex items-center">${renderStars(p.rating)}</div>
              <span class="text-xs font-semibold text-slate-700 dark:text-slate-300">${p.rating}</span>
              <span class="text-xs text-slate-400">(${p.reviews})</span>
            </div>

            <div class="mt-auto pt-4 flex items-end justify-between gap-3">
              <div>
                <div class="text-lg font-extrabold text-slate-900 dark:text-white leading-none">
                  ${formatMoney(p.price)}
                </div>
                ${
                  p.originalPrice > p.price
                    ? `<div class="text-xs text-slate-400 line-through mt-1">${formatMoney(p.originalPrice)}</div>`
                    : ''
                }
              </div>

              <button
                type="button"
                ${outOfStock ? 'disabled' : ''}
                onclick="Cart.add(${p.id})"
                class="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 text-white text-xs sm:text-sm font-semibold shadow-sm shadow-blue-600/20 transition"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15"/>
                </svg>
                ${outOfStock ? 'Sold Out' : 'Add'}
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

function selectCategory(categorySlug, shouldScroll) {
  state.activeCategory = categorySlug;
  renderFilterPills();
  fetchFilteredProducts();
  if (shouldScroll) {
    const section = document.getElementById('products');
    if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function resetFilters() {
  state.activeCategory = 'all';
  state.searchQuery = '';
  state.sortBy = 'featured';
  document.querySelectorAll('[data-search-input]').forEach((el) => (el.value = ''));
  const sortEl = document.getElementById('sort-select');
  if (sortEl) sortEl.value = 'featured';
  renderFilterPills();
  fetchFilteredProducts();
}

/* ---------- Technical Blog Previews (Links to SEO Pages) ---------- */
function renderBlogs() {
  const grid = document.getElementById('blogs-grid');
  if (!grid || typeof BLOG_POSTS === 'undefined') return;

  grid.innerHTML = BLOG_POSTS.map(
    (post) => `
      <article class="product-card group flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-500 shadow-sm hover:shadow-lg overflow-hidden">
        <a href="${escapeHtml(post.url)}" class="block aspect-[1200/630] bg-slate-50 dark:bg-slate-800 overflow-hidden">
          <img
            src="${escapeHtml(post.image)}"
            alt="${escapeHtml(post.alt || post.title)}"
            width="1200"
            height="630"
            loading="lazy"
            class="product-img h-full w-full object-cover"
          />
        </a>
        <div class="p-5 flex-1 flex flex-col">
          <div class="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-2.5">
            <span class="px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 font-semibold">${escapeHtml(post.category)}</span>
            <span>${escapeHtml(post.readTime)}</span>
          </div>
          <h3 class="text-base font-bold text-slate-900 dark:text-white leading-snug group-hover:text-blue-600 dark:group-hover:text-blue-400 transition">
            <a href="${escapeHtml(post.url)}">${escapeHtml(post.title)}</a>
          </h3>
          <p class="text-sm text-slate-600 dark:text-slate-400 mt-2 line-clamp-3">
            ${escapeHtml(post.summary)}
          </p>
          <a
            href="${escapeHtml(post.url)}"
            class="mt-auto pt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 dark:text-blue-400 hover:underline self-start"
          >
            Read Full Article
            <svg class="w-4 h-4 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3"/>
            </svg>
          </a>
        </div>
      </article>
    `
  ).join('');
}

/* ---------- Quick View Modal ---------- */
async function openQuickView(productId) {
  let p = state.allProducts.find((item) => item.id === productId);
  if (!state.usingOfflineFallback) {
    try {
      const res = await API.get(`/api/products/${productId}`);
      if (res.product) p = res.product;
    } catch {
      // Fall back to cached item
    }
  }
  if (!p) return;

  const off = getDiscountPercent(p.price, p.originalPrice);
  const body = document.getElementById('app-modal-body');
  if (!body) return;

  body.innerHTML = `
    <div class="grid md:grid-cols-2 gap-6 items-start">
      <div class="rounded-2xl bg-slate-50 dark:bg-slate-800 p-6 flex items-center justify-center relative aspect-square">
        ${off > 0 ? `<span class="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-blue-600 text-white text-xs font-bold">-${off}% OFF</span>` : ''}
        <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" class="w-full h-full object-contain rounded-xl" />
      </div>
      <div class="flex flex-col">
        <span class="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">${escapeHtml(p.categoryName)}</span>
        <h3 class="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-1.5 leading-tight">${escapeHtml(p.name)}</h3>
        <div class="mt-2.5 flex items-center gap-2">
          <div class="flex">${renderStars(p.rating)}</div>
          <span class="text-sm font-semibold text-slate-700 dark:text-slate-300">${p.rating}</span>
          <span class="text-xs text-slate-500 dark:text-slate-400">(${p.reviews} reviews)</span>
        </div>
        <div class="mt-4 flex items-baseline gap-2.5">
          <span class="text-2xl font-extrabold text-slate-900 dark:text-white">${formatMoney(p.price)}</span>
          ${p.originalPrice > p.price ? `<span class="text-sm text-slate-400 line-through">${formatMoney(p.originalPrice)}</span>` : ''}
          <span class="ml-auto text-xs font-semibold ${p.stock > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}">${p.stock > 0 ? `${p.stock} in stock` : 'Out of stock'}</span>
        </div>
        <p class="mt-3.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">${escapeHtml(p.description)}</p>
        <ul class="mt-4 space-y-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
          ${(p.specs || []).map((s) => `<li class="flex items-start gap-2"><span class="text-blue-600 dark:text-blue-400 mt-0.5">•</span><span>${escapeHtml(s)}</span></li>`).join('')}
        </ul>
        <div class="mt-6 flex gap-3">
          <button
            type="button"
            ${p.stock <= 0 ? 'disabled' : ''}
            onclick="Cart.add(${p.id}); closeModal();"
            class="flex-1 px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold shadow-sm shadow-blue-600/25 transition"
          >
            ${p.stock > 0 ? `Add to Cart — ${formatMoney(p.price)}` : 'Out of Stock'}
          </button>
          <button type="button" onclick="closeModal()" class="px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium transition">
            Close
          </button>
        </div>
      </div>
    </div>
  `;

  showModal();
}

/* ---------- Customer Login & Register Modal ---------- */
function openAuthModal(mode = 'login', note = '') {
  const body = document.getElementById('app-modal-body');
  if (!body) return;

  const isLogin = mode === 'login';
  body.innerHTML = `
    <div class="max-w-md mx-auto">
      <div class="text-center mb-6">
        <div class="w-11 h-11 rounded-2xl bg-blue-600 text-white font-extrabold flex items-center justify-center mx-auto mb-3 shadow-md shadow-blue-600/25">AV</div>
        <h3 class="text-2xl font-extrabold text-slate-900 dark:text-white">${isLogin ? 'Welcome Back' : 'Create Account'}</h3>
        <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">${escapeHtml(note || (isLogin ? 'Sign in to access your saved cart and order history.' : 'Register in seconds for Cash on Delivery checkout.'))}</p>
      </div>

      <div class="grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 mb-5">
        <button type="button" onclick="openAuthModal('login')" class="py-2 rounded-lg text-sm font-semibold transition ${isLogin ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-sm' : 'text-slate-500'}">Login</button>
        <button type="button" onclick="openAuthModal('register')" class="py-2 rounded-lg text-sm font-semibold transition ${!isLogin ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-sm' : 'text-slate-500'}">Register</button>
      </div>

      <div id="auth-modal-error" class="hidden mb-4 px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-sm text-rose-600 dark:text-rose-400"></div>

      <form id="auth-modal-form" class="space-y-4">
        ${
          !isLogin
            ? `<div>
                <label for="auth-name" class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Full Name</label>
                <input id="auth-name" type="text" required minlength="2" placeholder="Your full name" class="w-full px-4 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:border-blue-500 focus:outline-none" />
              </div>`
            : ''
        }
        <div>
          <label for="auth-email" class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Email Address</label>
          <input id="auth-email" type="email" required placeholder="you@example.com" class="w-full px-4 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:border-blue-500 focus:outline-none" />
        </div>
        <div>
          <label for="auth-password" class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Password</label>
          <input id="auth-password" type="password" required minlength="6" placeholder="${isLogin ? 'Enter your password' : 'At least 6 characters'}" class="w-full px-4 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:border-blue-500 focus:outline-none" />
        </div>
        <button id="auth-submit-btn" type="submit" class="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-lg shadow-blue-600/20 transition disabled:opacity-60">
          ${isLogin ? 'Sign In' : 'Create Account'}
        </button>
      </form>
    </div>
  `;

  document.getElementById('auth-modal-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('auth-modal-error');
    const btn = document.getElementById('auth-submit-btn');
    errBox.classList.add('hidden');
    btn.disabled = true;

    const payload = {
      email: document.getElementById('auth-email').value.trim(),
      password: document.getElementById('auth-password').value,
    };
    if (!isLogin) {
      payload.name = document.getElementById('auth-name').value.trim();
    }

    try {
      const endpoint = isLogin ? '/api/auth/login' : '/api/auth/register';
      const res = await API.post(endpoint, payload);
      state.user = res.user;
      await Cart.syncGuestCartToServer();
      renderAuthControls();
      closeModal();
      showToast(isLogin ? `Welcome back, ${res.user.name}!` : `Account created! Welcome, ${res.user.name}.`);

      if (state.pendingCheckoutAfterAuth) {
        state.pendingCheckoutAfterAuth = false;
        if (Cart.items.length > 0) openCheckoutModal();
      }
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    } finally {
      btn.disabled = false;
    }
  });

  showModal();
}

/* ---------- Cash on Delivery (COD) Checkout Modal ---------- */
function startCheckoutFlow() {
  if (!state.user) {
    state.pendingCheckoutAfterAuth = true;
    openAuthModal('login', 'Sign in or create a free account to place your Cash on Delivery order.');
    return;
  }
  openCheckoutModal();
}

function openCheckoutModal() {
  const body = document.getElementById('app-modal-body');
  if (!body) return;

  const { subtotal, discount, shipping, total } = Cart.getTotals();

  body.innerHTML = `
    <div>
      <div class="mb-5">
        <span class="inline-block px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold mb-2">Cash on Delivery</span>
        <h3 class="text-2xl font-extrabold text-slate-900 dark:text-white">Complete Your Order</h3>
        <p class="text-sm text-slate-500 dark:text-slate-400">Pay comfortably with cash or UPI when your parcel arrives.</p>
      </div>

      <div id="checkout-error" class="hidden mb-4 px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-sm text-rose-600 dark:text-rose-400"></div>

      <form id="checkout-form" class="grid md:grid-cols-5 gap-6">
        <div class="md:col-span-3 space-y-3.5">
          <div>
            <label for="co-name" class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Full Name *</label>
            <input id="co-name" type="text" required value="${escapeHtml(state.user?.name || '')}" class="w-full px-3.5 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:border-blue-500 focus:outline-none" />
          </div>
          <div>
            <label for="co-phone" class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Phone Number *</label>
            <input id="co-phone" type="tel" required placeholder="10-digit mobile number" class="w-full px-3.5 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:border-blue-500 focus:outline-none" />
          </div>
          <div>
            <label for="co-address" class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Delivery Address *</label>
            <textarea id="co-address" rows="2" required placeholder="House / Flat, Street, Landmark" class="w-full px-3.5 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:border-blue-500 focus:outline-none"></textarea>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label for="co-city" class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">City *</label>
              <input id="co-city" type="text" required placeholder="e.g. Mumbai" class="w-full px-3.5 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:border-blue-500 focus:outline-none" />
            </div>
            <div>
              <label for="co-pincode" class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Pincode *</label>
              <input id="co-pincode" type="text" required pattern="[0-9]{6}" maxlength="6" placeholder="6 digits" class="w-full px-3.5 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus:border-blue-500 focus:outline-none" />
            </div>
          </div>
        </div>

        <div class="md:col-span-2 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 p-4 flex flex-col">
          <h4 class="font-bold text-sm text-slate-900 dark:text-white mb-3">Order Summary (${Cart.getCount()} items)</h4>
          <div class="space-y-2 max-h-40 overflow-y-auto thin-scroll pr-1 mb-3">
            ${Cart.items
              .map(
                (i) => `
              <div class="flex justify-between gap-2 text-xs">
                <span class="text-slate-600 dark:text-slate-300 truncate">${escapeHtml(i.name)} × ${i.quantity}</span>
                <span class="font-semibold shrink-0">${formatMoney(i.price * i.quantity)}</span>
              </div>
            `
              )
              .join('')}
          </div>

          <div class="border-t border-slate-200 dark:border-slate-700 pt-3 space-y-1.5 text-sm">
            <div class="flex justify-between text-slate-600 dark:text-slate-400"><span>Subtotal</span><span>${formatMoney(subtotal)}</span></div>
            ${discount > 0 ? `<div class="flex justify-between text-emerald-600 dark:text-emerald-400"><span>Discount (${escapeHtml(Cart.appliedCoupon)})</span><span>−${formatMoney(discount)}</span></div>` : ''}
            <div class="flex justify-between text-slate-600 dark:text-slate-400"><span>Shipping</span><span>${shipping === 0 ? 'FREE' : formatMoney(shipping)}</span></div>
            <div class="flex justify-between font-extrabold text-base text-slate-900 dark:text-white pt-1.5 border-t border-slate-200 dark:border-slate-700"><span>Total (COD)</span><span>${formatMoney(total)}</span></div>
          </div>

          <button id="place-order-btn" type="submit" class="mt-4 w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-md shadow-blue-600/20 transition disabled:opacity-60">
            Place COD Order
          </button>
          <p class="mt-2 text-[11px] text-center text-slate-500">Server verifies all prices &amp; stock.</p>
        </div>
      </form>
    </div>
  `;

  document.getElementById('checkout-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('checkout-error');
    const btn = document.getElementById('place-order-btn');
    errBox.classList.add('hidden');
    btn.disabled = true;
    btn.textContent = 'Placing Order...';

    const payload = {
      shippingName: document.getElementById('co-name').value.trim(),
      shippingPhone: document.getElementById('co-phone').value.trim(),
      shippingAddress: document.getElementById('co-address').value.trim(),
      city: document.getElementById('co-city').value.trim(),
      pincode: document.getElementById('co-pincode').value.trim(),
      couponCode: Cart.appliedCoupon || '',
    };

    try {
      const res = await API.post('/api/orders', payload);
      Cart.items = [];
      Cart.appliedCoupon = null;
      Cart.serverDiscountAmount = 0;
      Cart.saveCouponPref();
      Cart.render();

      // Reload catalog so updated stock counts appear immediately
      await loadInitialCatalog();
      openOrderConfirmation(res.order);
      showToast(`Order ${res.order.orderNumber} placed!`, 'success');
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Place COD Order';
    }
  });

  showModal();
}

function openOrderConfirmation(order) {
  const body = document.getElementById('app-modal-body');
  if (!body) return;

  body.innerHTML = `
    <div class="max-w-md mx-auto text-center py-4">
      <div class="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-4 text-3xl font-bold">✓</div>
      <h3 class="text-2xl font-extrabold text-slate-900 dark:text-white">Order Confirmed!</h3>
      <p class="mt-2 text-sm text-slate-600 dark:text-slate-300">
        Your Cash on Delivery order <strong class="text-blue-600 dark:text-blue-400">${escapeHtml(order.orderNumber)}</strong> has been saved.
      </p>
      <div class="mt-5 rounded-2xl bg-slate-50 dark:bg-slate-800 p-4 text-sm text-left space-y-1.5">
        <div class="flex justify-between"><span class="text-slate-500">Payment Method</span><span class="font-semibold">Cash on Delivery</span></div>
        <div class="flex justify-between"><span class="text-slate-500">Total Payable</span><span class="font-extrabold">${formatMoney(order.total)}</span></div>
        <div class="flex justify-between"><span class="text-slate-500">Status</span><span class="font-semibold text-amber-600 dark:text-amber-400">${escapeHtml(order.status)}</span></div>
        <p class="pt-2 border-t border-slate-200 dark:border-slate-700 text-xs text-slate-500">
          Delivering to: ${escapeHtml(order.shipping.address)}, ${escapeHtml(order.shipping.city)} — ${escapeHtml(order.shipping.pincode)}
        </p>
      </div>
      <div class="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
        <a href="orders.html" class="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition">
          View My Orders
        </a>
        <button type="button" onclick="closeModal()" class="px-6 py-3 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition">
          Continue Shopping
        </button>
      </div>
    </div>
  `;

  showModal();
}

/* ---------- Blog Preview Modal ---------- */
function openBlogModal(postId) {
  const post = BLOG_POSTS.find((b) => b.id === postId);
  if (!post) return;
  const body = document.getElementById('app-modal-body');
  if (!body) return;

  body.innerHTML = `
    <article class="max-w-2xl mx-auto">
      <div class="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-3">
        <span class="px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 font-semibold">${escapeHtml(post.category)}</span>
        <span>${escapeHtml(post.date)}</span>
        <span>•</span>
        <span>${escapeHtml(post.readTime)}</span>
      </div>
      <h3 class="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white leading-snug">${escapeHtml(post.title)}</h3>
      <div class="my-5 rounded-2xl bg-slate-50 dark:bg-slate-800 p-6 flex items-center justify-center h-52">
        <img src="${post.image}" alt="${escapeHtml(post.title)}" class="h-full object-contain" />
      </div>
      <div class="space-y-3.5 text-sm sm:text-[15px] text-slate-600 dark:text-slate-300 leading-relaxed">
        ${post.content.map((para) => `<p>${escapeHtml(para)}</p>`).join('')}
      </div>
      <div class="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <span class="text-xs text-slate-500 dark:text-slate-400">AV Mobile Accessories • Tech Guides</span>
        <button onclick="closeModal()" class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition">
          Done Reading
        </button>
      </div>
    </article>
  `;

  showModal();
}

function showModal() {
  const modal = document.getElementById('app-modal');
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  document.body.classList.add('overflow-hidden');
}

function closeModal() {
  const modal = document.getElementById('app-modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  document.body.classList.remove('overflow-hidden');
}

function copyCouponCode(code) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(code).catch(() => {});
  }
  showToast(`Coupon code "${code}" copied!`, 'success');
}

/* ---------- Scroll Reveal Animations ---------- */
function initScrollReveal() {
  const els = document.querySelectorAll('.reveal');
  if (!('IntersectionObserver' in window)) {
    els.forEach((el) => el.classList.add('is-visible'));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.1 }
  );

  els.forEach((el) => observer.observe(el));
}

/* ---------- Boot Storefront ---------- */
document.addEventListener('DOMContentLoaded', async () => {
  Cart.init();
  renderBlogs();
  initScrollReveal();
  await loadInitialCatalog();
  await refreshUserSession();

  // Search inputs (synced desktop + mobile, debounced API request)
  const searchInputs = document.querySelectorAll('[data-search-input]');
  searchInputs.forEach((input) => {
    input.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      searchInputs.forEach((other) => {
        if (other !== input) other.value = state.searchQuery;
      });
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(() => fetchFilteredProducts(), 240);
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        clearTimeout(searchDebounceTimer);
        fetchFilteredProducts();
        const section = document.getElementById('products');
        if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  // Sort dropdown
  const sortSelect = document.getElementById('sort-select');
  if (sortSelect) {
    sortSelect.addEventListener('change', (e) => {
      state.sortBy = e.target.value;
      fetchFilteredProducts();
    });
  }

  // Mobile menu toggle
  const menuBtn = document.getElementById('mobile-menu-btn');
  const mobileMenu = document.getElementById('mobile-menu');
  const iconOpen = document.getElementById('menu-icon-open');
  const iconClose = document.getElementById('menu-icon-close');

  if (menuBtn && mobileMenu) {
    menuBtn.addEventListener('click', () => {
      const isHidden = mobileMenu.classList.toggle('hidden');
      menuBtn.setAttribute('aria-expanded', String(!isHidden));
      if (iconOpen && iconClose) {
        iconOpen.classList.toggle('hidden', !isHidden);
        iconClose.classList.toggle('hidden', isHidden);
      }
    });

    mobileMenu.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        mobileMenu.classList.add('hidden');
        menuBtn.setAttribute('aria-expanded', 'false');
        if (iconOpen && iconClose) {
          iconOpen.classList.remove('hidden');
          iconClose.classList.add('hidden');
        }
      });
    });
  }

  // Close modal on backdrop click or Escape
  const modal = document.getElementById('app-modal');
  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal();
      Cart.closeDrawer();
    }
  });

  // Newsletter form
  const newsletterForm = document.getElementById('newsletter-form');
  if (newsletterForm) {
    newsletterForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('newsletter-email');
      if (input && input.value.trim()) {
        showToast('Thanks for subscribing to AV deals!', 'success');
        input.value = '';
      }
    });
  }

  // Login buttons (footer, etc.)
  document.querySelectorAll('[data-login-preview]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      openAuthModal('login');
    });
  });

  // Back to top button
  const backToTop = document.getElementById('back-to-top');
  if (backToTop) {
    window.addEventListener('scroll', () => {
      const show = window.scrollY > 420;
      backToTop.classList.toggle('opacity-0', !show);
      backToTop.classList.toggle('pointer-events-none', !show);
      backToTop.classList.toggle('translate-y-3', !show);
    });
    backToTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  const yearEl = document.getElementById('current-year');
  if (yearEl) yearEl.textContent = new Date().getFullYear();
});
