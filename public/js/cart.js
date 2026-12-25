/* =====================================================================
   public/js/cart.js — Full-Stack Shopping Cart
   - When LOGGED IN: syncs every add/update/remove/coupon with SQLite APIs
   - When GUEST: stores in localStorage and auto-syncs upon login/register
   ===================================================================== */

const CART_STORAGE_KEY = 'av_cart';
const COUPON_STORAGE_KEY = 'av_coupon';

const Cart = {
  items: [], // [{ productId, name, categoryName, price, originalPrice, stock, image, quantity, lineTotal }]
  appliedCoupon: null,
  serverDiscountAmount: 0,
  freeShippingThreshold: 499,
  shippingFee: 49,
  isLoggedIn: false,

  init() {
    this.loadGuestCart();
    const savedCoupon = localStorage.getItem(COUPON_STORAGE_KEY);
    if (savedCoupon) this.appliedCoupon = savedCoupon.toUpperCase();

    this.bindEvents();
    this.render();
  },

  loadGuestCart() {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      this.items = Array.isArray(parsed)
        ? parsed
            .map((entry) => {
              const pid = entry.productId ?? entry.id;
              const qty = entry.quantity ?? entry.qty ?? 1;
              const product = this.findProduct(pid);
              if (!product) return null;
              return {
                productId: product.id,
                name: product.name,
                categoryName: product.categoryName,
                price: product.price,
                originalPrice: product.originalPrice,
                stock: product.stock,
                image: product.image,
                quantity: Math.min(product.stock || qty, qty),
                lineTotal: product.price * Math.min(product.stock || qty, qty),
              };
            })
            .filter(Boolean)
        : [];
    } catch {
      this.items = [];
    }
  },

  saveGuestCart() {
    const compact = this.items.map((item) => ({
      productId: item.productId,
      quantity: item.quantity,
    }));
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(compact));
    this.saveCouponPref();
  },

  saveCouponPref() {
    if (this.appliedCoupon) {
      localStorage.setItem(COUPON_STORAGE_KEY, this.appliedCoupon);
    } else {
      localStorage.removeItem(COUPON_STORAGE_KEY);
    }
  },

  findProduct(productId) {
    const list =
      typeof state !== 'undefined' && Array.isArray(state.allProducts) && state.allProducts.length
        ? state.allProducts
        : typeof PRODUCTS !== 'undefined'
        ? PRODUCTS
        : [];
    return list.find((p) => Number(p.id) === Number(productId)) || null;
  },

  applyServerCart(serverCart) {
    if (!serverCart) return;
    this.items = serverCart.items || [];
    this.freeShippingThreshold =
      serverCart.freeShippingThreshold ?? STORE_CONFIG.freeShippingThreshold;
  },

  async loadFromServer() {
    try {
      const res = await API.get('/api/cart');
      this.isLoggedIn = true;
      this.applyServerCart(res.cart);
      if (this.appliedCoupon) {
        await this.revalidateCouponOnServer(true);
      }
      this.render();
    } catch (err) {
      if (err.status === 401) {
        this.isLoggedIn = false;
        this.loadGuestCart();
        this.render();
      }
    }
  },

  /**
   * Moves any items added while browsing as a guest into SQLite on login/signup.
   */
  async syncGuestCartToServer() {
    let guestItems = [];
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      guestItems = raw ? JSON.parse(raw) : [];
    } catch {
      guestItems = [];
    }

    for (const entry of guestItems) {
      const productId = entry.productId ?? entry.id;
      const quantity = entry.quantity ?? entry.qty ?? 1;
      if (!productId || quantity <= 0) continue;
      try {
        await API.post('/api/cart/items', { productId, quantity });
      } catch {
        // Ignore out-of-stock or deleted items during merge
      }
    }

    localStorage.removeItem(CART_STORAGE_KEY);
    this.isLoggedIn = true;
    await this.loadFromServer();
  },

  async add(productId, qty = 1) {
    const product = this.findProduct(productId);
    if (!product) {
      showToast('Product not found.', 'error');
      return;
    }

    if (this.isLoggedIn) {
      try {
        const res = await API.post('/api/cart/items', {
          productId: Number(productId),
          quantity: Number(qty),
        });
        this.applyServerCart(res.cart);
        if (this.appliedCoupon) await this.revalidateCouponOnServer(true);
        this.render();
        this.pulseBadge();
        showToast(res.message || `Added "${product.name}" to cart`, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    // Guest localStorage cart fallback
    if (product.stock <= 0) {
      showToast(`"${product.name}" is out of stock.`, 'error');
      return;
    }

    const existing = this.items.find((i) => i.productId === Number(productId));
    if (existing) {
      const nextQty = existing.quantity + Number(qty);
      if (nextQty > product.stock) {
        showToast(`Only ${product.stock} left in stock`, 'info');
        return;
      }
      existing.quantity = nextQty;
      existing.lineTotal = existing.price * existing.quantity;
    } else {
      const quantity = Math.min(product.stock, Number(qty));
      this.items.push({
        productId: product.id,
        name: product.name,
        categoryName: product.categoryName,
        price: product.price,
        originalPrice: product.originalPrice,
        stock: product.stock,
        image: product.image,
        quantity,
        lineTotal: product.price * quantity,
      });
    }

    this.saveGuestCart();
    this.render();
    this.pulseBadge();
    showToast(`Added "${product.name}" to cart`, 'success');
  },

  async updateQty(productId, delta) {
    const item = this.items.find((i) => i.productId === Number(productId));
    if (!item) return;

    const nextQty = item.quantity + delta;
    if (nextQty <= 0) {
      await this.remove(productId);
      return;
    }

    if (this.isLoggedIn) {
      try {
        const res = await API.put(`/api/cart/items/${productId}`, { quantity: nextQty });
        this.applyServerCart(res.cart);
        if (this.appliedCoupon) await this.revalidateCouponOnServer(true);
        this.render();
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    const product = this.findProduct(productId);
    const maxStock = product ? product.stock : item.stock;
    if (nextQty > maxStock) {
      showToast(`Only ${maxStock} left in stock`, 'info');
      return;
    }

    item.quantity = nextQty;
    item.lineTotal = item.price * item.quantity;
    this.saveGuestCart();
    this.render();
  },

  async remove(productId) {
    if (this.isLoggedIn) {
      try {
        const res = await API.delete(`/api/cart/items/${productId}`);
        this.applyServerCart(res.cart);
        if (this.appliedCoupon) await this.revalidateCouponOnServer(true);
        this.render();
        showToast('Item removed from cart', 'info');
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    this.items = this.items.filter((i) => i.productId !== Number(productId));
    this.saveGuestCart();
    this.render();
    showToast('Item removed from cart', 'info');
  },

  async clear() {
    if (this.isLoggedIn) {
      try {
        const res = await API.delete('/api/cart');
        this.applyServerCart(res.cart);
      } catch {
        this.items = [];
      }
    } else {
      this.items = [];
      localStorage.removeItem(CART_STORAGE_KEY);
    }
    this.appliedCoupon = null;
    this.serverDiscountAmount = 0;
    this.saveCouponPref();
    this.render();
  },

  async revalidateCouponOnServer(silent = false) {
    if (!this.appliedCoupon || !this.isLoggedIn || this.items.length === 0) {
      this.serverDiscountAmount = 0;
      return;
    }
    try {
      const subtotal = this.items.reduce((sum, i) => sum + i.price * i.quantity, 0);
      const res = await API.post('/api/orders/validate-coupon', {
        code: this.appliedCoupon,
        subtotal,
      });
      this.appliedCoupon = res.code;
      this.serverDiscountAmount = res.discountAmount;
      this.saveCouponPref();
    } catch (err) {
      this.serverDiscountAmount = 0;
      this.appliedCoupon = null;
      this.saveCouponPref();
      if (!silent) showToast(err.message, 'error');
    }
  },

  async applyCoupon(rawCode) {
    const code = String(rawCode || '').trim().toUpperCase();
    const feedback = document.getElementById('coupon-feedback');

    if (!code) {
      this.removeCoupon();
      return;
    }

    const subtotal = this.items.reduce((sum, i) => sum + i.price * i.quantity, 0);

    // When logged in, validate against live SQLite discounts table
    if (this.isLoggedIn) {
      try {
        const res = await API.post('/api/orders/validate-coupon', { code, subtotal });
        this.appliedCoupon = res.code;
        this.serverDiscountAmount = res.discountAmount;
        this.saveCouponPref();
        this.render();
        showToast(`Coupon ${res.code} applied!`, 'success');
      } catch (err) {
        if (feedback) {
          feedback.textContent = err.message;
          feedback.className = 'mt-1.5 text-xs text-rose-500';
        }
      }
      return;
    }

    // Guest fallback preview using default coupon rules
    const coupon = STORE_CONFIG.coupons[code];
    if (!coupon) {
      if (feedback) {
        feedback.textContent = 'Invalid code. Try AV10 or WELCOME100.';
        feedback.className = 'mt-1.5 text-xs text-rose-500';
      }
      return;
    }
    if (subtotal < coupon.minOrder) {
      if (feedback) {
        feedback.textContent = `Add ${formatMoney(coupon.minOrder - subtotal)} more to use ${code}.`;
        feedback.className = 'mt-1.5 text-xs text-amber-600 dark:text-amber-400';
      }
      return;
    }

    this.appliedCoupon = code;
    this.saveCouponPref();
    this.render();
    showToast(`Coupon ${code} applied!`, 'success');
  },

  removeCoupon() {
    this.appliedCoupon = null;
    this.serverDiscountAmount = 0;
    this.saveCouponPref();
    this.render();
  },

  getCount() {
    return this.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  },

  getTotals() {
    const subtotal = this.items.reduce(
      (sum, item) => sum + Number(item.price) * Number(item.quantity),
      0
    );

    let discount = 0;
    if (this.isLoggedIn && this.appliedCoupon) {
      discount = Math.min(this.serverDiscountAmount || 0, subtotal);
    } else if (this.appliedCoupon && STORE_CONFIG.coupons[this.appliedCoupon]) {
      const rule = STORE_CONFIG.coupons[this.appliedCoupon];
      if (subtotal >= rule.minOrder) {
        discount =
          rule.type === 'percent'
            ? Math.round((subtotal * rule.value) / 100)
            : Math.min(rule.value, subtotal);
      } else {
        this.appliedCoupon = null;
        this.saveCouponPref();
      }
    }

    const afterDiscount = Math.max(0, subtotal - discount);
    const shipping =
      subtotal === 0 || afterDiscount >= this.freeShippingThreshold ? 0 : this.shippingFee;
    const total = afterDiscount + shipping;

    return { subtotal, discount, shipping, total };
  },

  openDrawer() {
    const drawer = document.getElementById('cart-drawer');
    const backdrop = document.getElementById('cart-backdrop');
    if (!drawer || !backdrop) return;
    backdrop.classList.remove('hidden');
    requestAnimationFrame(() => {
      backdrop.classList.add('opacity-100');
      backdrop.classList.remove('opacity-0');
      drawer.classList.remove('translate-x-full');
    });
    document.body.classList.add('overflow-hidden');
  },

  closeDrawer() {
    const drawer = document.getElementById('cart-drawer');
    const backdrop = document.getElementById('cart-backdrop');
    if (!drawer || !backdrop) return;
    backdrop.classList.remove('opacity-100');
    backdrop.classList.add('opacity-0');
    drawer.classList.add('translate-x-full');
    document.body.classList.remove('overflow-hidden');
    setTimeout(() => backdrop.classList.add('hidden'), 250);
  },

  pulseBadge() {
    document.querySelectorAll('[data-cart-count]').forEach((el) => {
      el.classList.remove('badge-pop');
      void el.offsetWidth;
      el.classList.add('badge-pop');
    });
  },

  bindEvents() {
    document.querySelectorAll('[data-cart-open]').forEach((btn) => {
      btn.addEventListener('click', () => this.openDrawer());
    });
    document.querySelectorAll('[data-cart-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.closeDrawer());
    });

    const couponForm = document.getElementById('coupon-form');
    if (couponForm) {
      couponForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = document.getElementById('coupon-input');
        if (input) this.applyCoupon(input.value);
      });
    }

    const checkoutBtn = document.getElementById('cart-checkout-btn');
    if (checkoutBtn) {
      checkoutBtn.addEventListener('click', () => {
        if (this.items.length === 0) return;
        this.closeDrawer();
        if (typeof startCheckoutFlow === 'function') {
          startCheckoutFlow();
        }
      });
    }
  },

  render() {
    const count = this.getCount();
    document.querySelectorAll('[data-cart-count]').forEach((el) => {
      el.textContent = count;
      el.classList.toggle('hidden', count === 0);
    });

    const itemsContainer = document.getElementById('cart-items');
    const summaryContainer = document.getElementById('cart-summary');
    const freeShipBar = document.getElementById('free-shipping-bar');
    const freeShipText = document.getElementById('free-shipping-text');
    const couponFeedback = document.getElementById('coupon-feedback');
    const couponInput = document.getElementById('coupon-input');
    const checkoutBtn = document.getElementById('cart-checkout-btn');

    if (!itemsContainer) return;

    const { subtotal, discount, shipping, total } = this.getTotals();

    if (freeShipBar && freeShipText) {
      const afterDiscount = Math.max(0, subtotal - discount);
      const remaining = Math.max(0, this.freeShippingThreshold - afterDiscount);
      const pct = Math.min(100, (afterDiscount / this.freeShippingThreshold) * 100);
      freeShipBar.style.width = `${pct}%`;
      if (subtotal === 0) {
        freeShipText.innerHTML = `Add <strong>${formatMoney(this.freeShippingThreshold)}</strong> for free delivery`;
      } else if (remaining === 0) {
        freeShipText.innerHTML = `You unlocked <strong class="text-emerald-600 dark:text-emerald-400">FREE delivery!</strong>`;
      } else {
        freeShipText.innerHTML = `Add <strong>${formatMoney(remaining)}</strong> more for free delivery`;
      }
    }

    if (this.items.length === 0) {
      itemsContainer.innerHTML = `
        <div class="flex flex-col items-center justify-center py-16 text-center px-4">
          <div class="w-16 h-16 rounded-2xl bg-blue-50 dark:bg-slate-800 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-4">
            <svg class="w-8 h-8" fill="none" stroke="currentColor" stroke-width="1.7" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 00-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.924-7.138a60.114 60.114 0 00-16.536-1.84M7.5 14.25L5.106 5.272M6 20.25a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm12.75 0a.75.75 0 11-1.5 0 .75.75 0 011.5 0z"/>
            </svg>
          </div>
          <p class="font-semibold text-slate-900 dark:text-white">Your cart is empty</p>
          <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Explore covers, GaN chargers, cables, earbuds & power banks.</p>
          <button onclick="Cart.closeDrawer()" class="mt-5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition">
            Start Shopping
          </button>
        </div>
      `;
      if (summaryContainer) summaryContainer.classList.add('opacity-50');
      if (checkoutBtn) checkoutBtn.disabled = true;
    } else {
      itemsContainer.innerHTML = this.items
        .map(
          (item) => `
          <div class="flex gap-3.5 py-4 border-b border-slate-100 dark:border-slate-800 last:border-b-0">
            <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" class="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-contain bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 p-1 shrink-0" />
            <div class="flex-1 min-w-0">
              <div class="flex items-start justify-between gap-2">
                <h4 class="text-sm font-semibold text-slate-900 dark:text-white leading-snug line-clamp-2">${escapeHtml(item.name)}</h4>
                <button onclick="Cart.remove(${item.productId})" class="text-slate-400 hover:text-rose-500 transition p-0.5 shrink-0" aria-label="Remove ${escapeHtml(item.name)}">
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/>
                  </svg>
                </button>
              </div>
              <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">${escapeHtml(item.categoryName)}</p>
              <div class="mt-2.5 flex items-center justify-between">
                <div class="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                  <button onclick="Cart.updateQty(${item.productId}, -1)" class="w-7 h-7 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 font-semibold" aria-label="Decrease quantity">−</button>
                  <span class="w-7 text-center text-xs font-semibold text-slate-900 dark:text-white">${item.quantity}</span>
                  <button onclick="Cart.updateQty(${item.productId}, 1)" class="w-7 h-7 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 font-semibold" aria-label="Increase quantity">+</button>
                </div>
                <span class="text-sm font-bold text-slate-900 dark:text-white">${formatMoney(item.price * item.quantity)}</span>
              </div>
            </div>
          </div>
        `
        )
        .join('');

      if (summaryContainer) summaryContainer.classList.remove('opacity-50');
      if (checkoutBtn) checkoutBtn.disabled = false;
    }

    const elSub = document.getElementById('cart-subtotal');
    const elDiscRow = document.getElementById('cart-discount-row');
    const elDisc = document.getElementById('cart-discount');
    const elShip = document.getElementById('cart-shipping');
    const elTotal = document.getElementById('cart-total');

    if (elSub) elSub.textContent = formatMoney(subtotal);
    if (elShip) elShip.textContent = shipping === 0 ? 'FREE' : formatMoney(shipping);
    if (elTotal) elTotal.textContent = formatMoney(total);
    if (elDiscRow && elDisc) {
      elDiscRow.classList.toggle('hidden', discount === 0);
      elDisc.textContent = `−${formatMoney(discount)}`;
    }

    if (couponFeedback) {
      if (this.appliedCoupon) {
        couponFeedback.innerHTML = `<span class="text-emerald-600 dark:text-emerald-400 font-medium">Code <strong>${escapeHtml(this.appliedCoupon)}</strong> applied</span> · <button type="button" onclick="Cart.removeCoupon()" class="underline text-slate-500 hover:text-rose-500">Remove</button>`;
        couponFeedback.className = 'mt-1.5 text-xs';
        if (couponInput) couponInput.value = this.appliedCoupon;
      } else {
        couponFeedback.textContent = 'Try AV10 (10% off ₹499+) or WELCOME100';
        couponFeedback.className = 'mt-1.5 text-xs text-slate-500 dark:text-slate-400';
        if (couponInput && !couponInput.matches(':focus')) couponInput.value = '';
      }
    }
  },
};
