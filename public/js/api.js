/* =====================================================================
   public/js/api.js — Shared Fetch Helper, Auth State & XSS Safe Escape
   All API calls include cookies (`credentials: 'same-origin'`).
   ===================================================================== */

const API = {
  async request(url, options = {}) {
    const config = {
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      ...options,
    };

    const response = await fetch(url, config);
    let data = {};
    try {
      data = await response.json();
    } catch {
      data = {};
    }

    if (!response.ok) {
      let msg = data.message || `Request failed (${response.status})`;
      if (response.status === 501 && !data.message) {
        msg = 'Backend API is not running. Start the server with "npm start" instead of a static preview server.';
      }
      const error = new Error(msg);
      error.status = response.status;
      error.data = data;
      throw error;
    }

    return data;
  },

  get(url) {
    return this.request(url, { method: 'GET' });
  },

  post(url, body) {
    return this.request(url, {
      method: 'POST',
      body: JSON.stringify(body || {}),
    });
  },

  put(url, body) {
    return this.request(url, {
      method: 'PUT',
      body: JSON.stringify(body || {}),
    });
  },

  delete(url) {
    return this.request(url, { method: 'DELETE' });
  },
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMoney(amount) {
  const symbol = typeof STORE_CONFIG !== 'undefined' ? STORE_CONFIG.currency : '₹';
  return `${symbol}${Number(amount || 0).toLocaleString('en-IN')}`;
}
