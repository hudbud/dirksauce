-- The Square order a checkout click created, to match saved orders to paid ones.
ALTER TABLE orders ADD COLUMN square_order_id TEXT;
