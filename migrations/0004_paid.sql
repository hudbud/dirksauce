-- 1 when the customer paid on the site itself (Apple Pay / Google Pay / card form).
ALTER TABLE orders ADD COLUMN paid INTEGER DEFAULT 0;
