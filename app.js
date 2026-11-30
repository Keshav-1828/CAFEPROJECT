/* Shared helpers, INR currency formatting, live sync, Cart Drawer, Sound FX & AI Barista. */
(function () {
  const defaultConfig = {
    name: 'Marmalade',
    city: 'Bengaluru',
    addressLine1: '14 Gulmohar Lane',
    addressLine2: 'Indiranagar, Bengaluru 560038',
    phoneDisplay: '+91 80 4123 2021',
    hoursDisplay: '8am — 9pm',
    hoursShort: '8—9',
    hoursPill: 'Open till 9',
    openHour: 8,
    closeHour: 21,
    currency: 'INR',
    locale: 'en-IN',
    taxRate: 0.05,
    taxLabel: 'GST 5%',
    featuredSlug: 'ghee-banana-bread',
    categories: ['Coffee', 'Chai & Coolers', 'Bakery', 'All-day'],
    categoryColors: {
      Coffee: '#E96A3A',
      'Chai & Coolers': '#84956F',
      Bakery: '#F6C453',
      'All-day': '#E9B8A9'
    }
  };

  const config = Object.assign({}, defaultConfig, window.MARMALADE_CONFIG || {});

  const wholeMoney = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  });

  const exactMoney = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  const statusLabels = {
    new: 'just placed',
    preparing: 'being made',
    ready: 'ready for you',
    completed: 'completed',
    cancelled: 'cancelled'
  };

  function formatMoney(paise) {
    const value = Math.round(Number(paise) || 0);
    return value % 100 === 0 ? wholeMoney.format(value / 100) : exactMoney.format(value / 100);
  }

  function escapeHtml(text) {
    return String(text == null ? '' : text)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function orderDate(value) {
    if (!value) return '';
    const date = new Date(String(value).replace(' ', 'T'));
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
  }

  function orderTime(value) {
    if (!value) return '';
    const date = new Date(String(value).replace(' ', 'T'));
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  }

  function timeAgo(value) {
    if (!value) return '';
    const date = new Date(String(value).replace(' ', 'T'));
    if (Number.isNaN(date.getTime())) return '';
    const seconds = Math.max(1, Math.floor((Date.now() - date.getTime()) / 1000));
    if (seconds < 60) return 'just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return minutes + ' min ago';
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return hours + ' hr ago';
    const days = Math.floor(hours / 24);
    if (days === 1) return 'yesterday';
    if (days < 7) return days + ' days ago';
    return orderDate(value);
  }

  const syncChannel = typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel('marmalade-sync')
    : null;

  function notifyOrdersChanged() {
    if (syncChannel) {
      try {
        syncChannel.postMessage({ type: 'orders-changed', at: Date.now() });
      } catch {}
    }
  }

  function subscribeOrders(callback) {
    if (syncChannel && typeof callback === 'function') {
      syncChannel.addEventListener('message', function (e) {
        if (e && e.data && e.data.type === 'orders-changed') {
          callback(e.data);
        }
      });
    }
    if (typeof EventSource !== 'undefined') {
      try {
        const es = new EventSource('/api/events');
        es.addEventListener('order-update', function () {
          if (typeof callback === 'function') callback();
        });
      } catch {}
    }
  }

  /* ---------- Web Audio Sound Effects ---------- */
  let audioCtx = null;
  let soundEnabled = localStorage.getItem('marmalade_sound') !== 'false';

  function playTone(freq, type, duration, delay) {
    if (!soundEnabled) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const start = audioCtx.currentTime + (delay || 0);
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.12, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(start);
      osc.stop(start + duration);
    } catch {}
  }

  function playChime() {
    playTone(523.25, 'sine', 0.2, 0);     // C5
    playTone(659.25, 'sine', 0.25, 0.08); // E5
    playTone(783.99, 'sine', 0.35, 0.16); // G5
  }

  function playOrderSuccess() {
    playTone(523.25, 'triangle', 0.2, 0);
    playTone(659.25, 'triangle', 0.25, 0.1);
    playTone(783.99, 'triangle', 0.25, 0.2);
    playTone(1046.50, 'sine', 0.5, 0.3); // High C6
  }

  /* ---------- Theme Management ("Sunrise Gold" / "Espresso Roast") ---------- */
  const savedTheme = localStorage.getItem('marmalade_theme') ||
    (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('marmalade_theme', theme);
    const btns = document.querySelectorAll('.theme-toggle-btn');
    btns.forEach(btn => {
      btn.innerHTML = theme === 'dark' ? '☀️' : '🌙';
      btn.setAttribute('title', theme === 'dark' ? 'Switch to Sunrise Gold' : 'Switch to Espresso Roast Dark');
    });
  }

  applyTheme(savedTheme);

  /* ---------- Unified Cart Engine (Local + API) ---------- */
  const CART_STORAGE_KEY = 'marmaladeCart';
  let cartState = {
    orderType: 'dine-in',
    discountPercent: 0,
    promoCode: '',
    items: []
  };

  function hydrateCartItem(entry) {
    if (!entry) return null;
    const menu = window.MARMALADE_MENU || [];
    const found = menu.find((m, idx) =>
      m.slug === entry.slug ||
      m.slug === entry.id ||
      String(idx + 1) === String(entry.id)
    );
    if (found) {
      return {
        id: found.slug,
        slug: found.slug,
        name: found.name,
        price_paise: found.price_paise,
        image: found.image,
        category: found.category,
        quantity: Math.max(1, Math.min(20, Number(entry.quantity) || 1))
      };
    }
    if (entry.name && typeof entry.price_paise === 'number') {
      return {
        id: entry.id || entry.slug,
        slug: entry.slug || entry.id,
        name: entry.name,
        price_paise: entry.price_paise,
        image: entry.image || 'assets/cafe/coffee.jpg',
        category: entry.category || 'Coffee',
        quantity: Math.max(1, Math.min(20, Number(entry.quantity) || 1))
      };
    }
    return null;
  }

  function loadCart() {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.items)) {
          cartState.items = parsed.items.map(hydrateCartItem).filter(Boolean);
        }
        if (parsed && parsed.orderType) {
          cartState.orderType = parsed.orderType;
        }
        if (parsed && parsed.discountPercent) {
          cartState.discountPercent = parsed.discountPercent;
        }
        if (parsed && parsed.promoCode) {
          cartState.promoCode = parsed.promoCode;
        }
      }
    } catch {}
  }

  function saveCart() {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartState));
    } catch {}
    updateCartUI();
  }

  function addToCart(slug, qty = 1) {
    const menu = window.MARMALADE_MENU || [];
    const item = menu.find(m => m.slug === slug);
    if (!item) return;

    const existing = cartState.items.find(i => i.slug === slug);
    if (existing) {
      existing.quantity = Math.min(20, (existing.quantity || 1) + qty);
    } else {
      cartState.items.push({
        id: item.slug,
        slug: item.slug,
        name: item.name,
        price_paise: item.price_paise,
        image: item.image,
        category: item.category,
        quantity: qty
      });
    }
    playChime();
    saveCart();
    openCartDrawer();
  }

  function updateCartQty(slug, delta) {
    const existing = cartState.items.find(i => i.slug === slug);
    if (!existing) return;
    existing.quantity += delta;
    if (existing.quantity <= 0) {
      cartState.items = cartState.items.filter(i => i.slug !== slug);
    }
    saveCart();
  }

  function removeFromCart(slug) {
    cartState.items = cartState.items.filter(i => i.slug !== slug);
    saveCart();
  }

  function getCartSummary() {
    let subtotal = 0;
    let count = 0;
    cartState.items.forEach(i => {
      subtotal += (i.price_paise || 0) * (i.quantity || 1);
      count += (i.quantity || 1);
    });

    const discountAmount = Math.round(subtotal * (cartState.discountPercent / 100));
    const discountedSubtotal = Math.max(0, subtotal - discountAmount);
    const taxAmount = Math.round(discountedSubtotal * 0.05);
    const grandTotal = discountedSubtotal + taxAmount;

    return {
      count,
      subtotal,
      discountAmount,
      discountedSubtotal,
      taxAmount,
      grandTotal,
      orderType: cartState.orderType,
      items: cartState.items
    };
  }

  /* ---------- Cart Drawer UI Construction ---------- */
  function ensureCartElements() {
    if (document.getElementById('marmaladeCartDrawerOverlay')) return;

    // Floating Cart Pill
    const pill = document.createElement('div');
    pill.id = 'floatingCartPill';
    pill.className = 'floating-cart-pill';
    pill.style.display = 'none';
    pill.innerHTML = `
      <span class="cart-pill-badge" id="cartPillBadge">0</span>
      <span>View Tray</span>
      <span class="cart-pill-price" id="cartPillPrice">₹0</span>
    `;
    pill.addEventListener('click', openCartDrawer);
    document.body.appendChild(pill);

    // Slide-over Drawer
    const drawerOverlay = document.createElement('div');
    drawerOverlay.id = 'marmaladeCartDrawerOverlay';
    drawerOverlay.className = 'cart-drawer-overlay';
    drawerOverlay.innerHTML = `
      <div class="cart-drawer">
        <div class="cart-drawer__header">
          <h2 class="cart-drawer__title">
            <span>🧺</span> Your Cafe Tray
          </h2>
          <button class="cart-drawer__close" id="closeCartDrawerBtn" aria-label="Close tray">✕</button>
        </div>

        <div class="cart-drawer__body" id="cartDrawerBody">
          <!-- Injected dynamically -->
        </div>

        <div class="cart-drawer__footer" id="cartDrawerFooter">
          <!-- Injected dynamically -->
        </div>
      </div>
    `;

    drawerOverlay.addEventListener('click', function (e) {
      if (e.target === drawerOverlay) closeCartDrawer();
    });

    document.body.appendChild(drawerOverlay);

    document.getElementById('closeCartDrawerBtn').addEventListener('click', closeCartDrawer);

    // Order Success Modal Dialog
    const modal = document.createElement('dialog');
    modal.id = 'orderSuccessModal';
    modal.className = 'order-modal';
    modal.innerHTML = `
      <div class="order-modal__content">
        <div class="order-modal__celebration">✨☕✨</div>
        <p class="eyebrow"><span class="spark">✳</span> Order Confirmed</p>
        <h2 id="modalOrderHeadline">We're making it warm!</h2>
        <div class="order-modal__code" id="modalOrderCode">#MARM-000</div>
        <p id="modalOrderSummary" style="color: var(--ink-soft); font-size: 0.95rem; margin-top: 8px;">Your order has been sent to the kitchen.</p>
        
        <div class="order-modal__actions">
          <a class="btn btn--primary" href="orders.html">Track Order Live <svg class="icon"><use href="#i-arrow"/></svg></a>
          <button class="btn btn--outline" id="closeSuccessModalBtn">Keep Browsing</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    document.getElementById('closeSuccessModalBtn').addEventListener('click', () => modal.close());

    // Floating Nib Barista Concierge Widget
    ensureNibWidget();
  }

  function openCartDrawer() {
    ensureCartElements();
    updateCartUI();
    document.getElementById('marmaladeCartDrawerOverlay').classList.add('is-open');
  }

  function closeCartDrawer() {
    const overlay = document.getElementById('marmaladeCartDrawerOverlay');
    if (overlay) overlay.classList.remove('is-open');
  }

  function updateCartUI() {
    const pill = document.getElementById('floatingCartPill');
    const badge = document.getElementById('cartPillBadge');
    const price = document.getElementById('cartPillPrice');
    const body = document.getElementById('cartDrawerBody');
    const footer = document.getElementById('cartDrawerFooter');

    const summary = getCartSummary();

    if (pill) {
      if (summary.count > 0 && !document.body.classList.contains('page-chat')) {
        pill.style.display = 'flex';
        badge.textContent = String(summary.count);
        price.textContent = formatMoney(summary.grandTotal);
      } else {
        pill.style.display = 'none';
      }
    }

    if (!body || !footer) return;

    if (summary.items.length === 0) {
      body.innerHTML = `
        <div class="cart-drawer__empty">
          <span class="cart-drawer__empty-icon">☕</span>
          <h3>Your tray is empty</h3>
          <p>Pick a hot filter kaapi, warm elaichi bun or masala toast to get started.</p>
        </div>
      `;
      footer.innerHTML = `
        <button class="btn btn--primary" style="width: 100%; justify-content: center;" onclick="document.getElementById('marmaladeCartDrawerOverlay').classList.remove('is-open')">
          Explore Menu
        </button>
      `;
      return;
    }

    // Render items list
    body.innerHTML = `
      <div class="order-type-picker">
        <button class="type-pill ${summary.orderType === 'dine-in' ? 'is-active' : ''}" data-type="dine-in">
          ☕ Dine-in
        </button>
        <button class="type-pill ${summary.orderType === 'takeaway' ? 'is-active' : ''}" data-type="takeaway">
          🥡 Takeaway
        </button>
      </div>

      <div style="display: flex; flex-direction: column; gap: 10px;">
        ${summary.items.map(item => `
          <div class="drawer-line-item">
            <img src="${escapeHtml(item.image)}" class="drawer-item-img" alt="${escapeHtml(item.name)}">
            <div class="drawer-item-info">
              <div class="drawer-item-name">${escapeHtml(item.name)}</div>
              <div class="drawer-item-price">${formatMoney(item.price_paise * item.quantity)}</div>
            </div>
            <div class="drawer-qty-ctrl">
              <button class="drawer-qty-btn" data-action="decrease" data-slug="${item.slug}">−</button>
              <span class="drawer-item-count">${item.quantity}</span>
              <button class="drawer-qty-btn" data-action="increase" data-slug="${item.slug}">+</button>
            </div>
          </div>
        `).join('')}
      </div>

      <div class="promo-bar">
        <input type="text" id="promoCodeInput" class="promo-input" placeholder="Coupon (e.g. KAAPI10)" value="${escapeHtml(cartState.promoCode)}">
        <button class="promo-apply-btn" id="applyPromoBtn">Apply</button>
      </div>
      ${cartState.discountPercent > 0 ? `<div style="font-size: 0.8rem; color: #2ea44f; font-weight: 600;">✓ Code ${escapeHtml(cartState.promoCode)} applied (${cartState.discountPercent}% OFF)</div>` : ''}

      <div style="margin-top: 6px;">
        <input type="text" id="cartCustomerName" placeholder="Your name (for pickup counter)" style="width: 100%; padding: 10px 14px; border-radius: 10px; border: 1px solid var(--line); background: var(--cream); color: var(--ink); font-size: 0.9rem;" value="${escapeHtml(localStorage.getItem('marmalade_customer_name') || '')}">
      </div>
    `;

    // Render footer bill
    footer.innerHTML = `
      <div class="drawer-bill-row">
        <span>Items Subtotal (${summary.count})</span>
        <span>${formatMoney(summary.subtotal)}</span>
      </div>
      ${summary.discountAmount > 0 ? `
        <div class="drawer-bill-row" style="color: #2ea44f;">
          <span>Special Discount (${cartState.discountPercent}%)</span>
          <span>-${formatMoney(summary.discountAmount)}</span>
        </div>
      ` : ''}
      <div class="drawer-bill-row">
        <span>GST (5%)</span>
        <span>${formatMoney(summary.taxAmount)}</span>
      </div>
      <div class="drawer-bill-total">
        <span>Total Payable</span>
        <span>${formatMoney(summary.grandTotal)}</span>
      </div>
      <button class="drawer-checkout-btn" id="drawerCheckoutBtn">
        Place Order · ${formatMoney(summary.grandTotal)}
      </button>
    `;

    // Attach listeners
    body.querySelectorAll('.type-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        cartState.orderType = btn.dataset.type;
        saveCart();
      });
    });

    body.querySelectorAll('.drawer-qty-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const slug = btn.dataset.slug;
        const delta = btn.dataset.action === 'increase' ? 1 : -1;
        updateCartQty(slug, delta);
      });
    });

    const applyBtn = document.getElementById('applyPromoBtn');
    if (applyBtn) {
      applyBtn.addEventListener('click', () => {
        const code = (document.getElementById('promoCodeInput').value || '').trim().toUpperCase();
        if (code === 'KAAPI10' || code === 'MARMALADE' || code === 'BLR10') {
          cartState.discountPercent = 10;
          cartState.promoCode = code;
          playChime();
        } else if (code === '') {
          cartState.discountPercent = 0;
          cartState.promoCode = '';
        } else {
          alert('Invalid promo code. Try "KAAPI10" for 10% off!');
        }
        saveCart();
      });
    }

    const checkoutBtn = document.getElementById('drawerCheckoutBtn');
    if (checkoutBtn) {
      checkoutBtn.addEventListener('click', handleCartCheckout);
    }
  }

  /* Checkout process */
  async function handleCartCheckout() {
    const summary = getCartSummary();
    if (summary.items.length === 0) return;

    const nameInput = document.getElementById('cartCustomerName');
    const customerName = nameInput && nameInput.value.trim() ? nameInput.value.trim() : 'Indiranagar Guest';
    localStorage.setItem('marmalade_customer_name', customerName);

    const orderId = 'BLR-' + Math.floor(1000 + Math.random() * 9000);
    const orderRecord = {
      id: orderId,
      order_code: orderId,
      customer_name: customerName,
      customer_phone: '',
      order_type: summary.orderType,
      items: summary.items.map(i => ({
        id: i.slug,
        slug: i.slug,
        name: i.name,
        item_name: i.name,
        category: i.category,
        price_paise: i.price_paise,
        line_total_paise: i.price_paise * i.quantity,
        quantity: i.quantity
      })),
      subtotal_paise: summary.subtotal,
      tax_paise: summary.taxAmount,
      total_paise: summary.grandTotal,
      status: 'new',
      created_at: new Date().toISOString()
    };

    // Save locally
    try {
      const existing = JSON.parse(localStorage.getItem('marmalade_local_orders') || '[]');
      existing.unshift(orderRecord);
      localStorage.setItem('marmalade_local_orders', JSON.stringify(existing));
    } catch {}

    // Send to backend if server is up
    try {
      await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: customerName,
          order_type: summary.orderType,
          items: summary.items.map(i => ({ id: i.slug, quantity: i.quantity }))
        })
      });
    } catch {}

    notifyOrdersChanged();
    playOrderSuccess();

    // Clear cart
    cartState.items = [];
    saveCart();
    closeCartDrawer();

    // Show success modal
    const modal = document.getElementById('orderSuccessModal');
    if (modal) {
      document.getElementById('modalOrderHeadline').textContent = `Thank you, ${customerName}!`;
      document.getElementById('modalOrderCode').textContent = `#${orderId}`;
      document.getElementById('modalOrderSummary').textContent = `${summary.items.length} items (${summary.orderType}) · Total: ${formatMoney(summary.grandTotal)}`;
      modal.showModal();
    }
  }

  /* ---------- Nib AI Engine (Gemini Thinking + Smart Cafe Parser) ---------- */
  const GEMINI_KEY_STORAGE = 'marmalade_gemini_api_key';
  const GEMINI_THINKING_STORAGE = 'marmalade_gemini_thinking';
  const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen', 'gemini-3.8-flash'];
  let activeGeminiModel = GEMINI_MODELS[0];
  let geminiInteractionId = '';

  async function postGeminiInteraction(apiKey, payloadBase) {
    const orderedModels = [activeGeminiModel].concat(GEMINI_MODELS.filter(m => m !== activeGeminiModel));
    let lastError = null;
    for (let idx = 0; idx < orderedModels.length; idx++) {
      const modelName = orderedModels[idx];
      const reqBody = Object.assign({}, payloadBase, { model: modelName });
      if (idx > 0 && reqBody.previous_interaction_id) {
        delete reqBody.previous_interaction_id;
      }
      const resp = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify(reqBody)
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok) {
        activeGeminiModel = modelName;
        return { data, model: modelName };
      }
      const errCode = data?.error?.code || '';
      const errMsg = data?.error?.message || ('HTTP ' + resp.status);
      lastError = new Error(errMsg);
      if (resp.status === 401 || resp.status === 403 || errCode === 'unauthenticated' || errCode === 'permission_denied') {
        throw lastError;
      }
    }
    throw lastError || new Error('Gemini API request failed');
  }

  function getGeminiApiKey() {
    try { return (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim(); } catch { return ''; }
  }

  function setGeminiApiKey(key) {
    try {
      const clean = String(key || '').trim();
      if (clean) localStorage.setItem(GEMINI_KEY_STORAGE, clean);
      else localStorage.removeItem(GEMINI_KEY_STORAGE);
      geminiInteractionId = '';
    } catch {}
    refreshNibKeyIndicators();
  }

  function getThinkingLevel() {
    try {
      const v = localStorage.getItem(GEMINI_THINKING_STORAGE) || 'low';
      return ['minimal', 'low', 'medium', 'high'].includes(v) ? v : 'low';
    } catch { return 'low'; }
  }

  function setThinkingLevel(level) {
    try { localStorage.setItem(GEMINI_THINKING_STORAGE, level); } catch {}
  }

  function refreshNibKeyIndicators() {
    const hasKey = Boolean(getGeminiApiKey());
    const widgetStatus = document.getElementById('nibWidgetStatusText');
    if (widgetStatus) {
      widgetStatus.innerHTML = hasKey
        ? '<span class="pulse-dot"></span> Gemini Thinking Ready'
        : '<span class="pulse-dot"></span> Smart Cafe Mode';
    }
    const widgetKeyBtn = document.getElementById('nibWidgetKeyBtn');
    if (widgetKeyBtn) {
      widgetKeyBtn.textContent = hasKey ? '🔑 AI On' : '🔑 API Key';
    }
    window.dispatchEvent(new CustomEvent('marmalade-apikey-changed', { detail: { hasKey } }));
  }

  function ensureApiKeyModal() {
    if (document.getElementById('nibApiKeyModal')) return;

    const modal = document.createElement('dialog');
    modal.id = 'nibApiKeyModal';
    modal.className = 'order-modal';
    modal.innerHTML = `
      <div class="order-modal__content" style="text-align: left; padding: 28px 26px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
          <p class="eyebrow" style="margin: 0;"><span class="spark">✳</span> AI Thinking Settings</p>
          <button type="button" id="closeApiKeyModalX" aria-label="Close" style="background: none; border: none; color: var(--ink-soft); font-size: 1.2rem; cursor: pointer;">✕</button>
        </div>
        <h3 style="font-size: 1.55rem; margin-bottom: 8px;">Connect Gemini API Key</h3>
        <p style="font-size: 0.88rem; color: var(--ink-soft); line-height: 1.5; margin-bottom: 16px;">
          Paste your <strong>Google AI Studio / Gemini</strong> key to enable AI reasoning &amp; thinking. Keys stay saved privately in your browser (never uploaded to GitHub) and persist across sessions.
        </p>

        <label style="display: block; font-size: 0.78rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 6px; color: var(--ink-soft);">
          Gemini API Key
        </label>
        <div style="display: flex; gap: 8px; margin-bottom: 12px;">
          <input type="password" id="nibApiKeyInput" placeholder="AIza... or AQ..." autocomplete="off" style="flex: 1; padding: 10px 14px; border-radius: 10px; border: 1px solid var(--line-strong); background: var(--cream); color: var(--ink); font-size: 0.92rem;">
          <button type="button" id="toggleApiKeyVis" class="btn btn--outline btn--small" style="padding: 8px 12px;">Show</button>
        </div>

        <label style="display: block; font-size: 0.78rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 6px; color: var(--ink-soft);">
          Thinking Depth
        </label>
        <select id="nibThinkingSelect" style="width: 100%; padding: 10px 14px; border-radius: 10px; border: 1px solid var(--line-strong); background: var(--cream); color: var(--ink); font-size: 0.9rem; margin-bottom: 14px;">
          <option value="minimal">Minimal — Instant replies</option>
          <option value="low">Low — Balanced thinking (Recommended)</option>
          <option value="medium">Medium — Deeper reasoning</option>
        </select>

        <div id="nibApiKeyStatus" style="font-size: 0.84rem; margin-bottom: 14px; min-height: 20px;"></div>

        <div style="display: flex; flex-wrap: wrap; gap: 8px; justify-content: space-between; align-items: center;">
          <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" class="text-link text-link--small">Get free key in AI Studio ↗</a>
          <div style="display: flex; gap: 8px;">
            <button type="button" id="removeApiKeyBtn" class="btn btn--outline btn--small">Clear</button>
            <button type="button" id="saveApiKeyBtn" class="btn btn--primary btn--small">Verify &amp; Save</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const input = document.getElementById('nibApiKeyInput');
    const select = document.getElementById('nibThinkingSelect');
    const status = document.getElementById('nibApiKeyStatus');
    const saveBtn = document.getElementById('saveApiKeyBtn');

    document.getElementById('closeApiKeyModalX').addEventListener('click', () => modal.close());
    document.getElementById('toggleApiKeyVis').addEventListener('click', function () {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      this.textContent = show ? 'Hide' : 'Show';
    });

    document.getElementById('removeApiKeyBtn').addEventListener('click', () => {
      input.value = '';
      setGeminiApiKey('');
      status.innerHTML = '<span style="color: var(--ink-soft);">API key removed. Using Smart Cafe Mode.</span>';
    });

    saveBtn.addEventListener('click', async () => {
      const key = input.value.trim();
      setThinkingLevel(select.value);
      if (!key) {
        setGeminiApiKey('');
        status.innerHTML = '<span style="color: #b45309;">Please paste a valid Gemini API key (starts with AIza...) or click Clear.</span>';
        return;
      }
      saveBtn.disabled = true;
      saveBtn.textContent = 'Verifying…';
      status.innerHTML = '<span style="color: var(--ink-soft);">Checking connection with Gemini AI…</span>';
      try {
        const res = await postGeminiInteraction(key, {
          input: 'Reply with OK.',
          store: false,
          generation_config: { max_output_tokens: 16, thinking_level: 'minimal' }
        });
        setGeminiApiKey(key);
        status.innerHTML = '<span style="color: #2ea44f; font-weight: 700;">✓ Connected (' + escapeHtml(res.model) + ')! Saved permanently in your browser.</span>';
        playChime();
        setTimeout(() => modal.close(), 900);
      } catch (err) {
        status.innerHTML = '<span style="color: #c74b22; font-weight: 600;">Could not verify key: ' + escapeHtml(err.message) + '</span>';
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Verify & Save';
      }
    });
  }

  function openApiKeyModal() {
    ensureApiKeyModal();
    const modal = document.getElementById('nibApiKeyModal');
    const input = document.getElementById('nibApiKeyInput');
    const select = document.getElementById('nibThinkingSelect');
    const status = document.getElementById('nibApiKeyStatus');
    input.value = getGeminiApiKey();
    input.type = 'password';
    document.getElementById('toggleApiKeyVis').textContent = 'Show';
    select.value = getThinkingLevel();
    status.innerHTML = getGeminiApiKey()
      ? '<span style="color: #2ea44f; font-weight: 600;">✓ Active key saved in this browser</span>'
      : '';
    modal.showModal();
  }

  function getRealSavedOrders() {
    const seedSignatures = {
      'BLR-2024': 'Aarav N.|69300',
      'BLR-2023': 'Priya M.|51450',
      'BLR-2022': 'Rohan D.|75600'
    };
    try {
      const raw = JSON.parse(localStorage.getItem('marmalade_local_orders') || '[]');
      return raw.filter(o => seedSignatures[o.id] !== (o.customer_name + '|' + o.total_paise));
    } catch { return []; }
  }

  const MENU_ALIASES = {
    'chikmagalur-jaggery-latte': ['jaggery latte', 'chikmagalur latte', 'chikmagalur', 'palm jaggery', 'latte'],
    'filter-cortado': ['filter cortado', 'south indian filter', 'cortado', 'filter kaapi', 'filter coffee', 'kaapi', 'decoction'],
    'iced-kaapi-cloud': ['iced kaapi cloud', 'iced kaapi', 'kaapi cloud', 'cold coffee', 'iced coffee'],
    'kesar-masala-chai': ['kesar masala chai', 'masala chai', 'kesar chai', 'chai', 'tea', 'saffron'],
    'cardamom-matcha-latte': ['cardamom matcha', 'matcha latte', 'matcha', 'oat milk'],
    'iced-cocoa-jaggery': ['iced dark cocoa', 'iced cocoa', 'dark cocoa', 'cocoa', 'chocolate'],
    'elaichi-cardamom-bun': ['elaichi cardamom bun', 'elaichi bun', 'cardamom bun', 'elaichi', 'bun', 'buns'],
    'ghee-banana-bread': ['ghee-roast banana bread', 'banana bread', 'banana', 'ghee bread', 'walnut'],
    'gondhoraj-lemon-loaf': ['gondhoraj lemon loaf', 'lemon loaf', 'gondhoraj', 'lemon cake', 'loaf', 'lemon'],
    'chilli-avocado-toast': ['chilli-egg avocado toast', 'avocado toast', 'avo toast', 'avocado', 'chilli toast', 'egg toast', 'sourdough'],
    'bombay-grilled-cheese': ['bombay masala grilled cheese', 'grilled cheese', 'bombay cheese', 'cheese toastie', 'sandwich', 'pudina', 'cheese'],
    'harvest-green-bowl': ['indiranagar harvest bowl', 'harvest bowl', 'green bowl', 'salad', 'bowl', 'chickpeas', 'sweet potato']
  };

  function parseNumberWord(word) {
    const map = { a: 1, an: 1, one: 1, two: 2, couple: 2, double: 2, three: 3, four: 4, five: 5, six: 6 };
    if (/^\d+$/.test(word)) return Math.max(1, Math.min(20, parseInt(word, 10)));
    return map[word.toLowerCase()] || null;
  }

  function extractMenuMatches(text, menu) {
    const segments = String(text || '').toLowerCase().split(/[,&+]|\band\b|\bwith\b/i).map(s => s.trim()).filter(Boolean);
    const matches = [];
    for (const seg of segments) {
      let bestItem = null;
      let bestLen = 0;
      for (const item of menu) {
        const aliases = [item.name.toLowerCase(), item.slug.replaceAll('-', ' ')].concat(MENU_ALIASES[item.slug] || []);
        for (const alias of aliases) {
          const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const re = new RegExp('\\b' + escaped + 's?\\b', 'i');
          if (re.test(seg) && alias.length > bestLen) {
            bestLen = alias.length;
            bestItem = item;
          }
        }
      }
      if (bestItem) {
        let qty = 1;
        const qtyMatch = seg.match(/\b(\d+|one|two|three|four|five|six|couple|double|a|an)\b/i);
        if (qtyMatch) {
          const parsed = parseNumberWord(qtyMatch[1]);
          if (parsed) qty = parsed;
        }
        const existing = matches.find(m => m.item.slug === bestItem.slug);
        if (existing) existing.quantity = Math.min(20, existing.quantity + qty);
        else matches.push({ item: bestItem, quantity: qty });
      }
    }
    return matches;
  }

  function smartLocalBarista(message, context) {
    const text = String(message || '').trim();
    const lower = text.toLowerCase();
    const menu = (context && context.menu && context.menu.length) ? context.menu : (window.MARMALADE_MENU || []);
    const cartLines = (context && Array.isArray(context.cartItems)) ? context.cartItems : [];
    const orders = getRealSavedOrders();

    const makeSuggestions = (items) => (items || []).slice(0, 3);
    const formatCartText = () => {
      if (!cartLines.length) return 'Your tray is currently empty. Tell me any drink or bake to add!';
      let sub = 0;
      let count = 0;
      const lines = cartLines.map(l => {
        const q = Number(l.quantity) || 1;
        const p = Number(l.price_paise) || 0;
        sub += p * q;
        count += q;
        return q + ' × ' + l.name + ' (' + formatMoney(p * q) + ')';
      });
      const tax = Math.round(sub * 0.05);
      return 'In your tray (' + count + ' item' + (count === 1 ? '' : 's') + '): ' + lines.join(', ') + '. Total incl. 5% GST: ' + formatMoney(sub + tax) + '.';
    };

    let orderType = '';
    if (/\b(takeaway|take away|parcel|to go|pickup)\b/i.test(lower)) orderType = 'takeaway';
    else if (/\b(dine[\s-]?in|eat here|table)\b/i.test(lower)) orderType = 'dine-in';

    // 1. Place order
    if (/\b(place|confirm|submit|checkout|finish|send)\b.*\b(order|tray|cart|it)\b|^checkout$|^place order$|^place my order$/i.test(lower)) {
      if (!cartLines.length) {
        return {
          action: 'chat',
          items: [],
          order_type: orderType,
          suggest_items: menu.slice(0, 3),
          reply: 'Your tray is empty right now! Add something from our menu first — like a Chikmagalur Jaggery Latte or Elaichi Cardamom Bun.'
        };
      }
      return {
        action: 'place_order',
        items: [],
        order_type: orderType,
        suggest_items: [],
        reply: 'Sending your order straight to the kitchen!'
      };
    }

    // 2. Clear tray
    if (/\b(clear|empty|reset|delete all|remove all)\b/i.test(lower)) {
      return {
        action: 'clear',
        items: [],
        order_type: orderType,
        suggest_items: menu.slice(0, 3),
        reply: cartLines.length ? 'Cleared your tray — fresh slate! What would you like to start with?' : 'Your tray is already empty!'
      };
    }

    // 3. Remove specific item(s)
    const matchedItems = extractMenuMatches(text, menu);
    if (/\b(remove|delete|take off|drop|minus)\b/i.test(lower)) {
      if (!cartLines.length) {
        return { action: 'chat', items: [], order_type: orderType, suggest_items: [], reply: 'Your tray is already empty right now.' };
      }
      if (!matchedItems.length) {
        return { action: 'chat', items: [], order_type: orderType, suggest_items: [], reply: 'Which item should I take off? ' + formatCartText() };
      }
      const inCart = matchedItems.filter(m => cartLines.some(c => c.slug === m.item.slug));
      if (!inCart.length) {
        return { action: 'chat', items: [], order_type: orderType, suggest_items: [], reply: "I didn't see that in your tray. " + formatCartText() };
      }
      return {
        action: 'remove',
        items: inCart.map(m => ({ slug: m.item.slug, quantity: m.quantity })),
        order_type: orderType,
        suggest_items: [],
        reply: 'Removed ' + inCart.map(m => m.item.name).join(' and ') + ' from your tray.'
      };
    }

    // 4. Track / order status
    if (/\b(track|status|where is my|my order|recent order|orders)\b|\b(BLR|MM)-\d+\b/i.test(lower)) {
      const codeMatch = text.match(/\b(BLR-\d+|MM-\d+)\b/i);
      const found = codeMatch
        ? orders.find(o => String(o.order_code || o.id).toUpperCase() === codeMatch[1].toUpperCase())
        : orders[0];
      if (!found) {
        return {
          action: 'chat',
          items: [],
          order_type: orderType,
          suggest_items: menu.slice(0, 3),
          reply: 'You have not placed an order yet in this browser. Tell me what you would like to order and I will build your tray!'
        };
      }
      const st = statusLabels[found.status] || found.status;
      return {
        action: 'check_status',
        items: [],
        order_type: orderType,
        order: found,
        suggest_items: [],
        reply: 'Order #' + (found.order_code || found.id) + ' is currently "' + st + '" (' + (found.order_type || 'dine-in') + ' for ' + (found.customer_name || 'Guest') + ', ' + formatMoney(found.total_paise) + ').'
      };
    }

    // 5. Show tray / bill
    if (/\b(what'?s in|show|view|check)\b.*\b(tray|cart|bag|bill)\b|\b(my tray|my cart|my bill|total)\b/i.test(lower)) {
      return {
        action: 'show_tray',
        items: [],
        order_type: orderType,
        suggest_items: cartLines.length ? [] : menu.slice(0, 3),
        reply: formatCartText()
      };
    }

    // 6. Price / Ingredients question on matched items (DO NOT auto-add!)
    if (matchedItems.length && /\b(how much|price|cost|what'?s in|what is in|ingredients|describe|tell me about|strong|spicy|sweet|vegan|contain)\b/i.test(lower)) {
      const details = matchedItems.map(m => {
        const it = m.item;
        return it.emoji + ' ' + it.name + ' (' + formatMoney(it.price_paise) + '): ' + it.description + (it.tasting_notes ? ' Notes: ' + it.tasting_notes + '.' : '');
      }).join('\n');
      return {
        action: 'chat',
        items: [],
        order_type: orderType,
        suggest_items: makeSuggestions(matchedItems.map(m => m.item)),
        reply: details
      };
    }

    // 7. Add items to tray
    if (matchedItems.length) {
      const addedStr = matchedItems.map(m => m.quantity + ' × ' + m.item.name).join(' and ');
      const pairings = menu.filter(m => !matchedItems.some(a => a.item.slug === m.slug) && m.badge).slice(0, 2);
      return {
        action: 'add',
        items: matchedItems.map(m => ({ slug: m.item.slug, quantity: m.quantity })),
        order_type: orderType,
        suggest_items: pairings,
        reply: 'Added ' + addedStr + ' to your tray!' + (orderType ? ' Switched to ' + orderType + '.' : '') + ' Anything else, or ready to place your order?'
      };
    }

    // 8. Category / Tag / Recommendation browsing
    if (/\b(bestseller|popular|favourite|favorite|best|recommend|what'?s good|good today|pair|suggest)\b/i.test(lower)) {
      const picks = menu.filter(m => m.badge === 'most loved' || m.badge === 'chef pick').slice(0, 3);
      return {
        action: 'chat',
        items: [],
        order_type: orderType,
        suggest_items: picks,
        reply: 'Indiranagar regulars love our ' + picks.map(p => p.name + ' (' + formatMoney(p.price_paise) + ')').join(', ') + '. Tap any pill below to add it!'
      };
    }
    if (/\b(menu|everything|all items|what do you have|serve)\b/i.test(lower)) {
      return {
        action: 'chat',
        items: [],
        order_type: orderType,
        suggest_items: menu.slice(0, 4),
        reply: 'We have 12 freshly made items across Coffee (₹190–₹240), Chai & Coolers (₹150–₹280), Bakery (₹180–₹210), and All-day Plates (₹340–₹380). Tell me what category or item sounds good!'
      };
    }
    if (/\b(coffee|espresso|caffeine|hot drink)\b/i.test(lower)) {
      const coffees = menu.filter(m => m.category === 'Coffee');
      return { action: 'chat', items: [], order_type: orderType, suggest_items: coffees, reply: 'Our estate coffees: ' + coffees.map(c => c.name + ' (' + formatMoney(c.price_paise) + ')').join(', ') + '.' };
    }
    if (/\b(cold|iced|cooler|refreshing)\b/i.test(lower)) {
      const cold = menu.filter(m => m.slug.includes('iced') || m.slug.includes('matcha'));
      return { action: 'chat', items: [], order_type: orderType, suggest_items: cold, reply: 'Chilled sips: ' + cold.map(c => c.name + ' (' + formatMoney(c.price_paise) + ')').join(', ') + '.' };
    }
    if (/\b(bakery|bake|sweet|pastry|dessert|cake|bread)\b/i.test(lower)) {
      const bakes = menu.filter(m => m.category === 'Bakery');
      return { action: 'chat', items: [], order_type: orderType, suggest_items: bakes, reply: 'Fresh from the oven: ' + bakes.map(c => c.name + ' (' + formatMoney(c.price_paise) + ')').join(', ') + '.' };
    }
    if (/\b(food|eat|hungry|breakfast|lunch|brunch|all-day|savoury|savory|toast|veg|vegan)\b/i.test(lower)) {
      const plates = menu.filter(m => m.category === 'All-day');
      return { action: 'chat', items: [], order_type: orderType, suggest_items: plates, reply: 'All-day warm plates: ' + plates.map(c => c.name + ' (' + formatMoney(c.price_paise) + ')').join(', ') + '.' };
    }

    // 9. Cafe Info / Coupons / Order Type switch
    if (orderType) {
      return { action: 'chat', items: [], order_type: orderType, suggest_items: [], reply: 'Got it — switched your order mode to ' + orderType + '!' };
    }
    if (/\b(coupon|promo|discount|offer|code)\b/i.test(lower)) {
      return { action: 'chat', items: [], order_type: '', suggest_items: [], reply: 'Use promo code KAAPI10 inside your Tray Drawer for 10% off your order!' };
    }
    if (/\b(hour|hours|open|close|timing|time)\b/i.test(lower)) {
      return { action: 'chat', items: [], order_type: '', suggest_items: [], reply: 'We are open every day from 8:00 AM to 9:00 PM (last kitchen orders at 8:30 PM) at 14 Gulmohar Lane, Indiranagar.' };
    }
    if (/\b(where|address|location|find|map|phone|call|email|contact)\b/i.test(lower)) {
      return { action: 'chat', items: [], order_type: '', suggest_items: [], reply: 'Find us at 14 Gulmohar Lane, Indiranagar, Bengaluru 560038 (opposite Indiranagar Park). Call +91 80 4123 2021 or email hello@marmalade.in.' };
    }
    if (/^(hi|hello|hey|namaste|namaskara|good morning|good evening|good afternoon|yo|sup)\b/i.test(lower)) {
      return { action: 'chat', items: [], order_type: '', suggest_items: menu.slice(0, 3), reply: 'Namaskara! Welcome to Marmalade Bengaluru. Tell me what you are craving (like "2 filter cortados and a banana bread") or ask for recommendations!' };
    }
    if (/\b(thank|thanks|thx|awesome|cool|great|nice)\b/i.test(lower)) {
      return { action: 'chat', items: [], order_type: '', suggest_items: [], reply: 'Always a pleasure! Let me know if you want to add anything else or place your order.' };
    }

    // 10. Honest unrecognized fallback (never gives random canned answers)
    return {
      action: 'chat',
      items: [],
      order_type: '',
      suggest_items: [],
      needApiKeyHint: true,
      reply: "I didn't match a menu item or order command in \"" + text + "\". Try e.g. \"add 2 filter cortados\", \"price of banana bread\", or \"show menu\" — or tap 🔑 API Key to connect Gemini AI thinking for open-ended conversation."
    };
  }

  async function callGeminiThinking(message, context) {
    const apiKey = getGeminiApiKey();
    if (!apiKey) throw new Error('NO_API_KEY');

    const menu = (context && context.menu && context.menu.length) ? context.menu : (window.MARMALADE_MENU || []);
    const cartLines = (context && Array.isArray(context.cartItems)) ? context.cartItems : [];
    const orders = getRealSavedOrders();

    const menuText = menu.map(m => `- ${m.slug} | ${m.name} | ${m.category} | ${formatMoney(m.price_paise)} — ${m.description}${m.tasting_notes ? ' (Notes: ' + m.tasting_notes + ')' : ''}`).join('\n');
    const cartText = cartLines.length
      ? cartLines.map(c => `- ${c.quantity} × ${c.name} (${c.slug}) = ${formatMoney(c.price_paise * c.quantity)}`).join('\n')
      : 'Empty tray.';
    const orderText = orders.length
      ? orders.slice(0, 3).map(o => `${o.order_code || o.id}: ${o.status} (${o.order_type}, ${formatMoney(o.total_paise)})`).join('; ')
      : 'No orders placed yet in this browser.';

    const systemInstruction = `You are Nib, the warm, witty, genuinely helpful AI cafe concierge at Marmalade Cafe, 14 Gulmohar Lane, Indiranagar, Bengaluru 560038.
Open daily 8am–9pm (last kitchen orders 8:30pm). Phone: +91 80 4123 2021. Currency: ₹ INR, 5% GST applies. Promo code KAAPI10 gives 10% off in the Tray Drawer.

Menu (ONLY use exact slugs listed below):
${menuText}

Customer's Current Tray (${context && context.orderType ? context.orderType : 'dine-in'}):
${cartText}

Recent Orders in this browser:
${orderText}

Choose EXACTLY ONE action:
- "add": add specific menu items to tray (put exact {slug, quantity} in items).
- "remove": remove items from tray.
- "clear": empty the tray.
- "place_order": ONLY when user explicitly says to place/checkout/submit the order right now.
- "check_status": user asks to track or check their order status.
- "show_tray": user asks what is currently in their tray.
- "chat": answer questions, converse naturally, recommend pairings, or explain menu items.

Always keep reply concise (1-4 friendly sentences), accurate to the live menu and tray above, never invent menu items or prices.`;

    const body = {
      system_instruction: systemInstruction,
      input: message,
      generation_config: {
        thinking_level: getThinkingLevel()
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['chat', 'add', 'remove', 'clear', 'place_order', 'check_status', 'show_tray'] },
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  slug: { type: 'string' },
                  quantity: { type: 'integer' }
                },
                required: ['slug', 'quantity']
              }
            },
            order_type: { type: 'string', enum: ['', 'dine-in', 'takeaway'] },
            customer_name: { type: 'string' },
            note: { type: 'string' },
            suggest_slugs: { type: 'array', items: { type: 'string' } },
            reply: { type: 'string' }
          },
          required: ['action', 'items', 'order_type', 'customer_name', 'note', 'suggest_slugs', 'reply']
        }
      }
    };
    if (geminiInteractionId) {
      body.previous_interaction_id = geminiInteractionId;
    }

    let data;
    try {
      const res = await postGeminiInteraction(apiKey, body);
      data = res.data;
    } catch (err) {
      if (geminiInteractionId) {
        geminiInteractionId = '';
        delete body.previous_interaction_id;
        const retry = await postGeminiInteraction(apiKey, body);
        data = retry.data;
      } else {
        throw err;
      }
    }
    if (data.id) geminiInteractionId = data.id;

    let thoughtSummary = '';
    let outputText = '';
    if (Array.isArray(data.steps)) {
      for (const step of data.steps) {
        if (step.type === 'thought' && Array.isArray(step.summary)) {
          thoughtSummary += step.summary.filter(c => c.type === 'text' && c.text).map(c => c.text).join('\n');
        } else if (step.type === 'model_output' && Array.isArray(step.content)) {
          outputText += step.content.filter(c => c.type === 'text' && c.text).map(c => c.text).join('');
        }
      }
    }

    const cleanJson = outputText.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleanJson || '{}');
    const resolvedItems = (Array.isArray(parsed.items) ? parsed.items : [])
      .map(entry => {
        const found = menu.find(m => m.slug === entry.slug);
        return found ? { slug: found.slug, item: found, quantity: Math.max(1, Math.min(20, Number(entry.quantity) || 1)) } : null;
      })
      .filter(Boolean);

    const suggestItems = (Array.isArray(parsed.suggest_slugs) ? parsed.suggest_slugs : [])
      .map(slug => menu.find(m => m.slug === slug))
      .filter(Boolean)
      .slice(0, 3);

    return {
      action: parsed.action || 'chat',
      items: resolvedItems,
      order_type: parsed.order_type || '',
      customer_name: parsed.customer_name || '',
      note: parsed.note || '',
      suggest_items: suggestItems,
      reply: parsed.reply || 'Here to help! What sounds good?',
      thought: thoughtSummary.trim(),
      poweredBy: 'gemini'
    };
  }

  async function askNib(message, context) {
    if (getGeminiApiKey()) {
      try {
        return await callGeminiThinking(message, context);
      } catch (err) {
        const localFallback = smartLocalBarista(message, context);
        localFallback.warning = 'Gemini API error (' + err.message + ') — handled locally.';
        return localFallback;
      }
    }
    return smartLocalBarista(message, context);
  }

  /* ---------- Floating Nib AI Concierge Widget ---------- */
  function ensureNibWidget() {
    if (document.body.classList.contains('page-chat')) return;
    if (document.getElementById('floatingNibWidget')) return;

    const btn = document.createElement('div');
    btn.id = 'floatingNibBtn';
    btn.className = 'floating-nib-btn';
    btn.innerHTML = `
      <span class="nib-avatar-mini">☕</span>
      <span>Chat with Nib</span>
    `;
    btn.addEventListener('click', toggleNibWidget);
    document.body.appendChild(btn);

    const hasKey = Boolean(getGeminiApiKey());
    const widget = document.createElement('div');
    widget.id = 'floatingNibWidget';
    widget.className = 'floating-nib-widget';
    widget.innerHTML = `
      <div class="nib-widget__header">
        <div class="nib-widget__brand">
          <span class="nib-avatar-mini">☕</span>
          <div>
            <div style="font-weight: 700; font-size: 0.95rem;">Nib · AI Barista</div>
            <div class="nib-widget__status" id="nibWidgetStatusText"><span class="pulse-dot"></span> ${hasKey ? 'Gemini Thinking Ready' : 'Smart Cafe Mode'}</div>
          </div>
        </div>
        <div style="display: flex; align-items: center; gap: 8px;">
          <button type="button" id="nibWidgetKeyBtn" title="Connect Gemini API Key" style="background: var(--paper); border: 1px solid var(--line); color: var(--ink); font-size: 0.72rem; font-weight: 700; padding: 4px 8px; border-radius: 999px; cursor: pointer;">${hasKey ? '🔑 AI On' : '🔑 API Key'}</button>
          <a href="chat.html" title="Open full chat screen" style="color: var(--ink-soft); font-size: 1.1rem; padding: 4px;">↗</a>
          <button id="closeNibWidgetBtn" style="background: none; border: none; color: var(--ink); font-size: 1.1rem; cursor: pointer;">✕</button>
        </div>
      </div>

      <div class="nib-widget__chatlog" id="nibWidgetChatLog">
        <div class="nib-bubble nib-bubble--bot">
          Namaskara! I'm Nib, your cafe concierge at Marmalade Indiranagar. Tell me what to add, ask prices, or tap <strong>🔑 API Key</strong> to enable full Gemini Thinking!
          <div class="nib-bubble-actions">
            <button class="nib-quick-pill" data-prompt="What are your bestsellers?">🔥 Bestsellers</button>
            <button class="nib-quick-pill" data-prompt="Show me the menu">📋 Menu</button>
            <button class="nib-quick-pill" data-prompt="Add 1 Filter Cortado and 1 Elaichi Bun">✨ Kaapi + Bun</button>
          </div>
        </div>
      </div>

      <div class="nib-widget__suggestions">
        <button class="nib-suggest-chip" data-prompt="Price of Ghee-Roast Banana Bread?">🍌 Banana Bread</button>
        <button class="nib-suggest-chip" data-prompt="What coffees do you have?">☕ Coffees</button>
        <button class="nib-suggest-chip" data-prompt="What's in my tray?">🧺 My Tray</button>
        <button class="nib-suggest-chip" data-prompt="Where is my order?">📦 Track Order</button>
      </div>

      <form class="nib-widget__input" id="nibWidgetForm">
        <input type="text" id="nibWidgetInput" class="nib-widget__field" placeholder="Ask Nib anything or order..." autocomplete="off">
        <button type="submit" class="nib-widget__send" aria-label="Send message">
          <svg class="icon"><use href="#i-arrow"/></svg>
        </button>
      </form>
    `;
    document.body.appendChild(widget);

    document.getElementById('closeNibWidgetBtn').addEventListener('click', toggleNibWidget);
    document.getElementById('nibWidgetKeyBtn').addEventListener('click', openApiKeyModal);

    const form = document.getElementById('nibWidgetForm');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      const input = document.getElementById('nibWidgetInput');
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      sendNibMessage(text);
    });

    widget.addEventListener('click', function (e) {
      const chip = e.target.closest('[data-prompt]');
      if (chip) {
        sendNibMessage(chip.dataset.prompt);
      }
      const addBtn = e.target.closest('[data-add-slug]');
      if (addBtn) {
        addToCart(addBtn.dataset.addSlug, 1);
      }
      const keyTrigger = e.target.closest('[data-open-apikey]');
      if (keyTrigger) {
        openApiKeyModal();
      }
    });
  }

  function toggleNibWidget() {
    ensureNibWidget();
    const widget = document.getElementById('floatingNibWidget');
    if (widget) widget.classList.toggle('is-open');
  }

  async function sendNibMessage(text) {
    const chatLog = document.getElementById('nibWidgetChatLog');
    if (!chatLog) return;

    const userDiv = document.createElement('div');
    userDiv.className = 'nib-bubble nib-bubble--user';
    userDiv.textContent = text;
    chatLog.appendChild(userDiv);
    chatLog.scrollTop = chatLog.scrollHeight;

    const typing = document.createElement('div');
    typing.className = 'nib-bubble nib-bubble--bot';
    typing.innerHTML = getGeminiApiKey() ? '<em>Thinking…</em>' : '<em>Checking the counter…</em>';
    chatLog.appendChild(typing);
    chatLog.scrollTop = chatLog.scrollHeight;

    try {
      const result = await askNib(text, {
        menu: window.MARMALADE_MENU || [],
        cartItems: cartState.items,
        orderType: cartState.orderType
      });
      typing.remove();

      if (result.order_type === 'dine-in' || result.order_type === 'takeaway') {
        cartState.orderType = result.order_type;
        saveCart();
      }

      if (result.action === 'add' && Array.isArray(result.items)) {
        result.items.forEach(entry => addToCartSilent(entry.slug, entry.quantity));
        saveCart();
        playChime();
      } else if (result.action === 'remove' && Array.isArray(result.items)) {
        result.items.forEach(entry => updateCartQty(entry.slug, -(entry.quantity || 1)));
      } else if (result.action === 'clear') {
        cartState.items = [];
        saveCart();
      } else if (result.action === 'place_order' && cartState.items.length) {
        await handleCartCheckout();
      }

      const botDiv = document.createElement('div');
      botDiv.className = 'nib-bubble nib-bubble--bot';

      let html = '';
      if (result.thought) {
        html += `<details style="margin-bottom: 6px; font-size: 0.78rem; color: var(--ink-soft);"><summary style="cursor: pointer; font-weight: 600;">💭 Thinking</summary><div style="margin-top: 4px; padding-left: 8px; border-left: 2px solid var(--orange-soft);">${escapeHtml(result.thought)}</div></details>`;
      }
      if (result.warning) {
        html += `<div style="font-size: 0.75rem; color: #b45309; margin-bottom: 4px;">⚠ ${escapeHtml(result.warning)}</div>`;
      }
      html += escapeHtml(result.reply).replace(/\n/g, '<br>');

      if (result.suggest_items && result.suggest_items.length) {
        html += '<div class="nib-bubble-actions">' +
          result.suggest_items.map(it => `<button class="nib-quick-pill" data-add-slug="${escapeHtml(it.slug)}">+ ${escapeHtml(it.name)} (${formatMoney(it.price_paise)})</button>`).join('') +
        '</div>';
      }
      if (result.needApiKeyHint) {
        html += '<div class="nib-bubble-actions"><button class="nib-quick-pill" data-open-apikey="1">🔑 Connect Gemini API Key</button></div>';
      }

      botDiv.innerHTML = html;
      chatLog.appendChild(botDiv);
      chatLog.scrollTop = chatLog.scrollHeight;
      playTone(587.33, 'sine', 0.15);
    } catch (err) {
      typing.remove();
      const errDiv = document.createElement('div');
      errDiv.className = 'nib-bubble nib-bubble--bot';
      errDiv.textContent = 'Sorry, something hiccuped: ' + (err && err.message ? err.message : 'please try again.');
      chatLog.appendChild(errDiv);
      chatLog.scrollTop = chatLog.scrollHeight;
    }
  }

  function addToCartSilent(slug, qty = 1) {
    const menu = window.MARMALADE_MENU || [];
    const item = menu.find(m => m.slug === slug);
    if (!item) return;
    const existing = cartState.items.find(i => i.slug === slug);
    if (existing) {
      existing.quantity = Math.min(20, (existing.quantity || 1) + qty);
    } else {
      cartState.items.push({
        id: item.slug,
        slug: item.slug,
        name: item.name,
        price_paise: item.price_paise,
        image: item.image,
        category: item.category,
        quantity: qty
      });
    }
  }

  /* ---------- Nav Theme & Sound Toggles Injection ---------- */
  function injectNavControls() {
    const navActions = document.querySelector('.nav-actions');
    if (!navActions || navActions.querySelector('.nav-toggles')) return;

    const toggles = document.createElement('div');
    toggles.className = 'nav-toggles';
    toggles.innerHTML = `
      <button class="sound-toggle-btn" id="soundToggleBtn" aria-label="Toggle sound FX" title="${soundEnabled ? 'Mute sound' : 'Enable sound'}">
        ${soundEnabled ? '🔔' : '🔕'}
      </button>
      <button class="theme-toggle-btn" id="themeToggleBtn" aria-label="Toggle theme">
        ${document.documentElement.getAttribute('data-theme') === 'dark' ? '☀️' : '🌙'}
      </button>
    `;

    navActions.prepend(toggles);

    document.getElementById('soundToggleBtn').addEventListener('click', function () {
      soundEnabled = !soundEnabled;
      localStorage.setItem('marmalade_sound', String(soundEnabled));
      this.textContent = soundEnabled ? '🔔' : '🔕';
      this.setAttribute('title', soundEnabled ? 'Mute sound' : 'Enable sound');
      if (soundEnabled) playChime();
    });

    document.getElementById('themeToggleBtn').addEventListener('click', function () {
      const current = document.documentElement.getAttribute('data-theme') || 'light';
      applyTheme(current === 'dark' ? 'light' : 'dark');
      playTone(440, 'sine', 0.1);
    });
  }

  /* ---------- Mobile Navigation ---------- */
  const menuToggle = document.getElementById('menuToggle');
  const mobileNav = document.getElementById('mobileNav');
  if (menuToggle && mobileNav) {
    menuToggle.addEventListener('click', function () {
      const open = mobileNav.classList.toggle('is-open');
      menuToggle.setAttribute('aria-expanded', String(open));
    });

    mobileNav.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () {
        mobileNav.classList.remove('is-open');
        menuToggle.setAttribute('aria-expanded', 'false');
      });
    });
  }

  /* Header shadow on scroll */
  const header = document.getElementById('siteHeader');
  function onScroll() {
    if (header) header.classList.toggle('is-scrolled', window.scrollY > 10);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* Gentle reveal */
  const revealItems = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && revealItems.length) {
    const observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    revealItems.forEach(function (item) { observer.observe(item); });
  } else {
    revealItems.forEach(function (item) { item.classList.add('is-visible'); });
  }

  /* ---------- Landing Page Menu + Search & Steam Visuals ---------- */
  const menuGrid = document.getElementById('menuGrid');
  if (menuGrid) {
    let activeCategory = 'All';
    let searchQuery = '';
    let menuList = Array.isArray(window.MARMALADE_MENU) ? window.MARMALADE_MENU.slice() : [];

    // Inject search bar above menuGrid if not already present
    const menuSection = document.querySelector('.menu-section .container');
    const existingToolbar = document.getElementById('menuSearchToolbar');
    if (menuSection && !existingToolbar) {
      const toolbar = document.createElement('div');
      toolbar.id = 'menuSearchToolbar';
      toolbar.className = 'menu-search-toolbar reveal';
      toolbar.innerHTML = `
        <div class="menu-search-box">
          <span class="menu-search-icon">🔍</span>
          <input type="search" id="menuSearchInput" class="menu-search-input" placeholder="Search Chikmagalur roasts, cardamom buns, grilled cheese...">
          <button class="menu-search-clear" id="menuSearchClear" aria-label="Clear search">✕</button>
        </div>
      `;
      const filter = document.getElementById('menuFilter');
      if (filter) {
        menuSection.insertBefore(toolbar, filter);
      }
    }

    function syncFeaturedAndCount(items) {
      const featured = items.find(function (item) {
        return item.slug === config.featuredSlug;
      }) || items[0];

      const featuredName = document.getElementById('heroFeaturedName');
      const featuredPrice = document.getElementById('heroFeaturedPrice');
      const storyMenuCount = document.getElementById('storyMenuCount');

      if (featured && featuredName) featuredName.textContent = featured.name;
      if (featured && featuredPrice) featuredPrice.textContent = formatMoney(featured.price_paise);
      if (storyMenuCount) storyMenuCount.textContent = String(items.length);
    }

    function renderMenu() {
      const q = searchQuery.toLowerCase().trim();
      const items = menuList.filter(function (item) {
        const matchesCategory = activeCategory === 'All' || item.category === activeCategory;
        const matchesSearch = !q ||
          item.name.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          (item.tasting_notes && item.tasting_notes.toLowerCase().includes(q));
        return matchesCategory && matchesSearch;
      });

      if (items.length === 0) {
        menuGrid.innerHTML = `
          <div style="grid-column: 1 / -1; text-align: center; padding: 48px 20px; color: var(--ink-soft);">
            <div style="font-size: 3rem; margin-bottom: 12px;">☕🔍</div>
            <h3>No matches found</h3>
            <p>We couldn't find anything matching "<strong>${escapeHtml(searchQuery)}</strong>". Try searching for "kaapi", "bun", or "tea".</p>
          </div>
        `;
        return;
      }

      menuGrid.innerHTML = items.map(function (item) {
        const badge = item.badge
          ? '<span class="menu-badge">' + escapeHtml(item.badge) + '</span>'
          : '';

        const steam = item.category === 'Coffee' || item.category === 'Chai & Coolers'
          ? `<div class="coffee-steam-container" aria-hidden="true">
               <span class="steam-wisp"></span>
               <span class="steam-wisp"></span>
               <span class="steam-wisp"></span>
             </div>`
          : '';

        const tasting = item.tasting_notes
          ? `<span class="tasting-notes-pill">✨ ${escapeHtml(item.tasting_notes)}</span>`
          : '';

        return '' +
          '<article class="menu-card" data-category="' + escapeHtml(item.category) + '">' +
            '<div class="menu-card__image">' +
              '<img src="' + escapeHtml(item.image) + '" alt="' + escapeHtml(item.name) + '" loading="lazy">' +
              steam +
              badge +
              '<button class="quick-add" data-add-slug="' + escapeHtml(item.slug) + '" aria-label="Add ' + escapeHtml(item.name) + ' to tray">' +
                '<svg class="icon"><use href="#i-plus"/></svg>' +
              '</button>' +
            '</div>' +
            '<div class="menu-card__body">' +
              '<div class="menu-card__top">' +
                '<h3>' + escapeHtml(item.name) + '</h3>' +
                '<span class="price">' + formatMoney(item.price_paise) + '</span>' +
              '</div>' +
              '<p>' + escapeHtml(item.description) + '</p>' +
              tasting +
              '<div class="menu-card__foot">' +
                '<span class="menu-cat">' + escapeHtml(item.emoji) + ' ' + escapeHtml(item.category) + '</span>' +
                '<button class="text-link text-link--small" data-add-slug="' + escapeHtml(item.slug) + '" style="background: none; border: none; cursor: pointer; padding: 0;">+ Add to tray</button>' +
              '</div>' +
            '</div>' +
          '</article>';
      }).join('');
    }

    syncFeaturedAndCount(menuList);
    renderMenu();

    // Event delegation for card additions
    menuGrid.addEventListener('click', function (e) {
      const addBtn = e.target.closest('[data-add-slug]');
      if (addBtn) {
        e.preventDefault();
        addToCart(addBtn.dataset.addSlug, 1);
      }
    });

    // Search events
    const searchInput = document.getElementById('menuSearchInput');
    const searchClear = document.getElementById('menuSearchClear');
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        searchQuery = this.value;
        renderMenu();
      });
    }
    if (searchClear && searchInput) {
      searchClear.addEventListener('click', function () {
        searchInput.value = '';
        searchQuery = '';
        renderMenu();
        searchInput.focus();
      });
    }

    // Category filter
    const filter = document.getElementById('menuFilter');
    if (filter) {
      filter.addEventListener('click', function (event) {
        const button = event.target.closest('[data-filter]');
        if (!button) return;
        filter.querySelectorAll('.filter-chip').forEach(function (chip) {
          chip.classList.toggle('is-active', chip === button);
        });
        activeCategory = button.dataset.filter;
        renderMenu();
      });
    }

    // Sync from server if available
    fetch('/api/menu')
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data && Array.isArray(data.menu) && data.menu.length) {
          menuList = data.menu;
          syncFeaturedAndCount(menuList);
          renderMenu();
        }
      })
      .catch(() => {});

    async function refreshHomeStats() {
      const renderLocalCount = () => {
        try {
          const seedSignatures = {
            'BLR-2024': 'Aarav N.|69300',
            'BLR-2023': 'Priya M.|51450',
            'BLR-2022': 'Rohan D.|75600'
          };
          const raw = JSON.parse(localStorage.getItem('marmalade_local_orders') || '[]');
          const realOrders = raw.filter(o => o.status !== 'cancelled' && seedSignatures[o.id] !== (o.customer_name + '|' + o.total_paise));
          const count = realOrders.length;
          const storyOrders = document.getElementById('storyOrders');
          const heroProofText = document.getElementById('heroProofText');
          if (storyOrders) storyOrders.textContent = String(count);
          if (heroProofText) {
            heroProofText.innerHTML = count > 0
              ? '<strong>' + count + '</strong> real order' + (count === 1 ? '' : 's') + ' served in Indiranagar'
              : 'Brewed &amp; baked fresh daily in Indiranagar';
          }
        } catch {}
      };
      try {
        const res = await fetch('/api/public/summary');
        if (!res.ok) {
          renderLocalCount();
          return;
        }
        const data = await res.json();
        const count = data ? Number(data.order_count || 0) : 0;
        const storyOrders = document.getElementById('storyOrders');
        const heroProofText = document.getElementById('heroProofText');
        if (storyOrders) storyOrders.textContent = String(count);
        if (heroProofText) {
          heroProofText.innerHTML = count > 0
            ? '<strong>' + count + '</strong> real order' + (count === 1 ? '' : 's') + ' served in Indiranagar'
            : 'Brewed &amp; baked fresh daily in Indiranagar';
        }
      } catch {
        renderLocalCount();
      }
    }

    refreshHomeStats();
    subscribeOrders(refreshHomeStats);
  }

  // Initialize UI controls
  loadCart();
  ensureCartElements();
  updateCartUI();
  injectNavControls();

  // Export MARMALADE global
  window.MARMALADE = {
    config: config,
    formatMoney: formatMoney,
    escapeHtml: escapeHtml,
    orderDate: orderDate,
    orderTime: orderTime,
    timeAgo: timeAgo,
    statusLabels: statusLabels,
    notifyOrdersChanged: notifyOrdersChanged,
    subscribeOrders: subscribeOrders,
    cart: {
      add: addToCart,
      remove: removeFromCart,
      updateQty: updateCartQty,
      getSummary: getCartSummary,
      openDrawer: openCartDrawer,
      closeDrawer: closeCartDrawer
    },
    audio: {
      playChime: playChime,
      playSuccess: playOrderSuccess
    },
    nib: {
      ask: askNib,
      openKeyModal: openApiKeyModal,
      hasKey: () => Boolean(getGeminiApiKey()),
      resetSession: () => { geminiInteractionId = ''; }
    }
  };
})();
