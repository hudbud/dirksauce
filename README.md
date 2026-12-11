# Dirk's Hotsauce

**Live:** https://dirks-hotsauce.hudbud.workers.dev

One-page, brand-forward site: a 3D bottle (your real label wrapped on it) on the left and the shop on the right, then the story, ingredients and photos below. It has a **Holiday Run** theme (pine green, snow, candy-stripe band, and a knit beanie that drops onto the bottle). The theme turns on automatically from Nov 20 through December, and the header toggle switches it by hand.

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
