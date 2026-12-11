// Products, prices and where orders go. Edit here; the page re-renders from this.
export const STORE = {
  currency: 'USD',
  orderEmail: 'dirk@dirksauce.com',
  instagram: 'https://instagram.com/dirkssauce',
  // Shopify checkout. Fill in the store's myshopify.com address and each product's
  // variant ID (Shopify admin > Products > the product > the number at the end of the
  // variant's URL). Until every ID is filled in, the site falls back to email orders.
  shopify: {
    domain: '', // e.g. 'dirks-sauce.myshopify.com'
    variants: {
      holiday: '',
      batch17: '', // 5 oz, everyday label
      dropper: '', // 2 oz, everyday label
      batch17Holiday: '', // optional: 5 oz in the holiday label (blank = same as batch17)
      dropperHoliday: '', // optional: 2 oz in the holiday label (blank = same as dropper)
    },
  },
  variants: {
    holiday: {
      name: 'Holiday Gift Box',
      size: 'gift box',
      price: 25,
      blurb: 'One of each, both in the holiday label. Hats on.',
      badge: 'Limited',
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
