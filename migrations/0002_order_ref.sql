-- One row per order attempt: clicking the button twice for the same bag updates the row instead of adding one.
ALTER TABLE orders ADD COLUMN ref TEXT;
ALTER TABLE orders ADD COLUMN clicks INTEGER NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX IF NOT EXISTS orders_ref ON orders (ref);
