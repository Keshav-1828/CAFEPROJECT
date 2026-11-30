/* Nib, the local-Ollama cafe concierge. */
(function () {
  const helpers = window.MARMALADE;
  const config = helpers.config || {};
  const formatMoney = helpers.formatMoney;
  const escapeHtml = helpers.escapeHtml;
  const statusLabels = helpers.statusLabels;
  const TAX_RATE = Number(config.taxRate) || 0.05;

  const CART_STORAGE_KEY = 'marmaladeCart';
  const MODEL_STORAGE_KEY = 'marmaladeOllamaModel';

  const state = {
    menu: [],
    cart: new Map(),
    orderType: 'dine-in',
    sessionId: getSessionId(),
    placing: false,
    thinking: false,
    messages: [],
    category: 'All',
    model: localStorage.getItem(MODEL_STORAGE_KEY) || '',
    ollamaAvailable: false
  };

  const el = {
    chatLog: document.getElementById('chatLog'),
    chatForm: document.getElementById('chatForm'),
    chatInput: document.getElementById('chatInput'),
    quickReplies: document.getElementById('quickReplies'),
    railMenu: document.getElementById('railMenu'),
    railCount: document.getElementById('railCount'),
    chatCategories: document.getElementById('chatCategories'),
    trayItems: document.getElementById('trayItems'),
    trayEmpty: document.getElementById('trayEmpty'),
    trayCheckout: document.getElementById('trayCheckout'),
    trayCount: document.getElementById('trayCount'),
    trayRecent: document.getElementById('trayRecent'),
    subtotal: document.getElementById('subtotal'),
    tax: document.getElementById('tax'),
    taxLabel: document.getElementById('taxLabel'),
    total: document.getElementById('total'),
    placeOrder: document.getElementById('placeOrder'),
    customerName: document.getElementById('customerName'),
    orderNote: document.getElementById('orderNote'),
    clearChat: document.getElementById('clearChat'),
    showMenu: document.getElementById('showMenu'),
    menuRail: document.getElementById('menuRail'),
    ollamaStatus: document.getElementById('ollamaStatus'),
    ollamaModelSelect: document.getElementById('ollamaModelSelect'),
    botModeBadge: document.getElementById('botModeBadge'),
    chatApiKeyBtn: document.getElementById('chatApiKeyBtn')
  };

  function getSessionId() {
    let id = localStorage.getItem('marmaladeChatSession');
    if (!id) {
      id = 'chat-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
      localStorage.setItem('marmaladeChatSession', id);
    }
    return id;
  }

  function saveCartToStorage() {
    try {
      const payload = {
        orderType: state.orderType,
        note: el.orderNote ? el.orderNote.value : '',
        items: Array.from(state.cart.values()).map(function (line) {
          return {
            id: line.item.id,
            slug: line.item.slug,
            name: line.item.name,
            price_paise: line.item.price_paise,
            image: line.item.image,
            category: line.item.category,
            quantity: line.quantity
          };
        })
      };
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors.
    }
  }

  function restoreCartFromStorage() {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved && (saved.orderType === 'takeaway' || saved.orderType === 'dine-in')) {
        setOrderType(saved.orderType, false);
      }
      if (saved && typeof saved.note === 'string' && el.orderNote) {
        el.orderNote.value = saved.note;
      }
      if (saved && Array.isArray(saved.items)) {
        state.cart.clear();
        saved.items.forEach(function (entry) {
          const item = itemBySlug(entry.slug) || itemById(entry.id);
          if (item) {
            const qty = Math.max(1, Math.min(20, Number(entry.quantity) || 1));
            state.cart.set(item.id, { item: item, quantity: qty });
          }
        });
      }
    } catch {
      // Ignore corrupt storage.
    }
  }

  function serializeCart() {
    return {
      orderType: state.orderType,
      customerName: el.customerName ? el.customerName.value.trim() : '',
      note: el.orderNote ? el.orderNote.value.trim() : '',
      items: Array.from(state.cart.values()).map(function (line) {
        return {
          id: line.item.id,
          slug: line.item.slug,
          name: line.item.name,
          quantity: line.quantity,
          price_paise: line.item.price_paise
        };
      })
    };
  }

  async function api(url, options) {
    const response = await fetch(url, Object.assign({
      headers: { 'Content-Type': 'application/json' }
    }, options || {}));
    const data = await response.json().catch(function () { return {}; });
    if (!response.ok) {
      const err = new Error(data.error || 'The cafe till is being shy.');
      err.ollamaDown = Boolean(data.ollamaDown);
      throw err;
    }
    return data;
  }

  function nibSvg() {
    return '<svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="28" fill="#F6C453"/><path d="M17 28c1.5-2 4-2 5.5 0M37.5 28c1.5-2 4-2 5.5 0" stroke="#2A211B" stroke-width="2.4" stroke-linecap="round" fill="none"/><path d="M23 37c2 3 4.5 4.5 7 4.5s5-1.5 7-4.5" stroke="#2A211B" stroke-width="2.4" stroke-linecap="round" fill="none"/><path d="M18 18c2-4 6-6 12-6" stroke="#E96A3A" stroke-width="3" stroke-linecap="round" fill="none"/><path d="M42 16c-1.5-3-4-4.5-7-5" stroke="#E96A3A" stroke-width="3" stroke-linecap="round" fill="none"/><circle cx="21" cy="33" r="2.6" fill="#E9B8A9" opacity=".8"/><circle cx="39" cy="33" r="2.6" fill="#E9B8A9" opacity=".8"/></svg>';
  }

  function textHtml(text) {
    return escapeHtml(text).replaceAll('\n', '<br>');
  }

  function totalQuantity() {
    let count = 0;
    state.cart.forEach(function (line) { count += line.quantity; });
    return count;
  }

  function cartSubtotal() {
    let paise = 0;
    state.cart.forEach(function (line) { paise += line.item.price_paise * line.quantity; });
    return paise;
  }

  function cartTotal() {
    const subtotal = cartSubtotal();
    const tax = Math.round(subtotal * TAX_RATE);
    return { subtotal: subtotal, tax: tax, total: subtotal + tax };
  }

  function itemById(id) {
    return state.menu.find(function (item) { return Number(item.id) === Number(id); });
  }

  function itemBySlug(slug) {
    return state.menu.find(function (item) { return item.slug === slug; });
  }

  function setOrderType(type, save) {
    state.orderType = type === 'takeaway' ? 'takeaway' : 'dine-in';
    document.querySelectorAll('[data-order-type]').forEach(function (other) {
      other.classList.toggle('is-active', other.dataset.orderType === state.orderType);
    });
    if (save !== false) saveCartToStorage();
  }

  function scrollLog() {
    requestAnimationFrame(function () {
      el.chatLog.scrollTop = el.chatLog.scrollHeight;
    });
  }

  function showTyping() {
    const node = document.createElement('div');
    node.className = 'message message--bot message--typing';
    node.innerHTML = '<div class="message__avatar">' + nibSvg() + '</div>' +
      '<div class="message__bubble"><span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span></div>';
    el.chatLog.appendChild(node);
    scrollLog();
    return node;
  }

  function metaHtml(meta) {
    if (!meta) return '';

    if (meta.type === 'suggestions' && meta.items && meta.items.length) {
      return '<div class="suggestion-list">' + meta.items.map(function (item) {
        return '<button class="suggestion-item" type="button" data-add-id="' + item.id + '">' +
          '<span class="suggestion-emoji">' + escapeHtml(item.emoji) + '</span>' +
          '<span class="suggestion-copy"><strong>' + escapeHtml(item.name) + '</strong><small>' + formatMoney(item.price_paise) + '</small></span>' +
          '<span class="suggestion-plus">+</span>' +
        '</button>';
      }).join('') + '</div>';
    }

    if (meta.type === 'order' && meta.order) {
      const order = meta.order;
      const items = order.items || [];
      return '<div class="chat-order">' +
        '<div class="chat-order__top">' +
          '<span class="chat-order__code">' + escapeHtml(order.order_code) + '</span>' +
          '<span class="status-pill status--' + escapeHtml(order.status) + '">' + escapeHtml(statusLabels[order.status] || order.status) + '</span>' +
        '</div>' +
        '<div class="chat-order__items">' + items.map(function (line) {
          return '<div class="chat-order__line"><span>' + line.quantity + ' × ' + escapeHtml(line.item_name) + '</span><span>' + formatMoney(line.line_total_paise) + '</span></div>';
        }).join('') + '</div>' +
        '<div class="chat-order__total"><span>Total</span><strong>' + formatMoney(order.total_paise) + '</strong></div>' +
        '<a class="text-link text-link--small" href="orders.html">Track this order <svg class="icon"><use href="#i-arrow"/></svg></a>' +
      '</div>';
    }

    if (meta.type === 'apiKeyHint') {
      return '<div class="suggestion-list"><button class="suggestion-item" type="button" data-open-apikey="1"><span class="suggestion-emoji">🔑</span><span class="suggestion-copy"><strong>Connect Gemini API Key</strong><small>Enable full AI thinking</small></span><span class="suggestion-plus">→</span></button></div>';
    }

    return '';
  }

  function buildMessage(message) {
    const node = document.createElement('div');
    node.className = 'message message--' + message.role;
    const avatar = message.role === 'bot'
      ? '<div class="message__avatar">' + nibSvg() + '</div>'
      : '';

    const thoughtHtml = message.meta && message.meta.thought
      ? '<details style="margin-bottom: 8px; font-size: 0.78rem; color: var(--ink-soft);"><summary style="cursor: pointer; font-weight: 600;">💭 Thinking</summary><div style="margin-top: 4px; padding-left: 8px; border-left: 2px solid var(--orange-soft);">' + escapeHtml(message.meta.thought) + '</div></details>'
      : '';
    const warningHtml = message.meta && message.meta.warning
      ? '<div style="font-size: 0.75rem; color: #b45309; margin-bottom: 6px;">⚠ ' + escapeHtml(message.meta.warning) + '</div>'
      : '';

    node.innerHTML = avatar +
      '<div class="message__bubble">' +
        thoughtHtml +
        warningHtml +
        '<div class="message__text">' + textHtml(message.content) + '</div>' +
        metaHtml(message.meta) +
      '</div>';
    return node;
  }

  function addMessage(role, content, options) {
    const opts = options || {};
    const message = { role: role, content: content, meta: opts.meta || null };
    state.messages.push(message);

    const node = buildMessage(message);
    if (opts.animate !== false) node.classList.add('message--enter');
    el.chatLog.appendChild(node);
    scrollLog();

    if (opts.save !== false) {
      api('/api/chat', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: state.sessionId,
          role: role,
          content: content,
          meta: opts.meta || null
        })
      }).catch(function () {});
    }
  }

  function botSay(content, meta) {
    addMessage('bot', content, { meta: meta });
  }

  function quickReplyList() {
    if (state.cart.size) {
      return [
        { label: 'Place my order', value: 'Place my order', primary: true },
        { label: "What's in my tray?", value: "What's in my tray?" },
        { label: 'Add something sweet', value: 'Add something sweet' },
        { label: "What's good today?", value: "What's good today?" }
      ];
    }
    return [
      { label: "What's good today?", value: "What's good today?", primary: true },
      { label: 'Get me a masala chai', value: 'Get me a masala chai' },
      { label: 'Something sweet', value: 'Something sweet' },
      { label: 'Show me the menu', value: 'Show me the menu' }
    ];
  }

  function renderQuickReplies() {
    el.quickReplies.innerHTML = quickReplyList().map(function (reply) {
      return '<button class="quick-chip' + (reply.primary ? ' quick-chip--primary' : '') + '" type="button" data-send="' + escapeHtml(reply.value) + '">' + escapeHtml(reply.label) + '</button>';
    }).join('');
  }

  function renderRail(category) {
    state.category = category || 'All';
    const items = state.menu.filter(function (item) {
      return state.category === 'All' || item.category === state.category;
    });

    el.railCount.textContent = items.length + (items.length === 1 ? ' thing' : ' things');
    el.railMenu.innerHTML = items.map(function (item) {
      return '<button class="rail-item" type="button" data-add-id="' + item.id + '">' +
        '<img src="' + escapeHtml(item.image) + '" alt="">' +
        '<span class="rail-item__copy"><strong>' + escapeHtml(item.name) + '</strong><small>' + escapeHtml(item.category) + '</small></span>' +
        '<span class="rail-item__price">' + formatMoney(item.price_paise) + '</span>' +
        '<span class="rail-item__plus"><svg class="icon"><use href="#i-plus"/></svg></span>' +
      '</button>';
    }).join('');
  }

  function renderCart() {
    const count = totalQuantity();
    el.trayCount.textContent = count + (count === 1 ? ' item' : ' items');
    if (el.taxLabel) el.taxLabel.textContent = config.taxLabel || 'GST 5%';

    if (!count) {
      el.trayEmpty.hidden = false;
      el.trayItems.hidden = true;
      el.trayCheckout.hidden = true;
      el.trayItems.innerHTML = '';
      el.placeOrder.disabled = true;
      saveCartToStorage();
      renderQuickReplies();
      return;
    }

    el.trayEmpty.hidden = true;
    el.trayItems.hidden = false;
    el.trayCheckout.hidden = false;

    el.trayItems.innerHTML = Array.from(state.cart.values()).map(function (line) {
      return '<div class="tray-item">' +
        '<img src="' + escapeHtml(line.item.image) + '" alt="">' +
        '<div class="tray-item__copy">' +
          '<strong>' + escapeHtml(line.item.name) + '</strong>' +
          '<span>' + formatMoney(line.item.price_paise) + ' each</span>' +
          '<div class="qty-control">' +
            '<button type="button" data-cart-minus="' + line.item.id + '" aria-label="Remove one ' + escapeHtml(line.item.name) + '"><svg class="icon"><use href="#i-minus"/></svg></button>' +
            '<span>' + line.quantity + '</span>' +
            '<button type="button" data-cart-plus="' + line.item.id + '" aria-label="Add one ' + escapeHtml(line.item.name) + '"><svg class="icon"><use href="#i-plus"/></svg></button>' +
          '</div>' +
        '</div>' +
        '<div class="tray-item__right">' +
          '<strong>' + formatMoney(line.item.price_paise * line.quantity) + '</strong>' +
          '<button class="tray-remove" type="button" data-cart-remove="' + line.item.id + '" aria-label="Remove ' + escapeHtml(line.item.name) + '"><svg class="icon"><use href="#i-trash"/></svg></button>' +
        '</div>' +
      '</div>';
    }).join('');

    const totals = cartTotal();
    el.subtotal.textContent = formatMoney(totals.subtotal);
    el.tax.textContent = formatMoney(totals.tax);
    el.total.textContent = formatMoney(totals.total);
    el.placeOrder.disabled = state.placing;
    saveCartToStorage();
    renderQuickReplies();
  }

  function addToCart(item, quantity, announce) {
    if (!item) return;
    const qty = Math.max(1, Math.min(20, quantity || 1));
    const existing = state.cart.get(item.id);
    if (existing) existing.quantity = Math.min(20, existing.quantity + qty);
    else state.cart.set(item.id, { item: item, quantity: qty });

    renderCart();
    if (announce) {
      botSay('Added ' + qty + ' × ' + item.name + ' to your tray. It is a very good choice. Anything else?', {
        type: 'suggestions',
        items: pairingSuggestions(item)
      });
    }
  }

  function addToCartById(id, announce) {
    addToCart(itemById(id), 1, announce !== false);
  }

  function removeFromCart(id, quantity) {
    const line = state.cart.get(Number(id));
    if (!line) return;
    if (quantity && quantity < line.quantity) line.quantity -= quantity;
    else state.cart.delete(Number(id));
    renderCart();
  }

  function pairingSuggestions(current) {
    const pool = state.menu.filter(function (item) {
      return item.id !== current.id && !state.cart.has(item.id);
    });
    const sweet = pool.find(function (item) { return item.category === 'Bakery'; });
    const drink = pool.find(function (item) { return item.category === 'Coffee' || item.category === 'Chai & Coolers'; });
    return [sweet, drink].filter(Boolean).slice(0, 2);
  }

  function renderRecentOrders(orders) {
    if (!orders || !orders.length) {
      el.trayRecent.innerHTML = '<div class="tray-recent__head"><span>Recent orders</span><a href="orders.html">All</a></div><p class="tray-recent__empty">No orders yet. Your first one is waiting.</p>';
      return;
    }

    el.trayRecent.innerHTML = '<div class="tray-recent__head"><span>Recent orders</span><a href="orders.html">All</a></div>' +
      orders.slice(0, 3).map(function (order) {
        return '<a class="tray-recent__item" href="orders.html">' +
          '<span><strong>' + escapeHtml(order.order_code) + '</strong><small>' + helpers.timeAgo(order.created_at) + '</small></span>' +
          '<span class="status-pill status--' + escapeHtml(order.status) + '">' + escapeHtml(statusLabels[order.status] || order.status) + '</span>' +
          '<strong>' + formatMoney(order.total_paise) + '</strong>' +
        '</a>';
      }).join('');
  }

  async function loadRecentOrders() {
    try {
      const data = await api('/api/orders?limit=3');
      const orders = data.orders || [];
      if (el.customerName && !el.customerName.value.trim() && orders[0] && orders[0].customer_name && orders[0].customer_name !== 'Guest') {
        el.customerName.value = orders[0].customer_name;
        localStorage.setItem('marmaladeCustomerName', orders[0].customer_name);
      }
      renderRecentOrders(orders);
    } catch {
      const seedSignatures = {
        'BLR-2024': 'Aarav N.|69300',
        'BLR-2023': 'Priya M.|51450',
        'BLR-2022': 'Rohan D.|75600'
      };
      const raw = JSON.parse(localStorage.getItem('marmalade_local_orders') || '[]');
      const local = raw.filter(o => seedSignatures[o.id] !== (o.customer_name + '|' + o.total_paise));
      renderRecentOrders(local.slice(0, 3));
    }
  }

  function celebrate() {
    const layer = document.createElement('div');
    layer.className = 'confetti-layer';
    const bits = ['✳', '☕', '🫖', '🥐', '•', '✦'];
    for (let i = 0; i < 18; i++) {
      const bit = document.createElement('span');
      bit.textContent = bits[i % bits.length];
      bit.style.left = (8 + Math.random() * 84) + '%';
      bit.style.animationDelay = (Math.random() * 0.35) + 's';
      bit.style.fontSize = (12 + Math.random() * 14) + 'px';
      layer.appendChild(bit);
    }
    document.body.appendChild(layer);
    setTimeout(function () { layer.remove(); }, 2200);
  }

  function updateOllamaHeader(info) {
    state.ollamaAvailable = Boolean(info && info.available);
    const hasGemini = Boolean(helpers.nib && helpers.nib.hasKey && helpers.nib.hasKey());
    const models = (info && Array.isArray(info.models)) ? info.models : [];

    if (el.ollamaModelSelect) {
      if (models.length && !hasGemini) {
        if (!state.model || !models.some(function (m) { return m.name === state.model; })) {
          state.model = info.defaultModel || models[0].name;
          localStorage.setItem(MODEL_STORAGE_KEY, state.model);
        }
        el.ollamaModelSelect.innerHTML = models.map(function (m) {
          const selected = m.name === state.model ? ' selected' : '';
          return '<option value="' + escapeHtml(m.name) + '"' + selected + '>' + escapeHtml(m.name) + '</option>';
        }).join('');
        el.ollamaModelSelect.hidden = false;
      } else {
        el.ollamaModelSelect.innerHTML = '';
        el.ollamaModelSelect.hidden = true;
      }
    }

    if (el.botModeBadge) {
      if (hasGemini) el.botModeBadge.textContent = 'gemini thinking';
      else if (state.ollamaAvailable) el.botModeBadge.textContent = 'local ollama';
      else el.botModeBadge.textContent = 'smart menu';
    }

    if (el.chatApiKeyBtn) {
      el.chatApiKeyBtn.textContent = hasGemini ? '🔑 AI On' : '🔑 API Key';
    }

    if (el.ollamaStatus) {
      if (hasGemini) {
        el.ollamaStatus.innerHTML = '<span class="online-dot"></span> Gemini AI · Thinking ready';
      } else if (state.ollamaAvailable) {
        el.ollamaStatus.innerHTML = '<span class="online-dot"></span> Ollama ready · ' + escapeHtml(state.model || info.defaultModel);
      } else {
        el.ollamaStatus.innerHTML = '<span class="online-dot"></span> Smart menu active · Tap 🔑 API Key for AI thinking';
      }
    }
  }

  async function loadOllamaStatus() {
    try {
      const info = await api('/api/ollama/models');
      updateOllamaHeader(info);
    } catch {
      updateOllamaHeader({ available: false, models: [] });
    }
  }

  function applyNibResult(result) {
    if (result.order_type) {
      setOrderType(result.order_type);
    }
    if (result.customer_name && el.customerName) {
      el.customerName.value = result.customer_name;
      localStorage.setItem('marmaladeCustomerName', result.customer_name);
    }
    if (result.note && el.orderNote) {
      el.orderNote.value = result.note;
      saveCartToStorage();
    }

    let meta = result.meta || null;
    if (!meta && result.order) {
      meta = { type: 'order', order: Object.assign({ order_code: result.order.order_code || result.order.id }, result.order) };
    } else if (!meta && result.suggest_items && result.suggest_items.length) {
      meta = { type: 'suggestions', items: result.suggest_items };
    } else if (!meta && result.needApiKeyHint) {
      meta = { type: 'apiKeyHint' };
    }
    if (result.thought || result.warning) {
      meta = Object.assign({}, meta || {}, { thought: result.thought || '', warning: result.warning || '' });
    }

    if (result.action === 'add' && Array.isArray(result.items)) {
      result.items.forEach(function (entry) {
        const item = itemById(entry.id) || itemBySlug(entry.slug);
        if (item) addToCart(item, entry.quantity, false);
      });
      botSay(result.reply, meta);
    } else if (result.action === 'remove' && Array.isArray(result.items)) {
      result.items.forEach(function (entry) {
        const item = itemById(entry.id) || itemBySlug(entry.slug);
        if (item) removeFromCart(item.id, entry.quantity);
      });
      botSay(result.reply, meta);
    } else if (result.action === 'clear') {
      state.cart.clear();
      renderCart();
      botSay(result.reply, meta);
    } else if (result.action === 'place_order') {
      return placeOrder();
    } else {
      botSay(result.reply, meta);
    }
  }

  async function handleUserMessage(text) {
    const clean = String(text || '').trim();
    if (!clean || state.placing || state.thinking) return;

    state.thinking = true;
    addMessage('user', clean);
    el.chatInput.value = '';
    const typing = showTyping();

    const useLocalOrGemini = (helpers.nib && helpers.nib.hasKey && helpers.nib.hasKey()) || !state.ollamaAvailable;

    try {
      if (!useLocalOrGemini) {
        const result = await api('/api/chat/reply', {
          method: 'POST',
          body: JSON.stringify({
            sessionId: state.sessionId,
            message: clean,
            model: state.model,
            cart: serializeCart()
          })
        });
        typing.remove();
        if (result.model && result.model !== state.model) {
          state.model = result.model;
          updateOllamaHeader({ available: true, models: [] });
        }
        await applyNibResult(result);
        return;
      }
    } catch {
      updateOllamaHeader({ available: false, models: [] });
    }

    try {
      const cartItems = Array.from(state.cart.values()).map(function (line) {
        return {
          slug: line.item.slug,
          name: line.item.name,
          price_paise: line.item.price_paise,
          quantity: line.quantity
        };
      });
      const result = await helpers.nib.ask(clean, {
        menu: state.menu,
        cartItems: cartItems,
        orderType: state.orderType
      });
      typing.remove();
      await applyNibResult(result);
    } catch (err) {
      typing.remove();
      botSay('Sorry, something went wrong: ' + (err && err.message ? err.message : 'please try again.'));
    } finally {
      state.thinking = false;
    }
  }

  async function placeOrder() {
    if (state.placing) return;
    if (!state.cart.size) {
      botSay('Your tray is empty. Tell me what sounds good first — I can recommend something.');
      return;
    }

    state.placing = true;
    renderCart();
    const originalLabel = el.placeOrder.innerHTML;
    el.placeOrder.innerHTML = 'Sending to the kitchen…';

    const payload = {
      customerName: el.customerName.value.trim() || 'Guest',
      orderType: state.orderType,
      note: el.orderNote.value.trim(),
      items: Array.from(state.cart.values()).map(function (line) {
        return { id: line.item.id, quantity: line.quantity };
      })
    };

    try {
      const data = await api('/api/orders', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      const order = data.order;

      state.cart.clear();
      state.placing = false;
      el.placeOrder.innerHTML = originalLabel;
      el.orderNote.value = '';
      renderCart();

      const itemCount = order.items.reduce(function (sum, line) { return sum + line.quantity; }, 0);
      botSay('Order ' + order.order_code + ' is in! ' + itemCount + ' lovely thing' + (itemCount === 1 ? '' : 's') + ' for ' + order.customer_name + ', ' + formatMoney(order.total_paise) + '. We will have it ready in about 12 minutes.', {
        type: 'order',
        order: order
      });
      celebrate();
      loadRecentOrders();
      helpers.notifyOrdersChanged();
    } catch (error) {
      // Local fallback for offline/GitHub Pages without SQLite
      const orderId = 'BLR-' + Math.floor(1000 + Math.random() * 9000);
      const totals = cartTotal();
      const orderItems = Array.from(state.cart.values()).map(function (line) {
        return {
          id: line.item.id,
          slug: line.item.slug,
          name: line.item.name,
          item_name: line.item.name,
          category: line.item.category,
          price_paise: line.item.price_paise,
          line_total_paise: line.item.price_paise * line.quantity,
          quantity: line.quantity
        };
      });

      const order = {
        id: orderId,
        order_code: orderId,
        customer_name: payload.customerName || 'Indiranagar Guest',
        order_type: payload.orderType,
        note: payload.note,
        items: orderItems,
        subtotal_paise: totals.subtotal,
        tax_paise: totals.tax,
        total_paise: totals.total,
        status: 'new',
        created_at: new Date().toISOString()
      };

      try {
        const local = JSON.parse(localStorage.getItem('marmalade_local_orders') || '[]');
        local.unshift(order);
        localStorage.setItem('marmalade_local_orders', JSON.stringify(local));
      } catch {}

      state.cart.clear();
      state.placing = false;
      el.placeOrder.innerHTML = originalLabel;
      el.orderNote.value = '';
      renderCart();

      const itemCount = orderItems.reduce(function (sum, line) { return sum + line.quantity; }, 0);
      botSay('Order #' + order.order_code + ' is placed! ' + itemCount + ' lovely treat' + (itemCount === 1 ? '' : 's') + ' for ' + order.customer_name + ', ' + formatMoney(order.total_paise) + '. Kitchen is preparing it fresh now!', {
        type: 'order',
        order: order
      });
      celebrate();
      loadRecentOrders();
      helpers.notifyOrdersChanged();
    }
  }

  async function loadMenu() {
    try {
      const data = await api('/api/menu');
      state.menu = data.menu;
    } catch {
      state.menu = (window.MARMALADE_MENU || []).map(function (item, index) {
        return Object.assign({}, item, { id: index + 1 });
      });
    }
    renderRail('All');
  }

  async function loadChat() {
    try {
      const data = await api('/api/chat?session=' + encodeURIComponent(state.sessionId));
      if (data.messages && data.messages.length) {
        el.chatLog.innerHTML = '';
        data.messages.forEach(function (message) {
          const node = buildMessage({
            role: message.role,
            content: message.content,
            meta: message.meta || null
          });
          node.classList.add('message--loaded');
          el.chatLog.appendChild(node);
        });
        scrollLog();
        return;
      }
    } catch {
      // A friendly welcome still works if the API is having a moment.
    }
    el.chatLog.innerHTML = '';
    welcome();
  }

  function welcome() {
    const hasGemini = helpers.nib && helpers.nib.hasKey && helpers.nib.hasKey();
    botSay(
      hasGemini
        ? "Namaste, I'm Nib ☕ Gemini AI Thinking is active! Ask me anything, request custom pairings, or tell me what to add to your tray."
        : "Namaste, I'm Nib ☕ Tell me what you'd like to order in ₹, check prices, or tap 🔑 API Key above for full Gemini AI thinking.",
      {
        type: 'suggestions',
        items: state.menu.slice(0, 3)
      }
    );
  }

  function bindEvents() {
    el.chatForm.addEventListener('submit', function (event) {
      event.preventDefault();
      handleUserMessage(el.chatInput.value);
    });

    el.quickReplies.addEventListener('click', function (event) {
      const button = event.target.closest('[data-send]');
      if (!button) return;
      handleUserMessage(button.dataset.send);
    });

    el.chatLog.addEventListener('click', function (event) {
      const add = event.target.closest('[data-add-id]');
      if (add) {
        addToCartById(add.dataset.addId, true);
      }
      const keyBtn = event.target.closest('[data-open-apikey]');
      if (keyBtn && helpers.nib && helpers.nib.openKeyModal) {
        helpers.nib.openKeyModal();
      }
    });

    el.railMenu.addEventListener('click', function (event) {
      const add = event.target.closest('[data-add-id]');
      if (add) addToCartById(add.dataset.addId, true);
    });

    el.chatCategories.addEventListener('click', function (event) {
      const button = event.target.closest('[data-category]');
      if (!button) return;
      el.chatCategories.querySelectorAll('.filter-chip').forEach(function (chip) {
        chip.classList.toggle('is-active', chip === button);
      });
      renderRail(button.dataset.category);
    });

    el.trayItems.addEventListener('click', function (event) {
      const plus = event.target.closest('[data-cart-plus]');
      const minus = event.target.closest('[data-cart-minus]');
      const remove = event.target.closest('[data-cart-remove]');
      if (plus) {
        const line = state.cart.get(Number(plus.dataset.cartPlus));
        if (line) addToCart(line.item, 1, false);
      }
      if (minus) {
        removeFromCart(minus.dataset.cartMinus, 1);
      }
      if (remove) {
        removeFromCart(remove.dataset.cartRemove);
      }
    });

    document.querySelectorAll('[data-order-type]').forEach(function (button) {
      button.addEventListener('click', function () {
        setOrderType(button.dataset.orderType);
      });
    });

    el.placeOrder.addEventListener('click', function () {
      if (state.placing) return;
      addMessage('user', 'Place my order');
      placeOrder();
    });

    el.customerName.addEventListener('input', function () {
      localStorage.setItem('marmaladeCustomerName', el.customerName.value);
    });

    el.orderNote.addEventListener('input', function () {
      saveCartToStorage();
    });

    if (el.ollamaModelSelect) {
      el.ollamaModelSelect.addEventListener('change', function () {
        state.model = el.ollamaModelSelect.value;
        localStorage.setItem(MODEL_STORAGE_KEY, state.model);
        if (el.ollamaStatus && state.ollamaAvailable) {
          el.ollamaStatus.innerHTML = '<span class="online-dot"></span> Ollama ready · ' + escapeHtml(state.model);
        }
      });
    }

    if (el.chatApiKeyBtn) {
      el.chatApiKeyBtn.addEventListener('click', function () {
        if (helpers.nib && helpers.nib.openKeyModal) helpers.nib.openKeyModal();
      });
    }

    window.addEventListener('marmalade-apikey-changed', function () {
      updateOllamaHeader({ available: state.ollamaAvailable, models: [] });
    });

    el.clearChat.addEventListener('click', async function () {
      if (!window.confirm('Start a fresh chat? Your saved orders will stay safe.')) return;
      try {
        await api('/api/chat?session=' + encodeURIComponent(state.sessionId), { method: 'DELETE' });
      } catch {
        // Still clear the screen.
      }
      if (helpers.nib && helpers.nib.resetSession) helpers.nib.resetSession();
      state.messages = [];
      el.chatLog.innerHTML = '';
      welcome();
    });

    el.showMenu.addEventListener('click', function () {
      el.menuRail.scrollIntoView({ behavior: 'smooth', block: 'start' });
      el.menuRail.classList.add('is-poked');
      setTimeout(function () { el.menuRail.classList.remove('is-poked'); }, 900);
    });

    helpers.subscribeOrders(loadRecentOrders);
  }

  async function init() {
    el.customerName.value = localStorage.getItem('marmaladeCustomerName') || '';
    bindEvents();
    renderQuickReplies();
    await loadMenu();
    restoreCartFromStorage();
    await Promise.all([loadChat(), loadOllamaStatus()]);
    renderCart();
    loadRecentOrders();

    const params = new URLSearchParams(window.location.search);
    const addSlug = params.get('add');
    const reorderId = params.get('reorder');

    if (addSlug) {
      const item = itemBySlug(addSlug);
      if (item) {
        addToCart(item, 1, false);
        botSay('I spotted the ' + item.name + ' and popped it into your tray. Good instincts. Anything else?', {
          type: 'suggestions',
          items: pairingSuggestions(item)
        });
      }
    }

    if (reorderId) {
      try {
        const data = await api('/api/orders/' + encodeURIComponent(reorderId));
        const order = data.order;
        let added = 0;
        (order.items || []).forEach(function (line) {
          const item = state.menu.find(function (menuItem) { return Number(menuItem.id) === Number(line.menu_item_id); });
          if (item) {
            addToCart(item, line.quantity, false);
            added += line.quantity;
          }
        });
        if (added) {
          botSay('I found your ' + order.order_code + ' and put all ' + added + ' lovely thing' + (added === 1 ? '' : 's') + ' back in your tray. Ready to run it back?', {
            type: 'suggestions',
            items: state.menu.filter(function (item) { return item.category === 'Bakery'; }).slice(0, 2)
          });
        }
      } catch {
        botSay('I could not find that old order, but I can build you a fresh tray from scratch.');
      }
    }

    if (addSlug || reorderId) {
      params.delete('add');
      params.delete('reorder');
      const query = params.toString();
      history.replaceState({}, '', window.location.pathname + (query ? '?' + query : ''));
    }
  }

  init();
})();
