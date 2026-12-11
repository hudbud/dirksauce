// Products, prices and where orders go. Edit here; the page re-renders from this.
// Prices and descriptions come from the old dirksauce.com shop.
export const STORE = {
  currency: 'USD',
  orderEmail: 'dirk@dirksauce.com',
  instagram: 'https://instagram.com/dirkssauce',
  variants: {
    holiday: {
      name: 'Holiday Run',
      size: '5 oz shaker',
      price: 12,
      blurb: 'Limited holiday batch. Hats on.',
      badge: 'Limited',
    },
    batch15: {
      name: 'Batch 15',
      size: '4 oz shaker',
      price: 15,
      blurb: 'Same flavor, more refined.',
    },
    dropper: {
      name: 'Batch 15 Dropper',
      size: '2 oz dropper',
      price: 8,
      blurb: 'Pocket size, for the car or bag.',
    },
  },
};
