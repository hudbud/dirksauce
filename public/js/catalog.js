// Products, prices and where orders go. Edit here; the page re-renders from this.
export const STORE = {
  currency: 'USD',
  orderEmail: 'dirk@dirksauce.com',
  instagram: 'https://instagram.com/dirkssauce',
  // Shipping: one charge per order, at the highest rate of anything in it (see each variant's
  // `shipping`). Free once the subtotal reaches freeOver (0 = never free).
  shipping: { flat: 6, freeOver: 0 },
  variants: {
    holiday: {
      name: 'Holiday Gift Box',
      size: 'gift box',
      price: 25,
      blurb: 'One of each, both in the holiday label. Hats on.',
      badge: 'Limited',
      soldOut: true, // set to false to sell it again
      shipping: 9, // bigger box
    },
    batch17: {
      name: '5 oz Bottle',
      size: '5 oz shaker',
      price: 12,
      blurb: 'Batch 17. Our most popular size.',
      holidayBadge: 'Limited', // holiday label in holiday mode
    },
    dropper: {
      name: '2 oz Dropper',
      size: '2 oz dropper',
      price: 5,
      blurb: 'Pocket size, for the car or bag.',
      holidayBadge: 'Limited',
    },
  },
};

// Shipping for an order: variantIds is the list of variant ids in the bag.
export function shippingFor(variantIds, subtotal) {
  const s = STORE.shipping || {};
  if (!variantIds.length || (s.freeOver && subtotal >= s.freeOver)) return 0;
  return Math.max(...variantIds.map((id) => STORE.variants[id]?.shipping ?? s.flat ?? 0));
}
