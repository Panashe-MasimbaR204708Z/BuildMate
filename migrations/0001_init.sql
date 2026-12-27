-- Phase 1 schema: products, contact messages, rate-limit counters.

CREATE TABLE products (
  id            TEXT PRIMARY KEY,
  slug          TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  category      TEXT NOT NULL CHECK (category IN ('timber','sheet-materials','masonry','paint-finishes','fixings')),
  summary       TEXT NOT NULL,
  description   TEXT NOT NULL,
  price_cents   INTEGER NOT NULL CHECK (price_cents >= 0),
  unit          TEXT NOT NULL,
  specs_json    TEXT NOT NULL DEFAULT '[]',
  image_key     TEXT NOT NULL,
  volume_cuft   REAL,
  is_featured   INTEGER NOT NULL DEFAULT 0,
  is_active     INTEGER NOT NULL DEFAULT 1,
  sort_order    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_products_category ON products (category, sort_order);

CREATE TABLE contact_messages (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  email       TEXT NOT NULL,
  topic       TEXT NOT NULL,
  message     TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Fixed-window counters. `key` is a scope plus a salted hash of the client IP.
CREATE TABLE rate_limits (
  key     TEXT NOT NULL,
  window  TEXT NOT NULL,
  count   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window)
);
