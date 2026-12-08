// Dirk's Hotsauce on Cloudflare Workers.
// Serves the site in public/ (bundled in by scripts/build.mjs) and
// POST /api/checkout, which prices the cart from the shared catalog and
// creates a Stripe Checkout Session.
//
// Payments go live once the secret is set:  npx wrangler secret put STRIPE_SECRET_KEY
import { STORE } from '../public/js/catalog.js';
import { FILES } from './site.generated.js';

const MAX_UNITS_PER_LINE = 24;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/checkout') {
      if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { allow: 'POST' });
      return checkout(request, env, url);
    }
    if (url.pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404);

    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
    return serveFile(url.pathname, request);
  },
};

function serveFile(pathname, request) {
  const path = pathname.endsWith('/') ? pathname + 'index.html' : pathname;
  const file = FILES[path];
  if (!file) return new Response('Not found. The sauce is at /', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  const cache = path.startsWith('/assets/') ? 'public, max-age=604800' : path.endsWith('.html') ? 'public, max-age=300' : 'public, max-age=3600';
  return new Response(request.method === 'HEAD' ? null : file.body, {
    headers: {
      'content-type': file.type,
      'cache-control': cache,
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
    },
  });
}

async function checkout(request, env, url) {
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Bad request.' }, 400); }

  // Price everything server-side; the browser only says what and how many.
  const lines = [];
  for (const item of Array.isArray(body?.items) ? body.items.slice(0, 20) : []) {
    const variant = STORE.variants[item?.variant];
    const pack = variant?.packs[item?.pack];
    const qty = Number.parseInt(item?.qty, 10);
    if (!variant || !pack || !(qty >= 1 && qty <= MAX_UNITS_PER_LINE)) return json({ error: 'Something in your bag looks off. Try refreshing.' }, 400);
    lines.push({ name: `Dirk's Hotsauce · ${variant.name} (${STORE.packLabels[item.pack]})`, cents: Math.round(pack.price * 100), qty });
  }
  if (!lines.length) return json({ error: 'Your bag is empty.' }, 400);

  if (!env.STRIPE_SECRET_KEY) {
    return json({ error: 'Online checkout is warming up. Payments aren’t connected yet.' }, 503);
  }

  const subtotal = lines.reduce((s, l) => s + l.cents * l.qty, 0);
  const shipping = subtotal >= STORE.freeShippingAt * 100 ? 0 : Math.round(STORE.flatShipping * 100);
  const origin = url.origin;

  const form = new URLSearchParams();
  form.set('mode', 'payment');
  form.set('success_url', `${origin}/?order=success`);
  form.set('cancel_url', `${origin}/?order=cancelled#shop`);
  form.set('shipping_address_collection[allowed_countries][0]', 'US');
  form.set('shipping_options[0][shipping_rate_data][type]', 'fixed_amount');
  form.set('shipping_options[0][shipping_rate_data][display_name]', shipping ? 'Standard shipping' : 'Free shipping');
  form.set('shipping_options[0][shipping_rate_data][fixed_amount][amount]', String(shipping));
  form.set('shipping_options[0][shipping_rate_data][fixed_amount][currency]', STORE.currency.toLowerCase());
  lines.forEach((l, i) => {
    form.set(`line_items[${i}][quantity]`, String(l.qty));
    form.set(`line_items[${i}][price_data][currency]`, STORE.currency.toLowerCase());
    form.set(`line_items[${i}][price_data][unit_amount]`, String(l.cents));
    form.set(`line_items[${i}][price_data][product_data][name]`, l.name);
  });

  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: form,
  });
  const session = await res.json().catch(() => ({}));
  if (!res.ok || !session.url) {
    console.error('Stripe error', res.status, session?.error?.message);
    return json({ error: 'Checkout hiccuped on our end. Please try again in a minute.' }, 502);
  }
  return json({ url: session.url });
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}
