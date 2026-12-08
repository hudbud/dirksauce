# Dirk's Hotsauce

**Live:** https://dirks-hotsauce.hudbud.workers.dev

One-page, brand-forward site: a 3D bottle (your real label wrapped on it) on the left and the shop on the right, then the story, ingredients and photos below. It has a **Holiday Run** theme (pine green, snow, candy-stripe band, and a knit beanie that drops onto the bottle). The theme turns on automatically from Nov 20 through December, and the header toggle switches it by hand.

Runs on a **Cloudflare Worker** (`dirks-hotsauce`):
- serves the static site in `public/` (bundled into the Worker by `scripts/build.mjs`)
- `POST /api/checkout` prices the bag from `public/js/catalog.js` on the server and creates a **Stripe Checkout** session

## Commands

```bash
npm install
```

```bash
npm run dev      # local at http://localhost:8787
```

```bash
npm run deploy   # build + deploy to Cloudflare
```

## Turn on payments

Until a Stripe key is set, Checkout shows the order summary and says payments aren't connected (nothing is charged). To go live:

```bash
npx wrangler secret put STRIPE_SECRET_KEY
```

Paste your Stripe secret key (`sk_live_...`, or `sk_test_...` to try it first). No redeploy needed. Stripe collects the US shipping address, charges flat shipping below the free-shipping threshold, and sends the customer back to `/?order=success`. The page then clears the bag and says thanks. Orders show up in your Stripe dashboard.

## Things to edit

| What | Where |
| --- | --- |
| Prices, packs, shipping, free-shipping threshold | `public/js/catalog.js` (used by both page and Worker) |
| Story copy, captions | `public/index.html`, the `#story` and `#photos` sections |
| Batch date on the sticker | `public/js/sticker.js` (`'12/14'`) |
| Ticker words | `TICKER` in `public/js/app.js` |
| Photos | `public/assets/photos/` |

## Custom domain
Cloudflare dashboard → Workers & Pages → `dirks-hotsauce` → Settings → Domains & Routes → Add custom domain.

## Previews

![Holiday run](docs/preview-holiday.png)
![Everyday](docs/preview-default.png)
