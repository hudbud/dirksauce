# Dirk's Hotsauce

**Live:** https://dirks-hotsauce.hudbud.workers.dev

One-page, brand-forward site: photoreal bottle shots (cut out of the product renders in `public/assets/bottles/`) on the left and the shop on the right, then Dirk's story, the batch history, ingredients, photos, merch and contact below.

The look follows the Dec 8 label explorations in Figma ("Big Bottle 3x3" / "SMALL 3.5x2", Christmas-run palette): cream stock, green script wordmark, cranberry halftone Dirk with a gold halo in a palm-leaf frame, DM Mono and Seaweed Script. The label artwork lives in `public/assets/brand/`. The **Holiday Run** switch adds falling cranberry/green/gold speckles, a candy-stripe band and a knit beanie on the bottle; it turns on automatically from Nov 20 through December.

Runs on a **Cloudflare Worker** (`dirks-hotsauce`) that serves the static site in `public/` (bundled into the Worker by `scripts/build.mjs`).

**Ordering is by email.** The Order button opens the customer's email app addressed to `dirk@dirksauce.com`, with their order, subtotal and blanks for name and shipping address already filled in. Change the address in `public/js/catalog.js` (`orderEmail`).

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

## Things to edit

| What | Where |
| --- | --- |
| Products, prices, order email | `public/js/catalog.js` |
| Story, batches, merch, contact copy | `public/index.html` |
| Batch date on the sticker | `public/js/sticker.js` (`'12/14'`) |
| Ticker words | `TICKER` in `public/js/app.js` |
| Photos | `public/assets/photos/` |

## Custom domain
Cloudflare dashboard → Workers & Pages → `dirks-hotsauce` → Settings → Domains & Routes → Add custom domain.

## Previews

![Holiday run](docs/preview-holiday.png)
![Everyday](docs/preview-default.png)
