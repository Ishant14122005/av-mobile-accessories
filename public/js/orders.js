/* =====================================================================
   public/js/orders.js — Displays Customer Order History from SQLite
   ===================================================================== */

const STATUS_STYLES = {
  Pending: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  Confirmed: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  Shipped: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
  Delivered: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  Cancelled: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
};

function showOrdersView(name) {
  ['orders-loading', 'orders-login-view', 'orders-list-view'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('hidden', id !== name);
  });
}

function renderOrdersList(orders, user) {
  document.getElementById('orders-logout-btn').classList.remove('hidden');
  document.getElementById('orders-subtitle').textContent =
    `Signed in as ${user.name} (${user.email}) · ${orders.length} order${orders.length === 1 ? '' : 's'}`;

  const container = document.getElementById('orders-container');
  if (!orders.length) {
    container.innerHTML = `
      <div class="rounded-3xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 py-16 px-6 text-center">
        <div class="w-14 h-14 mx-auto rounded-2xl bg-blue-50 dark:bg-slate-800 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-4">
          <svg class="w-7 h-7" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" />
          </svg>
        </div>
        <h2 class="text-lg font-bold text-slate-900 dark:text-white">No orders yet</h2>
        <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Once you place a Cash on Delivery order, it will appear here.</p>
        <a href="index.html#products" class="mt-5 inline-block px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition">
          Browse Accessories
        </a>
      </div>
    `;
    return;
  }

  container.innerHTML = orders
    .map(
      (order) => `
      <article class="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div class="px-5 py-4 bg-slate-50/80 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="text-sm font-extrabold text-slate-900 dark:text-white">${escapeHtml(order.orderNumber)}</p>
            <p class="text-xs text-slate-500 dark:text-slate-400">${escapeHtml(order.createdAt)} · ${escapeHtml(order.paymentMethod)}</p>
          </div>
          <div class="flex items-center gap-3">
            <span class="px-3 py-1 rounded-full text-xs font-bold ${STATUS_STYLES[order.status] || ''}">${escapeHtml(order.status)}</span>
            <span class="text-base font-extrabold text-slate-900 dark:text-white">${formatMoney(order.total)}</span>
          </div>
        </div>

        <div class="p-5 grid md:grid-cols-3 gap-6">
          <div class="md:col-span-2 divide-y divide-slate-100 dark:divide-slate-800">
            ${order.items
              .map(
                (item) => `
              <div class="py-2.5 first:pt-0 last:pb-0 flex items-center gap-3.5">
                <img src="${escapeHtml(item.productImage || 'images/cover-magsafe.svg')}" alt="" class="w-12 h-12 rounded-lg bg-slate-100 dark:bg-slate-800 p-1 object-contain border border-slate-200 dark:border-slate-700 shrink-0" />
                <div class="flex-1 min-w-0">
                  <p class="text-sm font-semibold text-slate-900 dark:text-white truncate">${escapeHtml(item.productName)}</p>
                  <p class="text-xs text-slate-500 dark:text-slate-400">Qty: ${item.quantity} × ${formatMoney(item.unitPrice)}</p>
                </div>
                <span class="text-sm font-bold shrink-0">${formatMoney(item.lineTotal)}</span>
              </div>
            `
              )
              .join('')}
          </div>

          <div class="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-4 text-xs space-y-1.5">
            <p class="font-bold text-slate-900 dark:text-white text-sm mb-1">Delivery Details</p>
            <p class="font-medium">${escapeHtml(order.shipping.name)} · ${escapeHtml(order.shipping.phone)}</p>
            <p class="text-slate-600 dark:text-slate-300 leading-relaxed">${escapeHtml(order.shipping.address)}, ${escapeHtml(order.shipping.city)} — ${escapeHtml(order.shipping.pincode)}</p>
            <div class="pt-2 mt-2 border-t border-slate-200 dark:border-slate-700 space-y-1">
              <div class="flex justify-between text-slate-500"><span>Subtotal</span><span>${formatMoney(order.subtotal)}</span></div>
              ${order.discountAmount > 0 ? `<div class="flex justify-between text-emerald-600 dark:text-emerald-400"><span>Discount (${escapeHtml(order.discountCode)})</span><span>−${formatMoney(order.discountAmount)}</span></div>` : ''}
              <div class="flex justify-between text-slate-500"><span>Shipping</span><span>${order.shippingFee === 0 ? 'FREE' : formatMoney(order.shippingFee)}</span></div>
            </div>
          </div>
        </div>
      </article>
    `
    )
    .join('');
}

async function loadOrdersPage() {
  showOrdersView('orders-loading');
  try {
    const meRes = await API.get('/api/auth/me');
    const ordersRes = await API.get('/api/orders');
    renderOrdersList(ordersRes.orders || [], meRes.user);
    showOrdersView('orders-list-view');
  } catch (err) {
    if (err.status === 401) {
      document.getElementById('orders-logout-btn').classList.add('hidden');
      showOrdersView('orders-login-view');
      return;
    }
    showOrdersView('orders-login-view');
    const errBox = document.getElementById('orders-login-error');
    errBox.textContent = err.message || 'Could not reach the server. Make sure `npm start` is running.';
    errBox.classList.remove('hidden');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('orders-login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('orders-login-error');
    errBox.classList.add('hidden');
    try {
      await API.post('/api/auth/login', {
        email: document.getElementById('ol-email').value.trim(),
        password: document.getElementById('ol-password').value,
      });
      await loadOrdersPage();
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  });

  document.getElementById('orders-logout-btn').addEventListener('click', async () => {
    try {
      await API.post('/api/auth/logout');
    } catch {
      // ignore
    }
    document.getElementById('orders-logout-btn').classList.add('hidden');
    showOrdersView('orders-login-view');
  });

  loadOrdersPage();
});
