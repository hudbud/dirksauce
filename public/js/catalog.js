// Single source of truth for products and prices.
// The page uses it to render the shop; the Cloudflare Worker (src/worker.js)
// uses the same file to price the cart server-side, so prices can't be tampered with.
export const STORE = {
  currency: 'USD',
  freeShippingAt: 36, // dollars
  flatShipping: 6, // dollars, charged below freeShippingAt
  variants: {
    original: {
      name: 'Original',
      blurb: 'The yellow label. All purpose.',
      packs: { 1: { price: 12 }, 3: { price: 33 }, 6: { price: 60 } },
    },
    holiday: {
      name: 'Holiday Run',
      blurb: 'Limited batch. Hat season.',
      badge: 'Limited',
      packs: { 1: { price: 14 }, 3: { price: 39 }, 6: { price: 72 } },
    },
  },
  packLabels: { 1: 'Single', 3: '3-pack', 6: '6-pack' },
};
