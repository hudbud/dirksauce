-- Orders captured when someone clicks "Email my order", in case the email never gets sent.
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),  -- UTC
  name TEXT,                 -- optional, typed by the customer
  contact TEXT,              -- optional email or phone, typed by the customer
  items TEXT NOT NULL,       -- e.g. "2 x 5 oz Bottle ($24); 1 x Holiday Gift Box ($25)"
  bottles INTEGER NOT NULL,
  subtotal REAL NOT NULL,    -- dollars, before shipping, priced by the server
  items_json TEXT NOT NULL,
  holiday INTEGER NOT NULL DEFAULT 0,
  country TEXT,
  city TEXT,
  ip_hash TEXT               -- salted hash, only to slow down spam
);
CREATE INDEX IF NOT EXISTS orders_created ON orders (created_at);
CREATE INDEX IF NOT EXISTS orders_ip ON orders (ip_hash, created_at);
