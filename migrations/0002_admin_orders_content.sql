-- Phase 2: admin sessions, editable site content, orders.

-- Only a SHA-256 hash of the session token is stored.
CREATE TABLE admin_sessions (
  token_hash  TEXT PRIMARY KEY,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at  TEXT NOT NULL
);

CREATE TABLE site_content (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE orders (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  number             TEXT NOT NULL UNIQUE,
  -- Random id used in customer-facing URLs, so order numbers cannot be guessed.
  public_id          TEXT NOT NULL UNIQUE,
  customer_name      TEXT NOT NULL,
  customer_email     TEXT NOT NULL,
  payment_method     TEXT NOT NULL CHECK (payment_method IN ('card','cash')),
  status             TEXT NOT NULL CHECK (status IN ('pending','paid','awaiting_collection','collected','cancelled')),
  total_cents        INTEGER NOT NULL CHECK (total_cents >= 0),
  stripe_session_id  TEXT,
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at            TEXT
);

CREATE INDEX idx_orders_created ON orders (created_at);
CREATE INDEX idx_orders_status ON orders (status);

CREATE TABLE order_items (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id          INTEGER NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  kind              TEXT NOT NULL CHECK (kind IN ('product','sample')),
  product_id        TEXT,
  name              TEXT NOT NULL,
  unit              TEXT NOT NULL,
  unit_price_cents  INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  qty               INTEGER NOT NULL CHECK (qty >= 1),
  volume_cuft       REAL
);

CREATE INDEX idx_order_items_order ON order_items (order_id);
