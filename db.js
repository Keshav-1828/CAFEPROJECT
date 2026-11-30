const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { menu, config } = require('./menu-data');

const dataDir = path.join(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });

const dbPath = process.env.DB_PATH ? path.resolve(process.env.DB_PATH) : path.join(dataDir, 'marmalade.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);

// Migrate legacy USD *_cents schema if an older database exists.
const menuCols = db.prepare("PRAGMA table_info('menu_items')").all();
if (menuCols.length && menuCols.some((c) => c.name === 'price_cents')) {
  db.exec(`
    PRAGMA foreign_keys = OFF;
    DROP TABLE IF EXISTS chat_messages;
    DROP TABLE IF EXISTS order_items;
    DROP TABLE IF EXISTS orders;
    DROP TABLE IF EXISTS menu_items;
    PRAGMA foreign_keys = ON;
  `);
}

// Add additive columns if upgrading an existing paise schema before creating indexes.
const existingOrderCols = db.prepare("PRAGMA table_info('orders')").all();
if (existingOrderCols.length && !existingOrderCols.some((c) => c.name === 'customer_token')) {
  db.exec("ALTER TABLE orders ADD COLUMN customer_token TEXT NOT NULL DEFAULT ''");
}

const existingChatCols = db.prepare("PRAGMA table_info('chat_messages')").all();
if (existingChatCols.length && !existingChatCols.some((c) => c.name === 'meta_json')) {
  db.exec('ALTER TABLE chat_messages ADD COLUMN meta_json TEXT');
}
if (existingChatCols.length && !existingChatCols.some((c) => c.name === 'customer_token')) {
  db.exec("ALTER TABLE chat_messages ADD COLUMN customer_token TEXT NOT NULL DEFAULT ''");
}

db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

const upsertMenu = db.prepare(`
  INSERT INTO menu_items (slug, name, description, price_paise, category, emoji, image, badge, is_available)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  ON CONFLICT(slug) DO UPDATE SET
    name = excluded.name,
    description = excluded.description,
    price_paise = excluded.price_paise,
    category = excluded.category,
    emoji = excluded.emoji,
    image = excluded.image,
    badge = excluded.badge,
    is_available = 1
`);

db.exec('BEGIN');
try {
  db.prepare('UPDATE menu_items SET is_available = 0').run();
  for (const item of menu) {
    upsertMenu.run(
      item.slug,
      item.name,
      item.description,
      item.price_paise,
      item.category,
      item.emoji,
      item.image,
      item.badge
    );
  }
  db.exec('COMMIT');
} catch (error) {
  db.exec('ROLLBACK');
  throw error;
}

function localStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

module.exports = { db, localStamp, menu, config };
