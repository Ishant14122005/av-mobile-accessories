/* =====================================================================
   AV Mobile Accessories — Admin Dashboard Frontend Logic
   Connects securely to /api/auth and /api/admin using HTTP-only cookies.
   ===================================================================== */

const adminState = {
  user: null,
  activeTab: 'overview',
  orderStatusFilter: 'All',
  products: [],
  categories: [],
  discounts: [],
  orders: [],
};

const ORDER_STATUSES = ['Pending', 'Confirmed', 'Shipped', 'Delivered', 'Cancelled'];

const STATUS_BADGE_CLASS = {
  Pending: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  Confirmed: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  Shipped: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
  Delivered: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  Cancelled: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
};

function formatINR(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN')}`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const isErr = type === 'error';
  const toast = document.createElement('div');
  toast.className = `toast-enter pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-xl bg-white dark:bg-slate-800 border shadow-lg text-sm font-medium ${
    isErr
      ? 'border-rose-300 dark:border-rose-500/50 text-rose-700 dark:text-rose-300'
      : 'border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100'
  }`;
  toast.innerHTML = `<span class="w-5 h-5 rounded-full flex items-center justify-center text-xs shrink-0 ${
    isErr
      ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400'
      : 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
  }">${isErr ? '!' : '✓'}</span><span>${escapeHtml(message)}</span>`;

  container.appendChild(toast);
  setTimeout(() => {
    toast.style.transition = 'opacity 0.25s ease';
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 260);
  }, 2800);
}

/**
 * Helper for API calls with JSON + credentials (cookies).
 */
async function apiFetch(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }

  if (!response.ok) {
    const err = new Error(data.message || `Request failed (${response.status})`);
    err.status = response.status;
    throw err;
  }
  return data;
}

/* ---------- View Switching (Auth vs Dashboard) ---------- */
function showView(viewName) {
  ['auth-loading', 'login-view', 'forbidden-view', 'dashboard-view'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('hidden', id !== viewName);
  });
}

function switchTab(tabName) {
  adminState.activeTab = tabName;
  document.querySelectorAll('.admin-tab').forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('border-blue-600', active);
    btn.classList.toggle('text-blue-600', active);
    btn.classList.toggle('dark:text-blue-400', active);
    btn.classList.toggle('border-transparent', !active);
    btn.classList.toggle('text-slate-500', !active);
    btn.classList.toggle('dark:text-slate-400', !active);
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('hidden', panel.id !== `tab-${tabName}`);
  });
}

/* ---------- Authentication Flow ---------- */
async function checkSession() {
  try {
    const { user } = await apiFetch('/api/auth/me');
    if (user.role !== 'admin') {
      document.getElementById('forbidden-email').textContent = user.email;
      showView('forbidden-view');
      return;
    }
    adminState.user = user;
    document.getElementById('admin-email-badge').textContent = user.email;
    showView('dashboard-view');
    switchTab('overview');
    await loadAllDashboardData();
  } catch {
    showView('login-view');
  }
}

async function handleLogin(e) {
  e.preventDefault();
  const errorBox = document.getElementById('login-error');
  const submitBtn = document.getElementById('login-submit-btn');
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;

  errorBox.classList.add('hidden');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Signing in...';

  try {
    const { user } = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    document.getElementById('login-password').value = '';

    if (user.role !== 'admin') {
      document.getElementById('forbidden-email').textContent = user.email;
      showView('forbidden-view');
      return;
    }

    adminState.user = user;
    document.getElementById('admin-email-badge').textContent = user.email;
    showView('dashboard-view');
    switchTab('overview');
    await loadAllDashboardData();
    showToast(`Welcome back, ${user.name}!`);
  } catch (err) {
    errorBox.textContent = err.message;
    errorBox.classList.remove('hidden');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Sign In to Dashboard';
  }
}

async function handleLogout() {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  } catch {
    // Ignore errors and clear local UI anyway
  }
  adminState.user = null;
  showView('login-view');
  showToast('Logged out successfully.');
}

/* ---------- Load All Data From Protected Admin APIs ---------- */
async function loadAllDashboardData() {
  try {
    const [statsRes, productsRes, categoriesRes, discountsRes, ordersRes] = await Promise.all([
      apiFetch('/api/admin/stats'),
      apiFetch('/api/admin/products'),
      apiFetch('/api/admin/categories'),
      apiFetch('/api/admin/discounts'),
      apiFetch('/api/admin/orders'),
    ]);

    adminState.products = productsRes.products;
    adminState.categories = categoriesRes.categories;
    adminState.discounts = discountsRes.discounts;
    adminState.orders = ordersRes.orders;

    renderStats(statsRes.stats, statsRes.recentOrders);
    renderProductsTable();
    renderCategoryOptions();
    renderCategoriesList();
    renderDiscountsTable();
    renderOrderFilters();
    renderOrdersTable();
  } catch (err) {
    if (err.status === 401) {
      showView('login-view');
      return;
    }
    showToast(err.message, 'error');
  }
}

async function refreshStats() {
  const statsRes = await apiFetch('/api/admin/stats');
  renderStats(statsRes.stats, statsRes.recentOrders);
}

/* ---------- Render Tab 1: Overview ---------- */
function renderStats(stats, recentOrders) {
  const cards = [
    { label: 'Total Revenue', value: formatINR(stats.totalRevenue), sub: 'Excl. cancelled', accent: 'text-blue-600 dark:text-blue-400' },
    { label: 'Total Orders', value: stats.totalOrders, sub: `${stats.pendingOrders} pending`, accent: 'text-amber-600 dark:text-amber-400' },
    { label: 'Products Live', value: stats.totalProducts, sub: `${stats.totalCategories} categories`, accent: 'text-emerald-600 dark:text-emerald-400' },
    { label: 'Low Stock', value: stats.lowStockCount, sub: `${stats.activeDiscounts} active coupons`, accent: stats.lowStockCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-600 dark:text-slate-400' },
  ];

  document.getElementById('stats-cards').innerHTML = cards
    .map(
      (c) => `
      <div class="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
        <p class="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">${escapeHtml(c.label)}</p>
        <p class="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mt-2">${escapeHtml(c.value)}</p>
        <p class="text-xs font-medium mt-1 ${c.accent}">${escapeHtml(c.sub)}</p>
      </div>
    `
    )
    .join('');

  const recentWrap = document.getElementById('recent-orders-wrap');
  if (!recentOrders.length) {
    recentWrap.innerHTML = `<p class="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">No customer orders yet.</p>`;
    return;
  }

  recentWrap.innerHTML = `
    <table class="w-full text-sm text-left">
      <thead class="text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
        <tr>
          <th class="pb-2.5 pr-3">Order</th>
          <th class="pb-2.5 pr-3">Customer</th>
          <th class="pb-2.5 pr-3">Total</th>
          <th class="pb-2.5">Status</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
        ${recentOrders
          .map(
            (o) => `
          <tr>
            <td class="py-3 pr-3 font-semibold text-slate-900 dark:text-white">${escapeHtml(o.orderNumber)}</td>
            <td class="py-3 pr-3 text-slate-600 dark:text-slate-300">${escapeHtml(o.customerName)}</td>
            <td class="py-3 pr-3 font-bold">${formatINR(o.total)}</td>
            <td class="py-3"><span class="px-2.5 py-1 rounded-full text-xs font-semibold ${STATUS_BADGE_CLASS[o.status] || ''}">${escapeHtml(o.status)}</span></td>
          </tr>
        `
          )
          .join('')}
      </tbody>
    </table>
  `;
}

/* ---------- Render Tab 2: Products ---------- */
function renderProductsTable() {
  const tbody = document.getElementById('admin-products-tbody');
  const query = (document.getElementById('admin-product-search')?.value || '').trim().toLowerCase();

  const filtered = adminState.products.filter(
    (p) =>
      !query ||
      p.name.toLowerCase().includes(query) ||
      p.categoryName.toLowerCase().includes(query)
  );

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="px-4 py-10 text-center text-slate-500 dark:text-slate-400">No products found.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map(
      (p) => `
      <tr class="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition">
        <td class="px-4 py-3">
          <div class="flex items-center gap-3 min-w-[200px]">
            <img src="${escapeHtml(p.image)}" alt="" class="w-11 h-11 rounded-lg object-contain bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-1 shrink-0" />
            <div>
              <p class="font-semibold text-slate-900 dark:text-white leading-snug">${escapeHtml(p.name)}</p>
              ${p.badge ? `<span class="text-[10px] font-bold text-blue-600 dark:text-blue-400">${escapeHtml(p.badge)}</span>` : ''}
            </div>
          </div>
        </td>
        <td class="px-4 py-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">${escapeHtml(p.categoryName)}</td>
        <td class="px-4 py-3 whitespace-nowrap">
          <span class="font-bold text-slate-900 dark:text-white">${formatINR(p.price)}</span>
          ${p.originalPrice ? `<span class="block text-xs text-slate-400 line-through">${formatINR(p.originalPrice)}</span>` : ''}
        </td>
        <td class="px-4 py-3 whitespace-nowrap">
          <span class="px-2.5 py-1 rounded-full text-xs font-semibold ${
            p.stock <= 10
              ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
              : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
          }">${p.stock} left</span>
        </td>
        <td class="px-4 py-3 whitespace-nowrap">
          <span class="text-xs font-semibold ${p.featured ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}">${p.featured ? 'Yes' : 'No'}</span>
        </td>
        <td class="px-4 py-3 text-right whitespace-nowrap">
          <button type="button" onclick="openProductModal(${p.id})" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 hover:bg-blue-100 transition mr-1.5">
            Edit / Price
          </button>
          <button type="button" onclick="deleteProduct(${p.id})" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-100 transition">
            Delete
          </button>
        </td>
      </tr>
    `
    )
    .join('');
}

function renderCategoryOptions() {
  const select = document.getElementById('prod-category');
  if (!select) return;
  select.innerHTML = adminState.categories
    .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
    .join('');
}

function openProductModal(productId = null) {
  const modal = document.getElementById('product-modal');
  const title = document.getElementById('product-modal-title');
  const form = document.getElementById('product-form');
  form.reset();
  renderCategoryOptions();

  if (productId) {
    const p = adminState.products.find((item) => item.id === productId);
    if (!p) return;
    title.textContent = 'Edit Product & Price';
    document.getElementById('prod-id').value = p.id;
    document.getElementById('prod-name').value = p.name;
    document.getElementById('prod-category').value = p.categoryId;
    document.getElementById('prod-badge').value = p.badge || '';
    document.getElementById('prod-price').value = p.price;
    document.getElementById('prod-original-price').value = p.originalPrice ?? '';
    document.getElementById('prod-stock').value = p.stock;
    document.getElementById('prod-image').value = p.image || '';
    document.getElementById('prod-desc').value = p.description || '';
    document.getElementById('prod-specs').value = Array.isArray(p.specs) ? p.specs.join('\n') : '';
    document.getElementById('prod-featured').checked = Boolean(p.featured);
  } else {
    title.textContent = 'Add New Product';
    document.getElementById('prod-id').value = '';
    document.getElementById('prod-stock').value = 20;
    document.getElementById('prod-image').value = 'images/charger-65w.svg';
  }

  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function closeProductModal() {
  const modal = document.getElementById('product-modal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

async function handleSaveProduct(e) {
  e.preventDefault();
  const id = document.getElementById('prod-id').value;
  const saveBtn = document.getElementById('prod-save-btn');
  saveBtn.disabled = true;

  const payload = {
    name: document.getElementById('prod-name').value.trim(),
    categoryId: Number(document.getElementById('prod-category').value),
    badge: document.getElementById('prod-badge').value.trim(),
    price: Number(document.getElementById('prod-price').value),
    originalPrice: document.getElementById('prod-original-price').value.trim() || null,
    stock: Number(document.getElementById('prod-stock').value),
    imageUrl: document.getElementById('prod-image').value.trim(),
    description: document.getElementById('prod-desc').value.trim(),
    specs: document.getElementById('prod-specs').value,
    featured: document.getElementById('prod-featured').checked,
  };

  try {
    const res = id
      ? await apiFetch(`/api/admin/products/${id}`, { method: 'PUT', body: JSON.stringify(payload) })
      : await apiFetch('/api/admin/products', { method: 'POST', body: JSON.stringify(payload) });

    closeProductModal();
    const productsRes = await apiFetch('/api/admin/products');
    adminState.products = productsRes.products;
    renderProductsTable();
    const catRes = await apiFetch('/api/admin/categories');
    adminState.categories = catRes.categories;
    renderCategoriesList();
    await refreshStats();
    showToast(res.message);
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    saveBtn.disabled = false;
  }
}

async function deleteProduct(productId) {
  const p = adminState.products.find((item) => item.id === productId);
  if (!p || !window.confirm(`Delete "${p.name}"? This cannot be undone.`)) return;

  try {
    const res = await apiFetch(`/api/admin/products/${productId}`, { method: 'DELETE' });
    adminState.products = adminState.products.filter((item) => item.id !== productId);
    renderProductsTable();
    const catRes = await apiFetch('/api/admin/categories');
    adminState.categories = catRes.categories;
    renderCategoriesList();
    await refreshStats();
    showToast(res.message);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* ---------- Render Tab 3: Categories ---------- */
function renderCategoriesList() {
  const list = document.getElementById('admin-categories-list');
  if (!adminState.categories.length) {
    list.innerHTML = `<p class="px-5 py-8 text-sm text-slate-500 text-center">No categories yet.</p>`;
    return;
  }

  list.innerHTML = adminState.categories
    .map(
      (c) => `
      <div class="px-5 py-4 flex items-center justify-between gap-4">
        <div class="flex items-center gap-3.5 min-w-0">
          <img src="${escapeHtml(c.image || 'images/cover-magsafe.svg')}" alt="" class="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 p-1 object-contain border border-slate-200 dark:border-slate-700 shrink-0" />
          <div class="min-w-0">
            <p class="font-bold text-slate-900 dark:text-white truncate">${escapeHtml(c.name)}</p>
            <p class="text-xs text-slate-500 dark:text-slate-400 truncate">${escapeHtml(c.tagline || c.slug)}</p>
          </div>
        </div>
        <div class="flex items-center gap-3 shrink-0">
          <span class="px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 text-xs font-semibold">
            ${c.productCount} item${c.productCount === 1 ? '' : 's'}
          </span>
          <button
            type="button"
            onclick="deleteCategory(${c.id})"
            class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-100 transition"
          >
            Delete
          </button>
        </div>
      </div>
    `
    )
    .join('');
}

async function handleAddCategory(e) {
  e.preventDefault();
  const name = document.getElementById('cat-name').value.trim();
  const tagline = document.getElementById('cat-tagline').value.trim();
  const imageUrl = document.getElementById('cat-image').value.trim();

  try {
    const res = await apiFetch('/api/admin/categories', {
      method: 'POST',
      body: JSON.stringify({ name, tagline, imageUrl }),
    });
    e.target.reset();
    adminState.categories.push(res.category);
    renderCategoriesList();
    renderCategoryOptions();
    await refreshStats();
    showToast(res.message);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deleteCategory(id) {
  const c = adminState.categories.find((item) => item.id === id);
  if (!c || !window.confirm(`Delete category "${c.name}"?`)) return;

  try {
    const res = await apiFetch(`/api/admin/categories/${id}`, { method: 'DELETE' });
    adminState.categories = adminState.categories.filter((item) => item.id !== id);
    renderCategoriesList();
    renderCategoryOptions();
    await refreshStats();
    showToast(res.message);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* ---------- Render Tab 4: Discounts ---------- */
function renderDiscountsTable() {
  const tbody = document.getElementById('admin-discounts-tbody');
  if (!adminState.discounts.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="px-4 py-8 text-center text-slate-500">No discount coupons yet.</td></tr>`;
    return;
  }

  tbody.innerHTML = adminState.discounts
    .map(
      (d) => `
      <tr>
        <td class="px-4 py-3 font-extrabold text-slate-900 dark:text-white tracking-wider">${escapeHtml(d.code)}</td>
        <td class="px-4 py-3 font-semibold text-blue-600 dark:text-blue-400">
          ${d.type === 'percent' ? `${d.value}% OFF` : `${formatINR(d.value)} OFF`}
        </td>
        <td class="px-4 py-3 text-slate-600 dark:text-slate-300">${formatINR(d.minOrder)}</td>
        <td class="px-4 py-3">
          <span class="px-2.5 py-1 rounded-full text-xs font-semibold ${
            d.isActive
              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
              : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
          }">${d.isActive ? 'Active' : 'Paused'}</span>
        </td>
        <td class="px-4 py-3 text-right whitespace-nowrap">
          <button type="button" onclick="toggleDiscount(${d.id}, ${!d.isActive})" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-blue-100 dark:hover:bg-slate-700 transition mr-1.5">
            ${d.isActive ? 'Pause' : 'Activate'}
          </button>
          <button type="button" onclick="deleteDiscount(${d.id})" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-100 transition">
            Delete
          </button>
        </td>
      </tr>
    `
    )
    .join('');
}

async function handleAddDiscount(e) {
  e.preventDefault();
  const payload = {
    code: document.getElementById('disc-code').value.trim().toUpperCase(),
    type: document.getElementById('disc-type').value,
    value: Number(document.getElementById('disc-value').value),
    minOrder: Number(document.getElementById('disc-min').value || 0),
    expiresAt: document.getElementById('disc-expiry').value || null,
  };

  try {
    const res = await apiFetch('/api/admin/discounts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    e.target.reset();
    document.getElementById('disc-min').value = 0;
    adminState.discounts.unshift(res.discount);
    renderDiscountsTable();
    await refreshStats();
    showToast(res.message);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function toggleDiscount(id, nextActive) {
  try {
    const res = await apiFetch(`/api/admin/discounts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: nextActive }),
    });
    const idx = adminState.discounts.findIndex((d) => d.id === id);
    if (idx !== -1) adminState.discounts[idx] = res.discount;
    renderDiscountsTable();
    await refreshStats();
    showToast(res.message);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deleteDiscount(id) {
  const d = adminState.discounts.find((item) => item.id === id);
  if (!d || !window.confirm(`Delete coupon "${d.code}"?`)) return;

  try {
    const res = await apiFetch(`/api/admin/discounts/${id}`, { method: 'DELETE' });
    adminState.discounts = adminState.discounts.filter((item) => item.id !== id);
    renderDiscountsTable();
    await refreshStats();
    showToast(res.message);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

/* ---------- Render Tab 5: Orders ---------- */
function renderOrderFilters() {
  const wrap = document.getElementById('order-status-filters');
  const options = ['All', ...ORDER_STATUSES];
  wrap.innerHTML = options
    .map((status) => {
      const active = adminState.orderStatusFilter === status;
      return `
        <button
          type="button"
          onclick="setOrderFilter('${status}')"
          class="px-3.5 py-1.5 rounded-full text-xs font-semibold border transition ${
            active
              ? 'bg-blue-600 text-white border-blue-600'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400'
          }"
        >${status}</button>
      `;
    })
    .join('');
}

function setOrderFilter(status) {
  adminState.orderStatusFilter = status;
  renderOrderFilters();
  renderOrdersTable();
}

function renderOrdersTable() {
  const tbody = document.getElementById('admin-orders-tbody');
  const list =
    adminState.orderStatusFilter === 'All'
      ? adminState.orders
      : adminState.orders.filter((o) => o.status === adminState.orderStatusFilter);

  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="px-4 py-10 text-center text-slate-500 dark:text-slate-400">No orders found.</td></tr>`;
    return;
  }

  tbody.innerHTML = list
    .map((o) => {
      const itemCount = o.items.reduce((sum, i) => sum + i.quantity, 0);
      return `
        <tr class="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition">
          <td class="px-4 py-3.5 font-bold text-slate-900 dark:text-white whitespace-nowrap">${escapeHtml(o.orderNumber)}</td>
          <td class="px-4 py-3.5">
            <p class="font-semibold text-slate-900 dark:text-white">${escapeHtml(o.customerName)}</p>
            <p class="text-xs text-slate-500 dark:text-slate-400">${escapeHtml(o.customerEmail)}</p>
          </td>
          <td class="px-4 py-3.5 whitespace-nowrap text-slate-600 dark:text-slate-300">${itemCount} item${itemCount === 1 ? '' : 's'}</td>
          <td class="px-4 py-3.5 font-bold whitespace-nowrap">${formatINR(o.total)}</td>
          <td class="px-4 py-3.5 whitespace-nowrap">
            <span class="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-xs font-semibold">${escapeHtml(o.paymentMethod)}</span>
          </td>
          <td class="px-4 py-3.5 whitespace-nowrap">
            <select
              onchange="updateOrderStatus(${o.id}, this.value)"
              aria-label="Order status for ${escapeHtml(o.orderNumber)}"
              class="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 focus:border-blue-500 focus:outline-none"
            >
              ${ORDER_STATUSES.map(
                (st) => `<option value="${st}" ${o.status === st ? 'selected' : ''}>${st}</option>`
              ).join('')}
            </select>
          </td>
          <td class="px-4 py-3.5 text-right whitespace-nowrap">
            <button type="button" onclick="openOrderModal(${o.id})" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 hover:bg-blue-100 transition">
              View
            </button>
          </td>
        </tr>
      `;
    })
    .join('');
}

async function updateOrderStatus(orderId, status) {
  try {
    const res = await apiFetch(`/api/admin/orders/${orderId}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    });
    const idx = adminState.orders.findIndex((o) => o.id === orderId);
    if (idx !== -1) adminState.orders[idx] = res.order;
    await refreshStats();
    showToast(res.message);
  } catch (err) {
    showToast(err.message, 'error');
    renderOrdersTable();
  }
}

function openOrderModal(orderId) {
  const o = adminState.orders.find((item) => item.id === orderId);
  if (!o) return;
  const body = document.getElementById('order-modal-body');

  body.innerHTML = `
    <div class="space-y-4">
      <div>
        <span class="px-2.5 py-1 rounded-full text-xs font-semibold ${STATUS_BADGE_CLASS[o.status] || ''}">${escapeHtml(o.status)}</span>
        <h3 class="text-xl font-extrabold text-slate-900 dark:text-white mt-2">${escapeHtml(o.orderNumber)}</h3>
        <p class="text-xs text-slate-500 dark:text-slate-400">Placed on ${escapeHtml(o.createdAt)}</p>
      </div>

      <div class="rounded-2xl bg-slate-50 dark:bg-slate-800 p-4 text-sm space-y-1">
        <p class="font-bold text-slate-900 dark:text-white">Shipping Address</p>
        <p>${escapeHtml(o.shipping.name)} · ${escapeHtml(o.shipping.phone)}</p>
        <p class="text-slate-600 dark:text-slate-300">${escapeHtml(o.shipping.address)}, ${escapeHtml(o.shipping.city)} — ${escapeHtml(o.shipping.pincode)}</p>
      </div>

      <div class="divide-y divide-slate-100 dark:divide-slate-800">
        ${o.items
          .map(
            (i) => `
          <div class="py-2.5 flex items-center justify-between text-sm">
            <div>
              <p class="font-semibold text-slate-900 dark:text-white">${escapeHtml(i.productName)}</p>
              <p class="text-xs text-slate-500">${i.quantity} × ${formatINR(i.unitPrice)}</p>
            </div>
            <span class="font-bold">${formatINR(i.lineTotal)}</span>
          </div>
        `
          )
          .join('')}
      </div>

      <div class="border-t border-slate-200 dark:border-slate-700 pt-3 space-y-1 text-sm">
        <div class="flex justify-between text-slate-500"><span>Subtotal</span><span>${formatINR(o.subtotal)}</span></div>
        ${o.discountAmount > 0 ? `<div class="flex justify-between text-emerald-600"><span>Discount (${escapeHtml(o.discountCode)})</span><span>−${formatINR(o.discountAmount)}</span></div>` : ''}
        <div class="flex justify-between text-slate-500"><span>Shipping</span><span>${o.shippingFee === 0 ? 'FREE' : formatINR(o.shippingFee)}</span></div>
        <div class="flex justify-between font-extrabold text-base text-slate-900 dark:text-white pt-1"><span>Total (${escapeHtml(o.paymentMethod)})</span><span>${formatINR(o.total)}</span></div>
      </div>
    </div>
  `;

  const modal = document.getElementById('order-modal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function closeOrderModal() {
  const modal = document.getElementById('order-modal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

/* ---------- Initialize ---------- */
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('admin-login-form').addEventListener('submit', handleLogin);
  document.getElementById('logout-btn').addEventListener('click', handleLogout);
  document.getElementById('forbidden-logout-btn').addEventListener('click', handleLogout);
  document.getElementById('product-form').addEventListener('submit', handleSaveProduct);
  document.getElementById('category-form').addEventListener('submit', handleAddCategory);
  document.getElementById('discount-form').addEventListener('submit', handleAddDiscount);
  document.getElementById('admin-product-search').addEventListener('input', renderProductsTable);

  document.querySelectorAll('.admin-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.getElementById('product-modal').addEventListener('click', (e) => {
    if (e.target.id === 'product-modal') closeProductModal();
  });
  document.getElementById('order-modal').addEventListener('click', (e) => {
    if (e.target.id === 'order-modal') closeOrderModal();
  });

  checkSession();
});
