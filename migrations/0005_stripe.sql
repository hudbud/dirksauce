-- The Stripe PaymentIntent (pi_...) a checkout created.
ALTER TABLE orders ADD COLUMN stripe_payment_id TEXT;
