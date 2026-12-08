# Dirk's Hotsauce

One-page, brand-forward site: a 3D bottle (your real label wrapped on it) on the left and the shop on the right, then the story, ingredients and photos below. It has a **Holiday Run** theme (pine green, snow, candy-stripe band, and a knit beanie that drops onto the bottle). The theme turns on automatically from Nov 20 through December, and the header toggle switches it by hand.

No build step. It's plain HTML/CSS/JS, with three.js vendored in `assets/vendor/`.

## Run it locally

ES modules don't load from `file://`, so serve the folder:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Things to edit

| What | Where |
| --- | --- |
| Prices, packs, variants | `STORE` at the top of `js/app.js` |
| Real checkout | Paste a Stripe Payment Link (or Shopify/Square link) into each `checkoutUrl` in `js/app.js` |
| Story copy, captions | `index.html`, the `#story` and `#photos` sections |
| Batch date on the sticker | `js/sticker.js` (`'12/14'`) |
| Ticker words | `TICKER` in `js/app.js` |
| Photos | `assets/photos/` |

### Checkout
Until a `checkoutUrl` is set, **Checkout** shows an order summary and says payments aren't connected yet. Nothing is charged. A Stripe Payment Link per product is the quickest way to take real orders. For multi-item carts, a hosted store backend (Shopify Buy Button, Snipcart, or a small Stripe Checkout function) is the next step.

## Deploy
It's a static folder: Cloudflare Pages, Netlify, Vercel or GitHub Pages all work as-is (no build command, output dir `/`).

## Previews

![Holiday run](docs/preview-holiday.png)
![Everyday](docs/preview-default.png)
