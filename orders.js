/* The order history page, live-synced with SQLite and Cafe HQ + Local Demo fallback. */
(function () {
  const helpers = window.MARMALADE;
  const formatMoney = helpers.formatMoney;
  const escapeHtml = helpers.escapeHtml;
  const statusLabels = helpers.statusLabels;

  const state = {
    orders: [],
    filter: 'all'
  };

  const el = {
    list: document.getElementById('ordersList'),
    filters: document.getElementById('orderFilters'),
    refresh: document.getElementById('refreshOrders'),
    summaryOrders: document.getElementById('summaryOrders'),
    summaryTreats: document.getElementById('summaryTreats'),
    summaryFavourite: document.getElementById('summaryFavourite')
  };

  function dateLabel(value) {
    if (!value) return '';
    const date = new Date(String(value).replace(' ', 'T'));
    if (Number.isNaN(date.getTime())) return String(value);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    const same = function (a, b) {
      return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    };
    const time = date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
    if (same(date, today)) return 'Today · ' + time;
    if (same(date, yesterday)) return 'Yesterday · ' + time;
    return date.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }) + ' · ' + time;
  }

  function statusStep(status) {
    const steps = ['new', 'preparing', 'ready', 'completed'];
    if (status === 'cancelled') return -1;
    return steps.indexOf(status);
  }

  function progressHtml(status) {
    if (status === 'cancelled') {
      return '<div class="order-progress order-progress--cancelled"><span>Order cancelled — no charge made.</span></div>';
    }
    const active = statusStep(status);
    const stepsData = [
      { label: 'Placed', icon: '📝' },
      { label: 'Making in Kitchen', icon: '☕' },
      { label: 'Ready at Counter', icon: '🔔' },
      { label: 'Served', icon: '✨' }
    ];

    return '<div class="kitchen-stepper">' + stepsData.map(function (step, index) {
      const isDone = index < active || status === 'completed';
      const isCurrent = index === active && status !== 'completed';
      return '<div class="step-node' + (isDone ? ' is-done' : '') + (isCurrent ? ' is-current' : '') + '">' +
        '<div class="step-node__icon">' + (isDone ? '✓' : step.icon) + '</div>' +
        '<span class="step-node__label">' + step.label + '</span>' +
      '</div>';
    }).join('') + '</div>';
  }

  function orderCard(order) {
    const items = order.items || [];
    const itemCount = items.reduce(function (sum, line) { return sum + line.quantity; }, 0);
    const note = order.note ? '<span class="order-note">“' + escapeHtml(order.note) + '”</span>' : '';
    const code = order.order_code || order.id || 'BLR-1001';

    return '<article class="order-card reveal is-visible" style="transition: all 0.3s ease;">' +
      '<header class="order-card__head">' +
        '<div class="order-card__identity">' +
          '<span class="order-code">#' + escapeHtml(code) + '</span>' +
          '<span class="status-pill status--' + escapeHtml(order.status) + '">' + escapeHtml(statusLabels[order.status] || order.status) + '</span>' +
        '</div>' +
        '<time>' + escapeHtml(dateLabel(order.created_at)) + '</time>' +
      '</header>' +
      '<div class="order-card__body">' +
        '<div class="order-card__items">' + items.map(function (line) {
          const name = line.item_name || line.name || 'Cafe Item';
          const total = line.line_total_paise || (line.price_paise * line.quantity);
          return '<div class="order-line"><span class="order-line__qty">' + line.quantity + '×</span><span class="order-line__name">' + escapeHtml(name) + '</span><span class="order-line__price">' + formatMoney(total) + '</span></div>';
        }).join('') + '</div>' +
        '<div class="order-card__meta">' +
          '<span><strong>' + escapeHtml(order.customer_name || 'Guest') + '</strong> · ' + escapeHtml(order.order_type === 'takeaway' ? 'takeaway' : 'dine in') + '</span>' +
          '<span>' + itemCount + ' item' + (itemCount === 1 ? '' : 's') + '</span>' +
          note +
        '</div>' +
      '</div>' +
      progressHtml(order.status) +
      '<footer class="order-card__foot">' +
        '<div class="order-total"><span>Total</span><strong>' + formatMoney(order.total_paise) + '</strong></div>' +
        '<div style="display: flex; gap: 8px;">' +
          '<button class="btn btn--outline btn--small" type="button" onclick="window.print()">Print Slip 🖨️</button>' +
          '<button class="btn btn--primary btn--small" type="button" data-reorder="' + order.id + '">Reorder ↺</button>' +
        '</div>' +
      '</footer>' +
    '</article>';
  }

  function renderSummary() {
    const activeOrders = state.orders.filter(function (order) { return order.status !== 'cancelled'; });
    if (!activeOrders.length) {
      el.summaryOrders.textContent = '0';
      el.summaryTreats.textContent = '0';
      el.summaryFavourite.textContent = '—';
      return;
    }

    let treats = 0;
    const itemCounts = {};
    activeOrders.forEach(function (order) {
      (order.items || []).forEach(function (line) {
        const qty = line.quantity || 1;
        const name = line.item_name || line.name || 'Treat';
        treats += qty;
        itemCounts[name] = (itemCounts[name] || 0) + qty;
      });
    });

    const favourite = Object.entries(itemCounts).sort(function (a, b) { return b[1] - a[1]; })[0];
    el.summaryOrders.textContent = String(activeOrders.length);
    el.summaryTreats.textContent = String(treats);
    el.summaryFavourite.textContent = favourite ? favourite[0] : '—';
  }

  function visibleOrders() {
    if (state.filter === 'active') {
      return state.orders.filter(function (order) {
        return ['new', 'preparing', 'ready'].includes(order.status);
      });
    }
    if (state.filter === 'completed') {
      return state.orders.filter(function (order) { return order.status === 'completed'; });
    }
    return state.orders;
  }

  function render() {
    renderSummary();
    const orders = visibleOrders();

    if (!orders.length) {
      el.list.innerHTML = '<div class="orders-empty">' +
        '<div class="empty-illustration empty-illustration--big" aria-hidden="true"><span>☕</span><span>🫖</span><span>✳</span></div>' +
        '<h3>No orders here yet</h3>' +
        '<p>' + (state.orders.length ? 'Nothing matches this filter. Try another one.' : 'Your first Marmalade order is waiting to happen. Add something from the menu or ask Nib.') + '</p>' +
        '<a class="btn btn--primary" href="index.html#menu">Explore Menu <svg class="icon"><use href="#i-arrow"/></svg></a>' +
      '</div>';
      return;
    }

    el.list.innerHTML = orders.map(orderCard).join('');
  }

  async function loadOrders(silent) {
    if (!silent) {
      el.list.innerHTML = '<div class="orders-loading">Finding your receipts…</div>';
    }

    // Try API first
    try {
      const response = await fetch('/api/orders?limit=100');
      if (response.ok) {
        const data = await response.json();
        if (data && Array.isArray(data.orders) && data.orders.length > 0) {
          state.orders = data.orders;
          render();
          return;
        }
      }
    } catch {}

    // Fallback to localStorage orders (no fake seeded orders)
    try {
      const seedSignatures = {
        'BLR-2024': 'Aarav N.|69300',
        'BLR-2023': 'Priya M.|51450',
        'BLR-2022': 'Rohan D.|75600'
      };
      const rawOrders = JSON.parse(localStorage.getItem('marmalade_local_orders') || '[]');
      const local = rawOrders.filter(o => seedSignatures[o.id] !== (o.customer_name + '|' + o.total_paise));
      if (local.length !== rawOrders.length) {
        localStorage.setItem('marmalade_local_orders', JSON.stringify(local));
      }
      state.orders = local;
      render();
      return;
    } catch {}

    state.orders = [];
    render();
  }

  el.filters.addEventListener('click', function (event) {
    const button = event.target.closest('[data-status]');
    if (!button) return;
    state.filter = button.dataset.status;
    el.filters.querySelectorAll('.filter-chip').forEach(function (chip) {
      chip.classList.toggle('is-active', chip === button);
    });
    render();
  });

  el.refresh.addEventListener('click', function () { loadOrders(false); });

  el.list.addEventListener('click', function (event) {
    const button = event.target.closest('[data-reorder]');
    if (!button) return;
    const order = state.orders.find(o => String(o.id) === String(button.dataset.reorder) || String(o.order_code) === String(button.dataset.reorder));
    if (order && Array.isArray(order.items)) {
      const menu = window.MARMALADE_MENU || [];
      let addedCount = 0;
      order.items.forEach(item => {
        const itemName = (item.item_name || item.name || '').toLowerCase();
        const match = menu.find(m =>
          (item.slug && m.slug === item.slug) ||
          (itemName && m.name.toLowerCase() === itemName)
        );
        const slug = match ? match.slug : item.slug;
        if (slug) {
          helpers.cart.add(slug, item.quantity || 1);
          addedCount++;
        }
      });
      if (addedCount > 0) {
        helpers.cart.openDrawer();
      } else {
        window.location.href = 'index.html#menu';
      }
    } else {
      window.location.href = 'index.html#menu';
    }
  });

  helpers.subscribeOrders(function () { loadOrders(true); });
  loadOrders(false);
})();
