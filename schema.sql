-- ============================================================
--  MARMALADE CAFE (BENGALURU, INDIA) - DATABASE
--  Every order, every line item and every chat message is saved
--  here. All amounts are stored in INR paise (100 paise = ₹1).
-- ============================================================

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- The things we sell.
CREATE TABLE IF NOT EXISTS menu_items (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  slug           TEXT NOT NULL UNIQUE,
  name           TEXT NOT NULL,
  description    TEXT NOT NULL,
  price_paise    INTEGER NOT NULL CHECK (price_paise > 0),
  category       TEXT NOT NULL,
  emoji          TEXT NOT NULL DEFAULT '☕',
  image          TEXT NOT NULL DEFAULT '',
  badge          TEXT,
  is_available   INTEGER NOT NULL DEFAULT 1,
  created_at     TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- One row for every order that gets placed, scoped to browser customer_token.
CREATE TABLE IF NOT EXISTS orders (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  order_code     TEXT NOT NULL UNIQUE,
  customer_token TEXT NOT NULL DEFAULT '',
  customer_name  TEXT NOT NULL DEFAULT 'Guest',
  order_type     TEXT NOT NULL DEFAULT 'dine-in'
                 CHECK (order_type IN ('dine-in', 'takeaway')),
  note           TEXT,
  status         TEXT NOT NULL DEFAULT 'new'
                 CHECK (status IN ('new', 'preparing', 'ready', 'completed', 'cancelled')),
  subtotal_paise INTEGER NOT NULL,
  tax_paise      INTEGER NOT NULL,
  total_paise    INTEGER NOT NULL,
  created_at     TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- The individual drinks and plates inside each order.
CREATE TABLE IF NOT EXISTS order_items (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id         INTEGER NOT NULL,
  menu_item_id     INTEGER NOT NULL,
  item_name        TEXT NOT NULL,
  unit_price_paise INTEGER NOT NULL,
  quantity         INTEGER NOT NULL CHECK (quantity > 0),
  line_total_paise INTEGER NOT NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (menu_item_id) REFERENCES menu_items(id)
);

-- The conversation with Nib, saved per browser session/cookie.
CREATE TABLE IF NOT EXISTS chat_messages (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id     TEXT NOT NULL,
  customer_token TEXT NOT NULL DEFAULT '',
  role           TEXT NOT NULL CHECK (role IN ('user', 'bot')),
  content        TEXT NOT NULL,
  meta_json      TEXT,
  created_at     TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_customer_token ON orders(customer_token, created_at);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages(session_id, id);
