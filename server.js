const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { db, localStamp, config } = require('./db');

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const TAX_RATE = config.taxRate;
const OLLAMA_HOST = (process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/$/, '');
const PREFERRED_OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3.2:latest';
const ADMIN_PIN = String(process.env.ADMIN_PIN || '2580');

const CUSTOMER_COOKIE = 'marmalade_customer';
const ADMIN_COOKIE = 'marmalade_admin';
const adminSessions = new Set();
const sseClients = new Set();

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

const statusLabels = {
  new: 'just placed',
  preparing: 'being made',
  ready: 'ready for you',
  completed: 'completed',
  cancelled: 'cancelled'
};

const wholeInr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0
});

const exactInr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

function formatInr(paise) {
  const value = Math.round(Number(paise) || 0);
  return value % 100 === 0 ? wholeInr.format(value / 100) : exactInr.format(value / 100);
}

function parseCookies(req) {
  const header = String(req.headers.cookie || '');
  const cookies = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

function isValidToken(token) {
  return typeof token === 'string' && /^[a-zA-Z0-9_-]{12,80}$/.test(token);
}

function appendSetCookie(res, cookieStr) {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', cookieStr);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', existing.concat(cookieStr));
  } else {
    res.setHeader('Set-Cookie', [existing, cookieStr]);
  }
}

function ensureCustomerToken(req, res) {
  const cookies = parseCookies(req);
  let token = cookies[CUSTOMER_COOKIE];
  if (!isValidToken(token)) {
    token = 'cust-' + crypto.randomUUID();
    appendSetCookie(
      res,
      `${CUSTOMER_COOKIE}=${encodeURIComponent(token)}; Path=/; SameSite=Lax; Max-Age=31536000`
    );
  }
  return token;
}

function isAdminAuthenticated(req) {
  const cookies = parseCookies(req);
  const token = cookies[ADMIN_COOKIE];
  return Boolean(token && adminSessions.has(token));
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function broadcastOrderEvent(event, order) {
  const payload = JSON.stringify({ order });
  const frame = `event: ${event}\ndata: ${payload}\n\n`;
  for (const client of sseClients) {
    const isOwner = client.isAdmin;
    const isMatchingCustomer = Boolean(order.customer_token && client.customerToken === order.customer_token);
    if (!isOwner && !isMatchingCustomer) continue;
    try {
      client.res.write(frame);
    } catch {
      sseClients.delete(client);
    }
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error('That request is a little too big.'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error('That request was not valid JSON.'));
      }
    });
    req.on('error', reject);
  });
}

function getMenuItems() {
  return db.prepare('SELECT * FROM menu_items WHERE is_available = 1 ORDER BY category, id').all();
}

function getOrder(id) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!order) return null;
  order.items = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id').all(id);
  return order;
}

function getCustomerOrderByCode(code, customerToken) {
  const order = db.prepare(
    'SELECT * FROM orders WHERE UPPER(order_code) = UPPER(?) AND customer_token = ?'
  ).get(code, customerToken);
  if (!order) return null;
  order.items = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id').all(order.id);
  return order;
}

function getCustomerOrders(customerToken, limit = 50, status = '') {
  let rows;
  if (status) {
    rows = db.prepare(`
      SELECT * FROM orders
      WHERE customer_token = ? AND status = ?
      ORDER BY datetime(created_at) DESC, id DESC
      LIMIT ?
    `).all(customerToken, status, limit);
  } else {
    rows = db.prepare(`
      SELECT * FROM orders
      WHERE customer_token = ?
      ORDER BY datetime(created_at) DESC, id DESC
      LIMIT ?
    `).all(customerToken, limit);
  }

  return rows.map((order) => {
    order.items = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id').all(order.id);
    return order;
  });
}

function getAllOrdersForKitchen(limit = 25) {
  const rows = db.prepare(`
    SELECT * FROM orders
    ORDER BY
      CASE WHEN status IN ('new', 'preparing', 'ready') THEN 0 ELSE 1 END,
      datetime(created_at) DESC,
      id DESC
    LIMIT ?
  `).all(limit);

  return rows.map((order) => {
    order.items = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id').all(order.id);
    return order;
  });
}

function dateKey(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function getPublicSummary() {
  const row = db.prepare("SELECT COUNT(*) AS order_count FROM orders WHERE status != 'cancelled'").get();
  return { order_count: row ? row.order_count : 0 };
}

function getStats() {
  const totals = db.prepare(`
    SELECT
      COUNT(*) AS order_count,
      COALESCE(SUM(total_paise), 0) AS revenue_paise,
      COALESCE(ROUND(AVG(total_paise)), 0) AS average_paise
    FROM orders
    WHERE status != 'cancelled'
  `).get();

  const today = db.prepare(`
    SELECT
      COUNT(*) AS order_count,
      COALESCE(SUM(total_paise), 0) AS revenue_paise
    FROM orders
    WHERE status != 'cancelled' AND date(created_at) = date('now', 'localtime')
  `).get();

  const itemsSold = db.prepare(`
    SELECT COALESCE(SUM(oi.quantity), 0) AS quantity
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    WHERE o.status != 'cancelled'
  `).get();

  const dailyRows = db.prepare(`
    SELECT
      date(created_at) AS day,
      COUNT(*) AS order_count,
      COALESCE(SUM(total_paise), 0) AS revenue_paise
    FROM orders
    WHERE status != 'cancelled' AND date(created_at) >= date('now', 'localtime', '-13 days')
    GROUP BY date(created_at)
    ORDER BY day
  `).all();

  const dailyMap = new Map(dailyRows.map((row) => [row.day, row]));
  const daily = [];
  for (let i = 13; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    const key = dateKey(date);
    const row = dailyMap.get(key);
    daily.push({
      day: key,
      order_count: row ? row.order_count : 0,
      revenue_paise: row ? row.revenue_paise : 0
    });
  }

  const topItems = db.prepare(`
    SELECT
      oi.item_name,
      SUM(oi.quantity) AS quantity,
      SUM(oi.line_total_paise) AS revenue_paise
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    WHERE o.status != 'cancelled'
    GROUP BY oi.item_name
    ORDER BY quantity DESC, revenue_paise DESC
    LIMIT 6
  `).all();

  const categories = db.prepare(`
    SELECT
      m.category,
      SUM(oi.quantity) AS quantity,
      SUM(oi.line_total_paise) AS revenue_paise
    FROM order_items oi
    JOIN menu_items m ON m.id = oi.menu_item_id
    JOIN orders o ON o.id = oi.order_id
    WHERE o.status != 'cancelled'
    GROUP BY m.category
    ORDER BY quantity DESC
  `).all();

  const hours = db.prepare(`
    SELECT
      CAST(strftime('%H', created_at) AS INTEGER) AS hour,
      COUNT(*) AS order_count,
      COALESCE(SUM(total_paise), 0) AS revenue_paise
    FROM orders
    WHERE status != 'cancelled'
    GROUP BY hour
    ORDER BY hour
  `).all();

  const statuses = db.prepare(`
    SELECT status, COUNT(*) AS count
    FROM orders
    GROUP BY status
  `).all();

  const recent = getAllOrdersForKitchen(25);
  const activeDays = daily.filter((day) => day.order_count > 0);
  const busiestDay = activeDays.length
    ? activeDays.reduce((best, day) => (day.revenue_paise > best.revenue_paise ? day : best), activeDays[0])
    : null;
  const peakHour = hours.length
    ? hours.reduce((best, hour) => (hour.order_count > best.order_count ? hour : best), hours[0])
    : null;

  return {
    totals: {
      ...totals,
      items_sold: itemsSold.quantity
    },
    today,
    daily,
    topItems,
    categories,
    hours,
    statuses,
    recent,
    insights: {
      busiest_day: busiestDay,
      peak_hour: peakHour,
      top_item: topItems[0] || null
    }
  };
}

function placeOrder(body, customerToken) {
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) throw new Error('Your tray is empty. Add something tasty first.');

  const cleaned = [];
  let subtotal = 0;

  for (const line of items.slice(0, 30)) {
    const id = Number(line.id);
    const quantity = Math.max(1, Math.min(20, Number(line.quantity) || 1));
    const item = db.prepare('SELECT * FROM menu_items WHERE id = ? AND is_available = 1').get(id);
    if (!item) throw new Error('One of those items is no longer on the menu.');

    const lineTotal = item.price_paise * quantity;
    subtotal += lineTotal;
    cleaned.push({ item, quantity, lineTotal });
  }

  const tax = Math.round(subtotal * TAX_RATE);
  const total = subtotal + tax;
  const name = String(body.customerName || 'Guest').trim().slice(0, 40) || 'Guest';
  const orderType = body.orderType === 'takeaway' ? 'takeaway' : 'dine-in';
  const note = String(body.note || '').trim().slice(0, 160);
  const created = localStamp(new Date());

  db.exec('BEGIN');
  try {
    const info = db.prepare(`
      INSERT INTO orders
        (order_code, customer_token, customer_name, order_type, note, status, subtotal_paise, tax_paise, total_paise, created_at)
      VALUES (?, ?, ?, ?, ?, 'new', ?, ?, ?, ?)
    `).run(
      'TEMP-' + Date.now(),
      customerToken,
      name,
      orderType,
      note,
      subtotal,
      tax,
      total,
      created
    );

    const orderId = Number(info.lastInsertRowid);
    const code = 'MM-' + (3000 + orderId);
    db.prepare('UPDATE orders SET order_code = ? WHERE id = ?').run(code, orderId);

    const insertItem = db.prepare(`
      INSERT INTO order_items
        (order_id, menu_item_id, item_name, unit_price_paise, quantity, line_total_paise)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    for (const line of cleaned) {
      insertItem.run(
        orderId,
        line.item.id,
        line.item.name,
        line.item.price_paise,
        line.quantity,
        line.lineTotal
      );
    }

    db.exec('COMMIT');
    const createdOrder = getOrder(orderId);
    broadcastOrderEvent('order-created', createdOrder);
    return createdOrder;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function isChatModel(entry) {
  if (!entry || !entry.name) return false;
  if (Array.isArray(entry.details?.families) && entry.details.families.length === 0) return false;
  if (Array.isArray(entry.capabilities)) {
    return entry.capabilities.includes('completion');
  }
  return !entry.name.toLowerCase().includes('embed');
}

async function fetchOllamaStatus() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetch(`${OLLAMA_HOST}/api/tags`, { signal: controller.signal });
    if (!response.ok) {
      return { available: false, host: OLLAMA_HOST, defaultModel: PREFERRED_OLLAMA_MODEL, models: [] };
    }
    const data = await response.json();
    const rawModels = Array.isArray(data.models) ? data.models : [];
    const chatModels = rawModels.filter(isChatModel).map((m) => ({
      name: m.name,
      parameterSize: m.details?.parameter_size || '',
      family: m.details?.family || ''
    }));
    const preferred = chatModels.find((m) => m.name === PREFERRED_OLLAMA_MODEL)
      || chatModels.find((m) => m.name.startsWith('llama3.2'))
      || chatModels[0];

    return {
      available: true,
      host: OLLAMA_HOST,
      defaultModel: preferred ? preferred.name : PREFERRED_OLLAMA_MODEL,
      models: chatModels
    };
  } catch {
    return { available: false, host: OLLAMA_HOST, defaultModel: PREFERRED_OLLAMA_MODEL, models: [] };
  } finally {
    clearTimeout(timer);
  }
}

function resolveMenuItem(slugOrName, menuItems) {
  if (!slugOrName) return null;
  const raw = String(slugOrName).trim().toLowerCase();
  return menuItems.find((item) => item.slug.toLowerCase() === raw)
    || menuItems.find((item) => item.name.toLowerCase() === raw)
    || menuItems.find((item) => item.name.toLowerCase().includes(raw) || raw.includes(item.slug.replaceAll('-', ' ')))
    || null;
}

function buildAuthoritativeCart(rawCart, menuItems) {
  const itemsById = new Map(menuItems.map((m) => [Number(m.id), m]));
  const itemsBySlug = new Map(menuItems.map((m) => [m.slug, m]));
  const rawItems = Array.isArray(rawCart?.items) ? rawCart.items : [];
  const lines = [];
  let subtotal = 0;

  for (const entry of rawItems) {
    const item = itemsById.get(Number(entry.id)) || itemsBySlug.get(entry.slug);
    if (!item) continue;
    const quantity = Math.max(1, Math.min(20, Number(entry.quantity) || 1));
    const lineTotal = item.price_paise * quantity;
    subtotal += lineTotal;
    lines.push({ item, quantity, lineTotal });
  }

  const tax = Math.round(subtotal * TAX_RATE);
  return {
    lines,
    subtotal_paise: subtotal,
    tax_paise: tax,
    total_paise: subtotal + tax,
    orderType: rawCart?.orderType === 'takeaway' ? 'takeaway' : 'dine-in',
    customerName: String(rawCart?.customerName || '').trim().slice(0, 40),
    note: String(rawCart?.note || '').trim().slice(0, 160)
  };
}

function formatTrayText(lines, subtotal, tax, total) {
  if (!lines.length) return 'Your tray is empty right now. Tell me what sounds good and I will add it!';
  return 'In your tray:\n' + lines.map((line) => (
    `• ${line.quantity} × ${line.item.name} — ${formatInr(line.lineTotal)}`
  )).join('\n') + `\n\nSubtotal: ${formatInr(subtotal)} · ${config.taxLabel}: ${formatInr(tax)} · Total: ${formatInr(total)}`;
}

function pairingSuggestions(menuItems, excludeIds) {
  const excluded = new Set(excludeIds.map(Number));
  const pool = menuItems.filter((item) => !excluded.has(Number(item.id)));
  const bakery = pool.find((item) => item.category === 'Bakery');
  const drink = pool.find((item) => item.category === 'Coffee' || item.category === 'Chai & Coolers');
  const allday = pool.find((item) => item.category === 'All-day');
  return [bakery, drink, allday].filter(Boolean).slice(0, 2);
}

const CHAT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    action: {
      type: 'string',
      enum: ['chat', 'add', 'remove', 'clear', 'place_order', 'check_status', 'show_tray']
    },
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
    order_type: {
      type: 'string',
      enum: ['', 'dine-in', 'takeaway']
    },
    customer_name: { type: 'string' },
    note: { type: 'string' },
    suggest_slugs: {
      type: 'array',
      items: { type: 'string' }
    },
    reply: { type: 'string' }
  },
  required: ['action', 'items', 'order_type', 'customer_name', 'note', 'suggest_slugs', 'reply']
};

async function askOllamaForReply({ sessionId, customerToken, message, requestedModel, rawCart }) {
  const ollama = await fetchOllamaStatus();
  if (!ollama.available) {
    const err = new Error(`Local Ollama is not reachable at ${OLLAMA_HOST}. Start it with "ollama serve" to chat with Nib.`);
    err.statusCode = 503;
    err.ollamaDown = true;
    throw err;
  }

  const chosenModel = ollama.models.some((m) => m.name === requestedModel)
    ? requestedModel
    : ollama.defaultModel;

  const menuItems = getMenuItems();
  const cart = buildAuthoritativeCart(rawCart, menuItems);

  const codeMatch = String(message || '').match(/\b(MM-\d+)\b/i);
  const trackedOrder = codeMatch
    ? getCustomerOrderByCode(codeMatch[1], customerToken)
    : getCustomerOrders(customerToken, 1)[0] || null;

  const historyRows = customerToken
    ? db.prepare(`
        SELECT role, content
        FROM chat_messages
        WHERE customer_token = ?
        ORDER BY id DESC
        LIMIT 8
      `).all(customerToken).reverse()
    : [];

  const history = historyRows
    .filter((row, idx) => !(idx === historyRows.length - 1 && row.role === 'user' && row.content === message))
    .map((row) => ({
      role: row.role === 'user' ? 'user' : 'assistant',
      content: row.content
    }));

  const menuLines = menuItems.map((item) => (
    `- ${item.slug} | ${item.name} | ${item.category} | ${formatInr(item.price_paise)}${item.badge ? ` (${item.badge})` : ''} — ${item.description}`
  )).join('\n');

  const cartLines = cart.lines.length
    ? cart.lines.map((l) => `- ${l.quantity} × ${l.item.name} (${l.item.slug}) = ${formatInr(l.lineTotal)}`).join('\n') +
      `\nTray Subtotal: ${formatInr(cart.subtotal_paise)}, ${config.taxLabel}: ${formatInr(cart.tax_paise)}, Total: ${formatInr(cart.total_paise)}, Type: ${cart.orderType}, Name: ${cart.customerName || 'Guest'}`
    : 'Empty tray.';

  const orderContext = trackedOrder
    ? `${trackedOrder.order_code} | status: ${statusLabels[trackedOrder.status] || trackedOrder.status} (${trackedOrder.status}) | ${trackedOrder.order_type} for ${trackedOrder.customer_name} | Total: ${formatInr(trackedOrder.total_paise)} | Items: ${(trackedOrder.items || []).map((i) => `${i.quantity}× ${i.item_name}`).join(', ')}`
    : 'No orders placed yet in this browser.';

  const systemPrompt = `You are Nib, the warm, witty cafe concierge at ${config.name} Cafe in ${config.addressLine2}.
Cafe details:
- Address: ${config.addressLine1}, ${config.addressLine2}. ${config.landmark}
- Hours: ${config.hoursDisplay} daily (last orders 30 mins before closing).
- Phone: ${config.phoneDisplay} | Email: ${config.email}
- Currency: Indian Rupees (₹), ${config.taxLabel} applies.
- Allergens: Our kitchen handles dairy, gluten, nuts, and eggs; tell guests to check severe allergies with the counter team.

Live Menu (ONLY use exact slugs listed here):
${menuLines}

Customer's Current Tray:
${cartLines}

Customer's Latest Order (from browser cookie):
${orderContext}

Choose EXACTLY ONE action:
- "add": user wants to add specific menu items to their tray ("get me two chais", "add a bun", "i want a latte"). NEVER pick "place_order" when adding items for the first time.
- "remove": user asks to remove/take off/reduce items in their tray.
- "clear": user asks to empty/clear/reset their tray.
- "place_order": ONLY when user explicitly says to place/confirm/checkout/submit their order now ("place my order", "checkout", "confirm", "send it").
- "check_status": user asks where their order is or asks to track an order.
- "show_tray": user asks what is currently in their tray.
- "chat": greetings, menu browsing, recommendations, hours, location, dietary questions, or small talk.

JSON rules:
- items: array of {slug, quantity} for "add" or "remove" ONLY. Empty [] otherwise.
- order_type: "takeaway" or "dine-in" ONLY if user explicitly requests a change, else "".
- customer_name: customer's name ONLY if explicitly stated in this message, else "".
- note: special prep note ONLY if explicitly stated (e.g. "less sugar", "oat milk"), else "".
- suggest_slugs: 0 to 4 valid slugs from the menu for clickable suggestions (empty [] for place_order/check_status/clear).
- reply: concise, friendly 1-3 sentence plain-text response grounded strictly in the menu, tray, and order facts above.

Examples:
User: "get me two masala chais and a cardamom bun" -> {"action":"add","items":[{"slug":"kesar-masala-chai","quantity":2},{"slug":"elaichi-cardamom-bun","quantity":1}],"order_type":"","customer_name":"","note":"","suggest_slugs":["bombay-grilled-cheese"],"reply":"Lovely! Adding 2 × Kesar Masala Chai and 1 × Elaichi Cardamom Bun to your tray. Would you like anything else, or shall I place it?"}
User: "what's good today?" -> {"action":"chat","items":[],"order_type":"","customer_name":"","note":"","suggest_slugs":["chikmagalur-jaggery-latte","elaichi-cardamom-bun","bombay-grilled-cheese"],"reply":"Our Chikmagalur Jaggery Latte and Elaichi Cardamom Bun are huge favourites today, and the Bombay Masala Grilled Cheese is crisp and comforting!"}
User: "place my takeaway order for Aarav" -> {"action":"place_order","items":[],"order_type":"takeaway","customer_name":"Aarav","note":"","suggest_slugs":[],"reply":"Sending your takeaway order for Aarav straight to the kitchen!"}`;

  const payload = {
    model: chosenModel,
    stream: false,
    format: CHAT_RESPONSE_SCHEMA,
    messages: [
      { role: 'system', content: systemPrompt },
      ...history,
      { role: 'user', content: message }
    ],
    options: {
      temperature: 0.25
    }
  };
  if (chosenModel.toLowerCase().includes('qwen3')) {
    payload.think = false;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  let llmData;
  try {
    const response = await fetch(`${OLLAMA_HOST}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Ollama returned ${response.status}: ${errText || 'request failed'}`);
    }
    llmData = await response.json();
  } finally {
    clearTimeout(timer);
  }

  let parsed;
  try {
    parsed = JSON.parse(llmData?.message?.content || '{}');
  } catch {
    parsed = {
      action: 'chat',
      items: [],
      order_type: '',
      customer_name: '',
      note: '',
      suggest_slugs: [],
      reply: String(llmData?.message?.content || "I'm here! Tell me what sounds good from our Bengaluru menu.").trim()
    };
  }

  let action = ['chat', 'add', 'remove', 'clear', 'place_order', 'check_status', 'show_tray'].includes(parsed.action)
    ? parsed.action
    : 'chat';

  const validatedItems = [];
  if (Array.isArray(parsed.items)) {
    for (const entry of parsed.items) {
      const menuItem = resolveMenuItem(entry?.slug, menuItems);
      if (!menuItem) continue;
      const qty = Math.max(1, Math.min(20, Number(entry?.quantity) || 1));
      const existing = validatedItems.find((x) => x.item.id === menuItem.id);
      if (existing) existing.quantity = Math.min(20, existing.quantity + qty);
      else validatedItems.push({ item: menuItem, quantity: qty });
    }
  }

  const validSuggestions = [];
  if (Array.isArray(parsed.suggest_slugs)) {
    for (const slug of parsed.suggest_slugs) {
      const menuItem = resolveMenuItem(slug, menuItems);
      if (menuItem && !validSuggestions.some((s) => s.id === menuItem.id)) {
        validSuggestions.push(menuItem);
      }
      if (validSuggestions.length >= 4) break;
    }
  }

  let reply = String(parsed.reply || '').trim() || 'Tell me what sounds good!';
  let meta = null;
  const orderType = parsed.order_type === 'takeaway' || parsed.order_type === 'dine-in' ? parsed.order_type : '';
  const customerName = String(parsed.customer_name || '').trim().slice(0, 40);
  const note = String(parsed.note || '').trim().slice(0, 160);

  if (action === 'add') {
    if (!validatedItems.length) {
      action = 'chat';
      const fallbackSugs = validSuggestions.length ? validSuggestions : menuItems.slice(0, 3);
      meta = { type: 'suggestions', items: fallbackSugs };
    } else {
      const nextMap = new Map(cart.lines.map((l) => [Number(l.item.id), { item: l.item, quantity: l.quantity }]));
      for (const add of validatedItems) {
        const prev = nextMap.get(Number(add.item.id));
        if (prev) prev.quantity = Math.min(20, prev.quantity + add.quantity);
        else nextMap.set(Number(add.item.id), { item: add.item, quantity: add.quantity });
      }
      let nextSubtotal = 0;
      let nextCount = 0;
      for (const line of nextMap.values()) {
        nextSubtotal += line.item.price_paise * line.quantity;
        nextCount += line.quantity;
      }
      const nextTax = Math.round(nextSubtotal * TAX_RATE);
      const nextTotal = nextSubtotal + nextTax;
      const addedText = validatedItems.map((x) => `${x.quantity} × ${x.item.name}`).join(' and ');
      reply = `Added ${addedText} to your tray. That's ${nextCount} item${nextCount === 1 ? '' : 's'}, ${formatInr(nextTotal)} incl. ${config.taxLabel}. Anything else, or shall I place your order?`;
      const pairings = validSuggestions.filter((s) => !validatedItems.some((a) => a.item.id === s.id)).slice(0, 2);
      const finalPairings = pairings.length ? pairings : pairingSuggestions(menuItems, Array.from(nextMap.keys()));
      if (finalPairings.length) meta = { type: 'suggestions', items: finalPairings };
    }
  } else if (action === 'remove') {
    if (!cart.lines.length) {
      action = 'chat';
      reply = 'Your tray is already empty right now. Tell me what you would like to add!';
      meta = { type: 'suggestions', items: menuItems.slice(0, 3) };
    } else {
      const removedNames = [];
      for (const rem of validatedItems) {
        if (cart.lines.some((l) => Number(l.item.id) === Number(rem.item.id))) {
          removedNames.push(rem.item.name);
        }
      }
      if (!removedNames.length) {
        action = 'chat';
        reply = `I didn't spot that in your tray. ${formatTrayText(cart.lines, cart.subtotal_paise, cart.tax_paise, cart.total_paise)}`;
      } else {
        reply = `Took ${removedNames.join(' and ')} out of your tray. Anything else?`;
      }
    }
  } else if (action === 'clear') {
    if (!cart.lines.length) {
      reply = 'Your tray is already empty — fresh slate!';
    } else {
      reply = 'Tray cleared. Fresh start, clean slate — what sounds good?';
    }
  } else if (action === 'show_tray') {
    reply = formatTrayText(cart.lines, cart.subtotal_paise, cart.tax_paise, cart.total_paise);
  } else if (action === 'check_status') {
    if (!trackedOrder) {
      reply = 'You have not placed an order in this browser yet. Tell me what sounds good and I will start a tray for you!';
      meta = { type: 'suggestions', items: menuItems.slice(0, 3) };
    } else {
      const label = statusLabels[trackedOrder.status] || trackedOrder.status;
      reply = `Order ${trackedOrder.order_code} is ${label} — a ${trackedOrder.order_type} order for ${trackedOrder.customer_name} (${formatInr(trackedOrder.total_paise)}).`;
      meta = { type: 'order', order: trackedOrder };
    }
  } else if (action === 'place_order') {
    if (!cart.lines.length) {
      action = 'chat';
      reply = 'Your tray is empty! Tell me what sounds good first so I can add it to your order.';
      meta = { type: 'suggestions', items: menuItems.slice(0, 3) };
    }
  } else {
    if (validSuggestions.length) {
      meta = { type: 'suggestions', items: validSuggestions };
    }
  }

  return {
    action,
    items: validatedItems.map((x) => ({
      id: x.item.id,
      slug: x.item.slug,
      name: x.item.name,
      quantity: x.quantity
    })),
    order_type: orderType,
    customer_name: customerName,
    note,
    reply,
    meta,
    model: chosenModel,
    poweredBy: 'ollama'
  };
}

async function handleApi(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean);
  const customerToken = ensureCustomerToken(req, res);
  const isAdmin = isAdminAuthenticated(req);

  if (req.method === 'GET' && url.pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive'
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    const client = { res, customerToken, isAdmin };
    sseClients.add(client);
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(client);
      }
    }, 25000);
    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(client);
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/health') {
    const ollama = await fetchOllamaStatus();
    return sendJson(res, 200, {
      ok: true,
      cafe: config.name,
      city: config.city,
      currency: config.currency,
      taxRate: config.taxRate,
      ollama
    });
  }

  if (req.method === 'GET' && url.pathname === '/api/config') {
    const ollama = await fetchOllamaStatus();
    return sendJson(res, 200, { config, ollama });
  }

  if (req.method === 'GET' && url.pathname === '/api/public/summary') {
    return sendJson(res, 200, getPublicSummary());
  }

  if (req.method === 'GET' && url.pathname === '/api/ollama/models') {
    const ollama = await fetchOllamaStatus();
    return sendJson(res, 200, ollama);
  }

  if (req.method === 'GET' && url.pathname === '/api/admin/session') {
    return sendJson(res, 200, { authenticated: isAdmin });
  }

  if (req.method === 'POST' && url.pathname === '/api/admin/login') {
    const body = await readBody(req);
    const supplied = String(body.pin || '').trim();
    const expectedBuf = Buffer.from(ADMIN_PIN);
    const suppliedBuf = Buffer.from(supplied);
    const match = expectedBuf.length === suppliedBuf.length
      && crypto.timingSafeEqual(expectedBuf, suppliedBuf);

    if (!match) {
      return sendJson(res, 401, { error: 'Incorrect PIN. Please try again.', authenticated: false });
    }

    const adminToken = 'adm-' + crypto.randomUUID();
    adminSessions.add(adminToken);
    appendSetCookie(
      res,
      `${ADMIN_COOKIE}=${encodeURIComponent(adminToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200`
    );
    return sendJson(res, 200, { ok: true, authenticated: true });
  }

  if (req.method === 'POST' && url.pathname === '/api/admin/logout') {
    const cookies = parseCookies(req);
    if (cookies[ADMIN_COOKIE]) adminSessions.delete(cookies[ADMIN_COOKIE]);
    appendSetCookie(
      res,
      `${ADMIN_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
    );
    return sendJson(res, 200, { ok: true, authenticated: false });
  }

  if (req.method === 'GET' && url.pathname === '/api/menu') {
    return sendJson(res, 200, { menu: getMenuItems(), config });
  }

  if (req.method === 'GET' && url.pathname === '/api/orders') {
    const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit')) || 50));
    const status = String(url.searchParams.get('status') || '');
    return sendJson(res, 200, {
      orders: getCustomerOrders(customerToken, limit, status),
      customerTracked: true
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/orders') {
    const body = await readBody(req);
    const order = placeOrder(body, customerToken);
    return sendJson(res, 201, { order });
  }

  if (parts[0] === 'api' && parts[1] === 'orders' && parts[2] && req.method === 'GET') {
    const order = getOrder(Number(parts[2]));
    if (!order) return sendJson(res, 404, { error: 'That order could not be found.' });
    if (!isAdmin && order.customer_token !== customerToken) {
      return sendJson(res, 403, { error: 'That order belongs to another browser session.' });
    }
    return sendJson(res, 200, { order });
  }

  if (parts[0] === 'api' && parts[1] === 'orders' && parts[2] && parts[3] === 'status' && req.method === 'PATCH') {
    if (!isAdmin) {
      return sendJson(res, 401, { error: 'Admin PIN required to update order status.' });
    }
    const body = await readBody(req);
    const allowed = ['new', 'preparing', 'ready', 'completed', 'cancelled'];
    if (!allowed.includes(body.status)) return sendJson(res, 400, { error: 'Unknown order status.' });

    const orderId = Number(parts[2]);
    const exists = db.prepare('SELECT id FROM orders WHERE id = ?').get(orderId);
    if (!exists) return sendJson(res, 404, { error: 'That order could not be found.' });

    db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(body.status, orderId);
    const updated = getOrder(orderId);
    broadcastOrderEvent('order-updated', updated);
    return sendJson(res, 200, { order: updated });
  }

  if (req.method === 'GET' && url.pathname === '/api/stats') {
    if (!isAdmin) {
      return sendJson(res, 401, { error: 'Admin PIN required to access Cafe HQ.' });
    }
    return sendJson(res, 200, { stats: getStats() });
  }

  if (req.method === 'GET' && url.pathname === '/api/chat') {
    const rows = db.prepare(`
      SELECT id, role, content, meta_json, created_at
      FROM chat_messages
      WHERE customer_token = ?
      ORDER BY id ASC
      LIMIT 80
    `).all(customerToken);
    const messages = rows.map((row) => {
      let meta = null;
      if (row.meta_json) {
        try {
          meta = JSON.parse(row.meta_json);
        } catch {
          meta = null;
        }
      }
      return {
        id: row.id,
        role: row.role,
        content: row.content,
        meta,
        created_at: row.created_at
      };
    });
    return sendJson(res, 200, { messages });
  }

  if (req.method === 'POST' && url.pathname === '/api/chat') {
    const body = await readBody(req);
    const session = String(body.sessionId || '').slice(0, 80) || customerToken;
    const role = body.role === 'user' ? 'user' : 'bot';
    const content = String(body.content || '').trim().slice(0, 1500);
    if (!content) return sendJson(res, 400, { error: 'Missing chat message.' });

    const metaJson = body.meta ? JSON.stringify(body.meta).slice(0, 16000) : null;
    const stamp = localStamp(new Date());
    const info = db.prepare(`
      INSERT INTO chat_messages (session_id, customer_token, role, content, meta_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(session, customerToken, role, content, metaJson, stamp);

    return sendJson(res, 201, {
      message: {
        id: Number(info.lastInsertRowid),
        role,
        content,
        meta: body.meta || null,
        created_at: stamp
      }
    });
  }

  if (req.method === 'POST' && url.pathname === '/api/chat/reply') {
    const body = await readBody(req);
    const sessionId = String(body.sessionId || '').slice(0, 80) || customerToken;
    const message = String(body.message || '').trim().slice(0, 500);
    if (!message) return sendJson(res, 400, { error: 'Missing message for Nib.' });

    const result = await askOllamaForReply({
      sessionId,
      customerToken,
      message,
      requestedModel: String(body.model || '').trim(),
      rawCart: body.cart || {}
    });
    return sendJson(res, 200, result);
  }

  if (req.method === 'DELETE' && url.pathname === '/api/chat') {
    db.prepare('DELETE FROM chat_messages WHERE customer_token = ?').run(customerToken);
    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 404, { error: 'That API route does not exist.' });
}

function serveFile(req, res, pathname) {
  let safePath = decodeURIComponent(pathname);
  if (safePath === '/') safePath = '/index.html';
  if (!path.extname(safePath)) safePath += '.html';

  const filePath = path.normalize(path.join(ROOT, safePath));
  if (!filePath.startsWith(ROOT) || filePath.includes(`${path.sep}_archive${path.sep}`) || filePath.includes(`${path.sep}data${path.sep}`)) {
    res.writeHead(403);
    return res.end('Nope.');
  }

  if (path.extname(filePath) === '.html') {
    ensureCustomerToken(req, res);
  }

  fs.readFile(filePath, (error, file) => {
    if (error) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end('<h1>404 — this page went out for filter kaapi.</h1><p><a href="/">Back to Marmalade</a></p>');
    }
    const ext = path.extname(filePath);
    const noCache = ext === '.html' || ext === '.css' || ext === '.js';
    res.writeHead(200, {
      'Content-Type': types[ext] || 'application/octet-stream',
      'Cache-Control': noCache ? 'no-cache, must-revalidate' : 'public, max-age=3600'
    });
    res.end(file);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (url.pathname.startsWith('/api/')) {
    try {
      await handleApi(req, res, url);
    } catch (error) {
      sendJson(res, error.statusCode || 400, {
        error: error.message || 'Something went wrong.',
        ollamaDown: Boolean(error.ollamaDown)
      });
    }
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405);
    return res.end('Method not allowed');
  }

  serveFile(req, res, url.pathname);
});

server.listen(PORT, () => {
  console.log(`\n  ☕  Marmalade (${config.city}) is open at http://localhost:${PORT}\n`);
});
