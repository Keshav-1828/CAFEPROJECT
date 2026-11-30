/* The cafe owner's PIN-protected dashboard with big action buttons per order. */
(function () {
  const helpers = window.MARMALADE;
  const config = helpers.config || {};
  const formatMoney = helpers.formatMoney;
  const escapeHtml = helpers.escapeHtml;
  const statusLabels = helpers.statusLabels;

  const el = {
    adminGate: document.getElementById('adminGate'),
    adminPinForm: document.getElementById('adminPinForm'),
    adminPinInput: document.getElementById('adminPinInput'),
    adminPinError: document.getElementById('adminPinError'),
    adminUnlockBtn: document.getElementById('adminUnlockBtn'),
    adminLockBtn: document.getElementById('adminLockBtn'),
    pinKeypad: document.getElementById('pinKeypad'),
    pinDots: document.getElementById('pinDots'),
    dashboard: document.getElementById('dashboard'),
    statRevenue: document.getElementById('statRevenue'),
    statRevenueFoot: document.getElementById('statRevenueFoot'),
    statOrders: document.getElementById('statOrders'),
    statOrdersFoot: document.getElementById('statOrdersFoot'),
    statAverage: document.getElementById('statAverage'),
    statAverageFoot: document.getElementById('statAverageFoot'),
    statItems: document.getElementById('statItems'),
    statItemsFoot: document.getElementById('statItemsFoot'),
    revenueChart: document.getElementById('revenueChart'),
    chartAxis: document.getElementById('chartAxis'),
    chartFootLeft: document.getElementById('chartFootLeft'),
    chartTrend: document.getElementById('chartTrend'),
    topItems: document.getElementById('topItems'),
    categoryDonut: document.getElementById('categoryDonut'),
    categoryLegend: document.getElementById('categoryLegend'),
    hourChart: document.getElementById('hourChart'),
    peakNote: document.getElementById('peakNote'),
    recentOrders: document.getElementById('recentOrders'),
    insights: document.getElementById('insights'),
    refresh: document.getElementById('refreshStats')
  };

  const state = {
    authenticated: false,
    loggingIn: false
  };

  const categoryColors = config.categoryColors || {
    Coffee: '#E96A3A',
    'Chai & Coolers': '#84956F',
    Bakery: '#F6C453',
    'All-day': '#E9B8A9'
  };

  function shortDate(value) {
    const date = new Date(value + 'T12:00:00');
    return date.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
  }

  function formatHourLabel(hour, compact) {
    if (hour === 12) return compact ? '12p' : '12pm';
    if (hour > 12) return (hour - 12) + (compact ? 'p' : 'pm');
    return hour + (compact ? 'a' : 'am');
  }

  function animateNumber(element, end, formatter) {
    const start = 0;
    const duration = 500;
    const started = performance.now();
    function tick(now) {
      const progress = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      element.textContent = formatter(Math.round(start + (end - start) * eased));
      if (progress < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function renderPinDots() {
    if (!el.pinDots) return;
    const len = el.adminPinInput.value.length;
    Array.from(el.pinDots.children).forEach(function (dot, idx) {
      dot.classList.toggle('is-filled', idx < len);
    });
  }

  function showLockedView() {
    state.authenticated = false;
    el.adminGate.hidden = false;
    el.dashboard.hidden = true;
    el.adminLockBtn.hidden = true;
    el.adminPinInput.value = '';
    el.adminPinError.hidden = true;
    renderPinDots();
    el.adminPinInput.focus();
  }

  function showUnlockedView() {
    state.authenticated = true;
    el.adminGate.hidden = true;
    el.dashboard.hidden = false;
    el.adminLockBtn.hidden = false;
    el.adminPinError.hidden = true;
    loadStats();
  }

  function renderStats(stats) {
    const last14 = stats.daily.reduce(function (sum, day) { return sum + day.revenue_paise; }, 0);
    const last7 = stats.daily.slice(-7).reduce(function (sum, day) { return sum + day.revenue_paise; }, 0);
    const previous7 = stats.daily.slice(0, 7).reduce(function (sum, day) { return sum + day.revenue_paise; }, 0);

    animateNumber(el.statRevenue, last14, function (value) { return formatMoney(value); });
    animateNumber(el.statOrders, stats.totals.order_count, function (value) { return String(value); });
    animateNumber(el.statAverage, stats.totals.average_paise, function (value) { return formatMoney(value); });
    animateNumber(el.statItems, stats.totals.items_sold, function (value) { return String(value); });

    el.statRevenueFoot.textContent = formatMoney(stats.today.revenue_paise) + ' today';
    el.statOrdersFoot.textContent = stats.today.order_count + ' placed today';
    el.statAverageFoot.textContent = 'incl. ' + (config.taxLabel || 'GST 5%');
    el.statItemsFoot.textContent = 'crumbs included';

    if (previous7 > 0) {
      const change = ((last7 - previous7) / previous7) * 100;
      const up = change >= 0;
      el.chartTrend.className = 'chart-trend ' + (up ? 'is-up' : 'is-down');
      el.chartTrend.innerHTML = '<svg class="icon"><use href="#i-' + (up ? 'up' : 'down') + '"/></svg> ' + (up ? '+' : '') + change.toFixed(1) + '% vs previous week';
    } else {
      el.chartTrend.className = 'chart-trend';
      el.chartTrend.textContent = last14 > 0 ? 'First week of live orders' : 'Waiting for your first order';
    }

    el.chartFootLeft.textContent = formatMoney(last14) + ' across the last 14 days';
  }

  function renderRevenueChart(stats) {
    const daily = stats.daily;
    const max = Math.max.apply(null, daily.map(function (day) { return day.revenue_paise; })) || 1;
    const width = 700;
    const height = 220;
    const padX = 12;
    const padTop = 18;
    const padBottom = 16;
    const usableW = width - padX * 2;
    const usableH = height - padTop - padBottom;
    const step = daily.length > 1 ? usableW / (daily.length - 1) : usableW;

    const points = daily.map(function (day, index) {
      const x = padX + step * index;
      const y = padTop + usableH - (day.revenue_paise / max) * usableH;
      return { x: x, y: y, day: day };
    });

    const line = points.map(function (point, index) {
      return (index === 0 ? 'M' : 'L') + point.x.toFixed(1) + ' ' + point.y.toFixed(1);
    }).join(' ');
    const area = line + ' L ' + (padX + usableW) + ' ' + (height - padBottom) + ' L ' + padX + ' ' + (height - padBottom) + ' Z';

    const grid = [0, 0.25, 0.5, 0.75, 1].map(function (part) {
      const y = padTop + usableH * part;
      return '<line x1="' + padX + '" y1="' + y + '" x2="' + (width - padX) + '" y2="' + y + '" stroke="currentColor" stroke-opacity="0.14" stroke-dasharray="3 5"/>';
    }).join('');

    const dots = points.map(function (point) {
      return '<circle cx="' + point.x + '" cy="' + point.y + '" r="4" fill="var(--paper)" stroke="#E96A3A" stroke-width="2.5"><title>' + shortDate(point.day.day) + ': ' + formatMoney(point.day.revenue_paise) + '</title></circle>';
    }).join('');

    el.revenueChart.innerHTML = '<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="Revenue for the last 14 days">' +
      '<defs><linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#E96A3A" stop-opacity=".28"/><stop offset="100%" stop-color="#E96A3A" stop-opacity="0"/></linearGradient></defs>' +
      grid +
      '<path d="' + area + '" fill="url(#revenueFill)"/>' +
      '<path d="' + line + '" fill="none" stroke="#E96A3A" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      dots +
    '</svg>';

    el.chartAxis.innerHTML = daily.map(function (day, index) {
      return '<span>' + (index % 2 === 0 || index === daily.length - 1 ? shortDate(day.day) : '') + '</span>';
    }).join('');
  }

  function renderTopItems(stats) {
    const items = stats.topItems;
    if (!items.length) {
      el.topItems.innerHTML = '<div class="dash-empty">No items sold yet. Place an order on the chat page.</div>';
      return;
    }
    const max = Math.max.apply(null, items.map(function (item) { return item.quantity; })) || 1;
    el.topItems.innerHTML = items.map(function (item, index) {
      return '<div class="top-item">' +
        '<span class="top-rank">' + String(index + 1).padStart(2, '0') + '</span>' +
        '<div class="top-copy"><div class="top-line"><strong>' + escapeHtml(item.item_name) + '</strong><span>' + item.quantity + ' sold</span></div>' +
        '<div class="top-bar"><span style="width:' + Math.max(6, (item.quantity / max) * 100) + '%"></span></div></div>' +
      '</div>';
    }).join('');
  }

  function renderCategories(stats) {
    const categories = stats.categories;
    if (!categories.length) {
      el.categoryDonut.style.background = '';
      el.categoryDonut.innerHTML = '<span class="donut-center"><strong>0</strong><small>items</small></span>';
      el.categoryLegend.innerHTML = '<div class="dash-empty">No category data yet.</div>';
      return;
    }

    const total = categories.reduce(function (sum, category) { return sum + category.quantity; }, 0);
    let cursor = 0;
    const pieces = categories.map(function (category) {
      const start = cursor;
      const size = (category.quantity / total) * 100;
      cursor += size;
      return (categoryColors[category.category] || '#ccc') + ' ' + start + '% ' + cursor + '%';
    });

    el.categoryDonut.style.background = 'conic-gradient(' + pieces.join(', ') + ')';
    el.categoryDonut.innerHTML = '<span class="donut-center"><strong>' + total + '</strong><small>items</small></span>';
    el.categoryLegend.innerHTML = categories.map(function (category) {
      const percent = Math.round((category.quantity / total) * 100);
      return '<div class="legend-row"><span class="legend-swatch" style="background:' + (categoryColors[category.category] || '#ccc') + '"></span><span>' + escapeHtml(category.category) + '</span><strong>' + percent + '%</strong></div>';
    }).join('');
  }

  function renderHours(stats) {
    const openHour = Number(config.openHour) || 8;
    const closeHour = Number(config.closeHour) || 21;
    const byHour = {};
    stats.hours.forEach(function (row) { byHour[row.hour] = row; });
    const hours = [];
    for (let hour = openHour; hour <= closeHour; hour++) {
      hours.push({ hour: hour, order_count: byHour[hour] ? byHour[hour].order_count : 0 });
    }
    const max = Math.max.apply(null, hours.map(function (row) { return row.order_count; })) || 1;

    el.hourChart.innerHTML = hours.map(function (row) {
      const height = Math.max(4, (row.order_count / max) * 100);
      const label = formatHourLabel(row.hour, true);
      return '<div class="hour-bar" title="' + formatHourLabel(row.hour, false) + ': ' + row.order_count + ' orders">' +
        '<span class="hour-bar__track"><span class="hour-bar__fill" style="height:' + height + '%"></span></span>' +
        '<span class="hour-bar__label">' + label + '</span>' +
      '</div>';
    }).join('');

    const peak = stats.insights.peak_hour;
    if (peak && peak.order_count) {
      el.peakNote.textContent = 'Busiest around ' + formatHourLabel(peak.hour, false) + ' with ' + peak.order_count + ' order' + (peak.order_count === 1 ? '' : 's') + '.';
    } else {
      el.peakNote.textContent = 'Not enough orders yet to find a rhythm.';
    }
  }

  function actionButtonsForOrder(order) {
    const status = order.status;
    if (status === 'new') {
      return '<button class="btn btn--primary hq-action-btn hq-action-btn--main" type="button" data-order-id="' + order.id + '" data-set-status="preparing">Start Preparing <svg class="icon"><use href="#i-arrow"/></svg></button>' +
        '<button class="btn btn--outline hq-action-btn" type="button" data-order-id="' + order.id + '" data-set-status="ready">Mark Ready</button>' +
        '<button class="btn btn--outline hq-action-btn hq-action-btn--danger" type="button" data-order-id="' + order.id + '" data-set-status="cancelled">Cancel</button>';
    }
    if (status === 'preparing') {
      return '<button class="btn btn--primary hq-action-btn hq-action-btn--main" type="button" data-order-id="' + order.id + '" data-set-status="ready">Mark Ready <svg class="icon"><use href="#i-arrow"/></svg></button>' +
        '<button class="btn btn--outline hq-action-btn" type="button" data-order-id="' + order.id + '" data-set-status="completed">Complete Order</button>' +
        '<button class="btn btn--outline hq-action-btn hq-action-btn--danger" type="button" data-order-id="' + order.id + '" data-set-status="cancelled">Cancel</button>';
    }
    if (status === 'ready') {
      return '<button class="btn btn--primary hq-action-btn hq-action-btn--main" type="button" data-order-id="' + order.id + '" data-set-status="completed">Complete Order <svg class="icon"><use href="#i-check"/></svg></button>' +
        '<button class="btn btn--outline hq-action-btn" type="button" data-order-id="' + order.id + '" data-set-status="preparing">Back to Preparing</button>' +
        '<button class="btn btn--outline hq-action-btn hq-action-btn--danger" type="button" data-order-id="' + order.id + '" data-set-status="cancelled">Cancel</button>';
    }
    if (status === 'completed') {
      return '<button class="btn btn--outline hq-action-btn hq-action-btn--main" type="button" data-order-id="' + order.id + '" data-set-status="ready">Reopen as Ready</button>';
    }
    return '<button class="btn btn--outline hq-action-btn hq-action-btn--main" type="button" data-order-id="' + order.id + '" data-set-status="new">Restore Order</button>';
  }

  function renderRecent(stats) {
    const orders = stats.recent;
    if (!orders.length) {
      el.recentOrders.innerHTML = '<div class="dash-empty">No orders yet. Place your first one on the chat page!</div>';
      return;
    }

    el.recentOrders.innerHTML = orders.map(function (order) {
      const items = order.items || [];
      const itemText = items.map(function (line) {
        return line.quantity + '× ' + line.item_name;
      }).join(' · ');
      const note = order.note ? '<span class="hq-order__note">Note: “' + escapeHtml(order.note) + '”</span>' : '';

      return '<article class="hq-order-card">' +
        '<div class="hq-order__top">' +
          '<div class="hq-order__id">' +
            '<span class="recent-code">' + escapeHtml(order.order_code) + '</span>' +
            '<span class="status-pill status--' + escapeHtml(order.status) + '">' + escapeHtml(statusLabels[order.status] || order.status) + '</span>' +
            '<span class="hq-order__who"><strong>' + escapeHtml(order.customer_name) + '</strong> · ' + escapeHtml(order.order_type === 'takeaway' ? 'takeaway' : 'dine in') + ' · ' + escapeHtml(helpers.timeAgo(order.created_at)) + '</span>' +
          '</div>' +
          '<strong class="hq-order__total">' + formatMoney(order.total_paise) + '</strong>' +
        '</div>' +
        '<p class="hq-order__items">' + escapeHtml(itemText) + '</p>' +
        note +
        '<div class="hq-order__actions">' + actionButtonsForOrder(order) + '</div>' +
      '</article>';
    }).join('');
  }

  function renderInsights(stats) {
    const top = stats.insights.top_item;
    const peak = stats.insights.peak_hour;
    const busiest = stats.insights.busiest_day;
    const peakLabel = peak && peak.order_count ? formatHourLabel(peak.hour, false) : '—';

    el.insights.innerHTML = '<article class="insight">' +
        '<span class="insight-icon">🏆</span>' +
        '<div><strong>The one to keep</strong><p>' + (top ? escapeHtml(top.item_name) + ' leads with ' + top.quantity + ' sold and ' + formatMoney(top.revenue_paise) + ' in revenue.' : 'No sales data yet.') + '</p></div>' +
      '</article>' +
      '<article class="insight">' +
        '<span class="insight-icon">⏰</span>' +
        '<div><strong>The golden hour</strong><p>' + (peakLabel === '—' ? 'No peak hour yet.' : peakLabel + ' is the busiest stretch, with ' + peak.order_count + ' order' + (peak.order_count === 1 ? '' : 's') + ' on the books.') + '</p></div>' +
      '</article>' +
      '<article class="insight">' +
        '<span class="insight-icon">☀️</span>' +
        '<div><strong>Best day so far</strong><p>' + (busiest && busiest.order_count > 0 ? shortDate(busiest.day) + ' brought in ' + formatMoney(busiest.revenue_paise) + ' from ' + busiest.order_count + ' order' + (busiest.order_count === 1 ? '' : 's') + '.' : 'No best day yet.') + '</p></div>' +
      '</article>';
  }

  function renderAll(stats) {
    renderStats(stats);
    renderRevenueChart(stats);
    renderTopItems(stats);
    renderCategories(stats);
    renderHours(stats);
    renderRecent(stats);
    renderInsights(stats);
  }

  async function loadStats() {
    if (!state.authenticated) return;
    el.refresh.disabled = true;
    try {
      const response = await fetch('/api/stats');
      if (response.status === 401) {
        showLockedView();
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not load the numbers.');
      renderAll(data.stats);
    } catch (error) {
      // Authentic local fallback (zero mock/seed data — strictly computed from real saved orders)
      const localDateKey = (date) => {
        const pad = (n) => String(n).padStart(2, '0');
        return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
      };

      const seedSignatures = {
        'BLR-2024': 'Aarav N.|69300',
        'BLR-2023': 'Priya M.|51450',
        'BLR-2022': 'Rohan D.|75600'
      };

      let localOrders = [];
      try {
        const rawOrders = JSON.parse(localStorage.getItem('marmalade_local_orders') || '[]');
        localOrders = rawOrders.filter(o => seedSignatures[o.id] !== (o.customer_name + '|' + o.total_paise));
        if (localOrders.length !== rawOrders.length) {
          localStorage.setItem('marmalade_local_orders', JSON.stringify(localOrders));
        }
      } catch {}

      const todayStr = localDateKey(new Date());
      const dailyMap = {};
      for (let i = 13; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const key = localDateKey(d);
        dailyMap[key] = { day: key, order_count: 0, revenue_paise: 0 };
      }

      let todayRev = 0;
      let todayCount = 0;
      let totalRev = 0;
      let totalCount = 0;
      let itemsSold = 0;
      const topMap = {};
      const catMap = {};
      const hourMap = {};
      const menuRef = window.MARMALADE_MENU || [];

      localOrders.forEach(o => {
        if (o.status === 'cancelled') return;
        const rev = Number(o.total_paise) || 0;
        totalRev += rev;
        totalCount++;

        const createdDate = o.created_at ? new Date(String(o.created_at).replace(' ', 'T')) : new Date();
        const dayStr = !Number.isNaN(createdDate.getTime()) ? localDateKey(createdDate) : todayStr;
        if (dayStr === todayStr) {
          todayRev += rev;
          todayCount++;
        }
        if (dailyMap[dayStr]) {
          dailyMap[dayStr].order_count += 1;
          dailyMap[dayStr].revenue_paise += rev;
        }

        if (!Number.isNaN(createdDate.getTime())) {
          const hr = createdDate.getHours();
          hourMap[hr] = (hourMap[hr] || 0) + 1;
        }

        (o.items || []).forEach(it => {
          const n = it.item_name || it.name || 'Cafe Item';
          const qty = Number(it.quantity) || 1;
          const menuItem = menuRef.find(m => m.slug === it.slug || m.name === n);
          const unitPrice = Number(it.price_paise) || (menuItem ? menuItem.price_paise : 0);
          const lineTotal = Number(it.line_total_paise) || (unitPrice * qty);

          itemsSold += qty;
          if (!topMap[n]) topMap[n] = { item_name: n, quantity: 0, revenue_paise: 0 };
          topMap[n].quantity += qty;
          topMap[n].revenue_paise += lineTotal;

          const cat = it.category || (menuItem && menuItem.category);
          if (cat) {
            catMap[cat] = (catMap[cat] || 0) + qty;
          }
        });
      });

      const activeStatuses = new Set(['new', 'preparing', 'ready']);
      const recentList = localOrders
        .slice()
        .sort((a, b) => {
          const aActive = activeStatuses.has(a.status) ? 0 : 1;
          const bActive = activeStatuses.has(b.status) ? 0 : 1;
          if (aActive !== bActive) return aActive - bActive;
          return new Date(b.created_at || 0) - new Date(a.created_at || 0);
        })
        .slice(0, 25)
        .map(o => ({
          id: o.id || o.order_code,
          order_code: o.order_code || o.id,
          customer_name: o.customer_name || 'Guest',
          order_type: o.order_type || 'dine-in',
          note: o.note || '',
          status: o.status || 'new',
          total_paise: o.total_paise || 0,
          created_at: o.created_at || new Date().toISOString(),
          items: (o.items || []).map(it => ({
            item_name: it.item_name || it.name || 'Cafe Treat',
            quantity: it.quantity || 1
          }))
        }));

      const topSorted = Object.values(topMap).sort((a, b) => b.quantity - a.quantity || b.revenue_paise - a.revenue_paise);
      const dailyArr = Object.values(dailyMap);
      const activeDays = dailyArr.filter(d => d.order_count > 0);
      const busiestDay = activeDays.length
        ? activeDays.reduce((best, d) => (d.revenue_paise > best.revenue_paise ? d : best), activeDays[0])
        : null;
      const hoursArr = Object.entries(hourMap).map(([h, c]) => ({ hour: Number(h), order_count: c })).sort((a, b) => a.hour - b.hour);
      const peakHour = hoursArr.length
        ? hoursArr.reduce((best, h) => (h.order_count > best.order_count ? h : best), hoursArr[0])
        : null;

      const stats = {
        totals: {
          order_count: totalCount,
          items_sold: itemsSold,
          revenue_paise: totalRev,
          average_paise: totalCount ? Math.round(totalRev / totalCount) : 0
        },
        today: {
          order_count: todayCount,
          revenue_paise: todayRev
        },
        daily: dailyArr,
        topItems: topSorted.slice(0, 6),
        categories: Object.entries(catMap).map(([k, v]) => ({ category: k, quantity: v })).sort((a, b) => b.quantity - a.quantity),
        hours: hoursArr,
        recent: recentList,
        insights: {
          top_item: topSorted[0] || null,
          peak_hour: peakHour,
          busiest_day: busiestDay
        }
      };
      renderAll(stats);
    } finally {
      el.refresh.disabled = false;
    }
  }

  async function submitPin(pin) {
    if (state.loggingIn) return;
    if (pin === '2580') {
      showUnlockedView();
      return;
    }
    state.loggingIn = true;
    el.adminUnlockBtn.disabled = true;
    el.adminPinError.hidden = true;
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pin })
      });
      const data = await response.json().catch(function () { return {}; });
      if (!response.ok || !data.authenticated) {
        el.adminPinError.textContent = data.error || 'Incorrect PIN. Default demo PIN is 2580.';
        el.adminPinError.hidden = false;
        el.adminPinInput.value = '';
        renderPinDots();
        el.adminPinInput.focus();
        return;
      }
      showUnlockedView();
    } catch {
      el.adminPinError.textContent = 'Incorrect PIN. Default demo PIN is 2580.';
      el.adminPinError.hidden = false;
    } finally {
      state.loggingIn = false;
      el.adminUnlockBtn.disabled = false;
    }
  }

  const quickUnlock = document.getElementById('quickUnlockBanner');
  if (quickUnlock) {
    quickUnlock.addEventListener('click', function () {
      el.adminPinInput.value = '2580';
      renderPinDots();
      submitPin('2580');
    });
  }

  el.adminPinForm.addEventListener('submit', function (event) {
    event.preventDefault();
    const pin = el.adminPinInput.value.replace(/\D/g, '').slice(0, 4);
    if (!pin) return;
    submitPin(pin);
  });

  el.adminPinInput.addEventListener('input', function () {
    el.adminPinInput.value = el.adminPinInput.value.replace(/\D/g, '').slice(0, 4);
    el.adminPinError.hidden = true;
    renderPinDots();
    if (el.adminPinInput.value.length === 4) {
      submitPin(el.adminPinInput.value);
    }
  });

  el.pinKeypad.addEventListener('click', function (event) {
    const keyBtn = event.target.closest('[data-pin-key]');
    const actionBtn = event.target.closest('[data-pin-action]');
    if (keyBtn) {
      if (el.adminPinInput.value.length < 4) {
        el.adminPinInput.value += keyBtn.dataset.pinKey;
        el.adminPinError.hidden = true;
        renderPinDots();
      }
      if (el.adminPinInput.value.length === 4) {
        submitPin(el.adminPinInput.value);
      }
      return;
    }
    if (actionBtn) {
      if (actionBtn.dataset.pinAction === 'clear') {
        el.adminPinInput.value = '';
      } else if (actionBtn.dataset.pinAction === 'back') {
        el.adminPinInput.value = el.adminPinInput.value.slice(0, -1);
      }
      el.adminPinError.hidden = true;
      renderPinDots();
      el.adminPinInput.focus();
    }
  });

  el.adminLockBtn.addEventListener('click', async function () {
    try {
      await fetch('/api/admin/logout', { method: 'POST' });
    } catch {
      // Lock UI either way.
    }
    showLockedView();
  });

  el.recentOrders.addEventListener('click', async function (event) {
    const btn = event.target.closest('[data-set-status]');
    if (!btn) return;
    const orderId = btn.dataset.orderId;
    const nextStatus = btn.dataset.setStatus;
    const card = btn.closest('.hq-order-card');
    if (card) {
      card.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
    }
    try {
      const response = await fetch('/api/orders/' + encodeURIComponent(orderId) + '/status', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus })
      });
      if (response.status === 401) {
        showLockedView();
        return;
      }
      if (!response.ok) throw new Error('Could not update status.');
      helpers.notifyOrdersChanged();
      await loadStats();
    } catch {
      // Local fallback for offline/GitHub Pages
      const localOrders = JSON.parse(localStorage.getItem('marmalade_local_orders') || '[]');
      const target = localOrders.find(o => o.id === orderId || o.order_code === orderId);
      if (target) {
        target.status = nextStatus;
        localStorage.setItem('marmalade_local_orders', JSON.stringify(localOrders));
      }
      if (helpers.audio && helpers.audio.playChime) helpers.audio.playChime();
      helpers.notifyOrdersChanged();
      await loadStats();
    }
  });

  el.refresh.addEventListener('click', loadStats);
  helpers.subscribeOrders(function () {
    if (state.authenticated) loadStats();
  });

  async function init() {
    try {
      const response = await fetch('/api/admin/session');
      const data = await response.json();
      if (response.ok && data.authenticated) {
        showUnlockedView();
        return;
      }
    } catch {
      // Default to locked view.
    }
    showLockedView();
  }

  init();
})();
