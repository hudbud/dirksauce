// Dirk's Hot Sauce on Cloudflare Workers: serves the site in public/
// (bundled in at build time by scripts/build.mjs).
// Orders: every order button click is saved in the dirks-orders D1 database (/api/order), so an
// order isn't lost if the customer never finishes. With a Square access token set as the Worker
// secret SQUARE_ACCESS_TOKEN, /api/checkout also makes a Square payment link (Apple Pay, Google
// Pay, Cash App Pay, cards, shipping address) and the page sends the customer there. Without
// it, the site falls back to ordering by email.
import { BUILD, FILES } from './site.generated.js';
import { STORE, shippingFor } from '../public/js/catalog.js';

const ORIGINS = /^https:\/\/(www\.)?dirksauce\.com$|^https:\/\/dirks-hotsauce\.[a-z0-9-]+\.workers\.dev$|^http:\/\/localhost(:\d+)?$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/order') return saveOrder(request, env);
    if (url.pathname === '/api/checkout') return checkout(request, env);
    if (url.pathname === '/api/pay') return pay(request, env);
    if (url.pathname === '/api/stripe/intent') return stripeIntent(request, env);
    if (url.pathname === '/api/stripe/confirm') return stripeConfirm(request, env);
    if (url.pathname === '/api/stripe/domains') return stripeDomains(request, env);

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
    }
    const { pathname } = url;
    let path = pathname.endsWith('/') ? pathname + 'index.html' : pathname;
    // Apple Pay domain verification file (Square dashboard > Apple Pay), stored with a .txt name
    if (path === '/.well-known/apple-developer-merchantid-domain-association') path += '.txt';
    const file = FILES[path];
    if (!file) {
      return new Response('Not found. The sauce is at /', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
    // Images and fonts get new file names when they change, so they can sit in the cache.
    // The page, CSS and JS keep their names, so browsers revalidate them on every visit
    // (a cheap 304 when nothing changed) and a deploy shows up straight away.
    const immutable = path.startsWith('/assets/');
    const etag = `"${BUILD}"`;
    const headers = {
      'content-type': file.type,
      'cache-control': immutable ? 'public, max-age=604800' : 'no-cache',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
    };
    if (!immutable) {
      headers.etag = etag;
      if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
    }
    return new Response(request.method === 'HEAD' ? null : file.body, { headers });
  },
};

const reply = (status, msg = '') => new Response(msg, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');

async function saveOrder(request, env) {
  const saved = await recordOrder(request, env);
  return saved instanceof Response ? saved : reply(204);
}

// Saves the order; returns { lines, ref, holiday } or an error Response.
async function recordOrder(request, env) {
  if (request.method !== 'POST') return reply(405, 'POST only');
  const origin = request.headers.get('origin') || '';
  if (origin !== new URL(request.url).origin && !ORIGINS.test(origin)) return reply(403, 'Not from the site');
  if (!env.ORDERS) return reply(503, 'No database');

  let body;
  try {
    const text = await request.text();
    if (text.length > 4000) return reply(413, 'Too big');
    body = JSON.parse(text);
  } catch {
    return reply(400, 'Bad JSON');
  }

  // price everything here from the catalog, never from what the page sent
  const lines = [];
  for (const it of Array.isArray(body.items) ? body.items.slice(0, 10) : []) {
    const v = STORE.variants[it?.variant];
    const qty = Math.floor(Number(it?.qty));
    if (!v || v.soldOut || !(qty >= 1 && qty <= 48)) continue;
    lines.push({ variant: it.variant, name: v.name, qty, price: v.price, total: v.price * qty });
  }
  if (!lines.length) return reply(400, 'Empty order');
  const subtotal = lines.reduce((s, l) => s + l.total, 0);
  const bottles = lines.reduce((s, l) => s + l.qty, 0);
  const items = lines.map((l) => `${l.qty} x ${l.name} ($${l.total})`).join('; ');
  const ref = clean(body.ref, 40).replace(/[^a-z0-9-]/gi, '') || null;

  // light spam guard: at most 20 saves an hour from one connection
  const ip = request.headers.get('cf-connecting-ip') || '';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`dirks-orders:${ip}`));
  const ipHash = [...new Uint8Array(digest)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
  const recent = await env.ORDERS.prepare(
    "SELECT COUNT(*) AS n FROM orders WHERE ip_hash = ? AND created_at > datetime('now', '-1 hour')"
  ).bind(ipHash).first('n');
  if (recent >= 20) return reply(429, 'Slow down');

  const cf = request.cf || {};
  await env.ORDERS.prepare(`
    INSERT INTO orders (ref, name, contact, items, bottles, subtotal, items_json, holiday, country, city, ip_hash)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
    ON CONFLICT (ref) DO UPDATE SET
      name = excluded.name, contact = excluded.contact, items = excluded.items, bottles = excluded.bottles,
      subtotal = excluded.subtotal, items_json = excluded.items_json, holiday = excluded.holiday,
      clicks = orders.clicks + 1
  `).bind(
    ref, clean(body.name, 100) || null, clean(body.contact, 150) || null, items, bottles, subtotal,
    JSON.stringify(lines), body.holiday ? 1 : 0, clean(cf.country, 4) || null, clean(cf.city, 60) || null, ipHash,
  ).run();
  return { lines, ref, holiday: !!body.holiday, subtotal };
}

// ---------- Square checkout ----------
const SQUARE_VERSION = '2025-01-23';
const squareBase = (env) => env.SQUARE_API_BASE
  || (env.SQUARE_ENV === 'sandbox' ? 'https://connect.squareupsandbox.com' : 'https://connect.squareup.com');
const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function square(env, path, body) {
  const res = await fetch(squareBase(env) + path, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${env.SQUARE_ACCESS_TOKEN}`, 'square-version': SQUARE_VERSION, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Square ${path} ${res.status}: ${JSON.stringify(data.errors || data).slice(0, 300)}`);
  return data;
}

let locationId; // cached per Worker instance
async function squareLocation(env) {
  if (env.SQUARE_LOCATION_ID) return env.SQUARE_LOCATION_ID;
  if (!locationId) {
    const { locations = [] } = await square(env, '/v2/locations');
    const loc = locations.find((l) => l.status === 'ACTIVE' && (l.capabilities || []).includes('CREDIT_CARD_PROCESSING'))
      || locations.find((l) => l.status === 'ACTIVE');
    if (!loc) throw new Error('No active Square location');
    locationId = loc.id;
  }
  return locationId;
}

const cents = (dollars) => ({ amount: Math.round(dollars * 100), currency: STORE.currency });

async function checkout(request, env) {
  // GET: does the site have Square set up? (the page asks this to pick its order button)
  if (request.method === 'GET') {
    // Stripe when it's the chosen provider (PAYMENTS=stripe), or when the page asks with ?pay=stripe
    if (useStripe(env, new URL(request.url).searchParams.get('pay'))) {
      return json(200, { stripe: true, publishableKey: env.STRIPE_PUBLISHABLE_KEY, test: env.STRIPE_PUBLISHABLE_KEY.startsWith('pk_test_') });
    }
    if (!env.SQUARE_ACCESS_TOKEN) return json(200, { square: false });
    // public IDs for Square's Web Payments SDK (on-site card form + Apple Pay)
    let locationId = null;
    if (env.SQUARE_APP_ID) { try { locationId = await squareLocation(env); } catch (err) { console.error(err); } }
    return json(200, { square: true, appId: env.SQUARE_APP_ID || null, locationId, env: env.SQUARE_ENV || 'production' });
  }
  // POST: make a hosted checkout page (Stripe Checkout or Square) and send the customer there
  const pick = new URL(request.url).searchParams.get('pay');
  if (useStripe(env, pick)) return stripeSession(request, env);
  if (!env.SQUARE_ACCESS_TOKEN) return reply(503, 'Square not set up');
  const saved = await recordOrder(request, env);
  if (saved instanceof Response) return saved;

  const { lines, ref, holiday, subtotal } = saved;
  const shipCost = shippingFor(lines.map((l) => l.variant), subtotal);
  const u = new URL(request.url);
  const origin = u.hostname === 'localhost' ? u.origin : `https://${u.host}`;
  try {
    const { payment_link: link } = await square(env, '/v2/online-checkout/payment-links', {
      idempotency_key: crypto.randomUUID(),
      order: {
        location_id: await squareLocation(env),
        reference_id: ref || undefined,
        line_items: lines.map((l) => ({
          name: holiday && l.variant !== 'holiday' ? `${l.name} (holiday label)` : l.name,
          quantity: String(l.qty),
          base_price_money: cents(l.price),
        })),
      },
      checkout_options: {
        ask_for_shipping_address: true,
        redirect_url: `${origin}/?paid=1`,
        ...(shipCost ? { shipping_fee: { name: 'Shipping', charge: cents(shipCost) } } : {}),
        accepted_payment_methods: { apple_pay: true, google_pay: true, cash_app_pay: true },
      },
    });
    if (ref && env.ORDERS) {
      await env.ORDERS.prepare('UPDATE orders SET square_order_id = ? WHERE ref = ?').bind(link.order_id || null, ref).run();
    }
    return json(200, { url: link.url });
  } catch (err) {
    console.error(err);
    return reply(502, 'Checkout is having a moment');
  }
}

// ---------- on-site payment (Square Web Payments SDK token -> order + payment) ----------
const field = (v, max) => clean(v, max) || undefined;
const SQUARE_DECLINES = {
  CARD_DECLINED: 'Your card was declined. Try another card.',
  CVV_FAILURE: 'The security code didn’t match. Check it and try again.',
  ADDRESS_VERIFICATION_FAILURE: 'The ZIP code didn’t match your card. Check it and try again.',
  INVALID_EXPIRATION: 'The expiration date looks off. Check it and try again.',
  INSUFFICIENT_FUNDS: 'Your card was declined for insufficient funds.',
  GENERIC_DECLINE: 'Your card was declined. Try another card.',
  INVALID_CARD: 'That card number didn’t work. Check it and try again.',
  CARD_NOT_SUPPORTED: 'That card isn’t supported. Try another card.',
};

async function pay(request, env) {
  if (request.method !== 'POST') return reply(405, 'POST only');
  if (!env.SQUARE_ACCESS_TOKEN) return json(503, { error: 'Payments aren’t set up yet.' });
  // read once, then hand the same body to recordOrder
  const text = await request.text();
  let body;
  try { body = JSON.parse(text); } catch { return json(400, { error: 'Bad request' }); }
  const sourceId = clean(body.sourceId, 400);
  const s = body.shipping || {};
  const ship = {
    name: field(s.name, 100), email: field(s.email, 150), phone: field(s.phone, 30),
    address1: field(s.address1, 120), address2: field(s.address2, 120),
    city: field(s.city, 60), state: field(s.state, 30), zip: field(s.zip, 12), country: (field(s.country, 2) || 'US').toUpperCase(),
  };
  if (!sourceId) return json(400, { error: 'Missing payment' });
  if (!ship.name || !ship.address1 || !ship.city || !ship.state || !ship.zip) return json(400, { error: 'Please fill in your shipping address.' });

  const saved = await recordOrder(new Request(request.url, {
    method: 'POST', headers: request.headers,
    body: JSON.stringify({ ...body, name: ship.name, contact: ship.email || ship.phone }),
  }), env);
  if (saved instanceof Response) return json(saved.status, { error: 'Couldn’t save the order. Please try again.' });
  const { lines, ref, holiday, subtotal } = saved;
  const shipCost = shippingFor(lines.map((l) => l.variant), subtotal);

  const address = {
    address_line_1: ship.address1, address_line_2: ship.address2, locality: ship.city,
    administrative_district_level_1: ship.state, postal_code: ship.zip, country: ship.country,
  };
  try {
    const location_id = await squareLocation(env);
    const { order } = await square(env, '/v2/orders', {
      idempotency_key: crypto.randomUUID(),
      order: {
        location_id,
        reference_id: ref || undefined,
        source: { name: 'dirksauce.com' },
        line_items: lines.map((l) => ({
          name: holiday && l.variant !== 'holiday' ? `${l.name} (holiday label)` : l.name,
          quantity: String(l.qty),
          base_price_money: cents(l.price),
        })),
        ...(shipCost ? { service_charges: [{ name: 'Shipping', amount_money: cents(shipCost), calculation_phase: 'SUBTOTAL_PHASE', taxable: false }] } : {}),
        fulfillments: [{
          type: 'SHIPMENT', state: 'PROPOSED',
          shipment_details: { recipient: { display_name: ship.name, email_address: ship.email, phone_number: ship.phone, address } },
        }],
      },
    });
    const { payment } = await square(env, '/v2/payments', {
      idempotency_key: crypto.randomUUID(),
      source_id: sourceId,
      verification_token: field(body.verificationToken, 400),
      amount_money: order.total_money,
      order_id: order.id,
      location_id,
      autocomplete: true,
      reference_id: ref || undefined,
      buyer_email_address: ship.email,
      shipping_address: address,
      note: 'dirksauce.com',
    });
    if (ref && env.ORDERS) {
      await env.ORDERS.prepare('UPDATE orders SET square_order_id = ?, paid = 1 WHERE ref = ?').bind(order.id, ref).run();
    }
    return json(200, { ok: true, receipt: payment.receipt_url || null });
  } catch (err) {
    console.error(err);
    const code = /"code":"([A-Z_]+)"/.exec(err.message)?.[1];
    return json(402, { error: SQUARE_DECLINES[code] || 'Payment didn’t go through. Please try again, or use Square’s checkout page.' });
  }
}

// ---------- Stripe (PaymentIntents; the page confirms with Stripe.js) ----------
function form(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null || v === '') continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') form(v, key, out); else out.append(key, String(v));
  }
  return out;
}
async function stripeApi(env, path, body) {
  const res = await fetch((env.STRIPE_API_BASE || 'https://api.stripe.com') + path, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: body ? form(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(`Stripe ${path} ${res.status}: ${JSON.stringify(data.error || data).slice(0, 300)}`), { stripe: data.error });
  return data;
}

async function stripeIntent(request, env) {
  if (request.method !== 'POST') return reply(405, 'POST only');
  if (!env.STRIPE_SECRET_KEY) return json(503, { error: 'Payments aren’t set up yet.' });
  const text = await request.text();
  let body;
  try { body = JSON.parse(text); } catch { return json(400, { error: 'Bad request' }); }
  const s = body.shipping || {};
  const ship = {
    name: field(s.name, 100), email: field(s.email, 150), phone: field(s.phone, 30),
    address1: field(s.address1, 120), address2: field(s.address2, 120),
    city: field(s.city, 60), state: field(s.state, 30), zip: field(s.zip, 12), country: (field(s.country, 2) || 'US').toUpperCase(),
  };
  if (!ship.name || !ship.address1 || !ship.city || !ship.state || !ship.zip) return json(400, { error: 'Please fill in your shipping address.' });

  const saved = await recordOrder(new Request(request.url, {
    method: 'POST', headers: request.headers,
    body: JSON.stringify({ ...body, name: ship.name, contact: ship.email || ship.phone }),
  }), env);
  if (saved instanceof Response) return json(saved.status, { error: 'Couldn’t save the order. Please try again.' });
  const { lines, ref, holiday, subtotal } = saved;
  const shipCost = shippingFor(lines.map((l) => l.variant), subtotal);
  const label = (l) => (holiday && l.variant !== 'holiday' ? `${l.name} (holiday label)` : l.name);
  const summary = lines.map((l) => `${l.qty} x ${label(l)}`).join(', ');

  try {
    const pi = await stripeApi(env, '/v1/payment_intents', {
      amount: Math.round((subtotal + shipCost) * 100),
      currency: STORE.currency.toLowerCase(),
      automatic_payment_methods: { enabled: true },
      description: `Dirk's Hot Sauce: ${summary}`.slice(0, 900),
      receipt_email: ship.email,
      // No `shipping` here: Stripe.js attaches it from the Address Element / Apple Pay sheet when the
      // page confirms, and Stripe refuses that if the server already set it with a restricted key.
      // A copy goes in metadata so the address is always on the payment in the dashboard.
      metadata: {
        ref: ref || '', items: summary.slice(0, 450), shipping: String(shipCost), holiday: holiday ? 'yes' : 'no',
        ship_to: [ship.name, ship.address1, ship.address2, `${ship.city}, ${ship.state} ${ship.zip}`].filter(Boolean).join(' / ').slice(0, 450),
      },
    });
    if (ref && env.ORDERS) {
      await env.ORDERS.prepare('UPDATE orders SET stripe_payment_id = ? WHERE ref = ?').bind(pi.id, ref).run();
    }
    return json(200, { clientSecret: pi.client_secret });
  } catch (err) {
    console.error(err);
    return json(502, { error: 'Checkout is having a moment. Please try again.' });
  }
}

// the page tells us a payment went through; we check with Stripe before marking it paid
async function stripeConfirm(request, env) {
  if (request.method !== 'POST' || !env.STRIPE_SECRET_KEY || !env.ORDERS) return reply(204);
  let body;
  try { body = JSON.parse(await request.text()); } catch { return reply(400); }
  const id = clean(body.id, 80).replace(/[^a-zA-Z0-9_]/g, '');
  if (!id.startsWith('pi_')) return reply(400);
  try {
    const pi = await stripeApi(env, `/v1/payment_intents/${id}`);
    if (pi.status === 'succeeded' || pi.status === 'processing') {
      await env.ORDERS.prepare('UPDATE orders SET paid = 1 WHERE stripe_payment_id = ?').bind(id).run();
    }
  } catch (err) { console.error(err); }
  return reply(204);
}

// Stripe is used when PAYMENTS=stripe (or the page asks with ?pay=stripe) and its keys are set;
// ?pay=square forces Square while it's still connected.
function useStripe(env, pick) {
  const ready = !!(env.STRIPE_SECRET_KEY && env.STRIPE_PUBLISHABLE_KEY);
  if (!ready || pick === 'square') return false;
  return env.PAYMENTS === 'stripe' || pick === 'stripe';
}

// Stripe Checkout (Stripe's hosted page): the fallback when the on-site panel can't load.
async function stripeSession(request, env) {
  const saved = await recordOrder(request, env);
  if (saved instanceof Response) return saved;
  const { lines, ref, holiday, subtotal } = saved;
  const shipCost = shippingFor(lines.map((l) => l.variant), subtotal);
  const u = new URL(request.url);
  const origin = u.hostname === 'localhost' ? u.origin : `https://${u.host}`;
  const line_items = {};
  lines.forEach((l, i) => {
    line_items[i] = {
      quantity: l.qty,
      price_data: {
        currency: STORE.currency.toLowerCase(), unit_amount: Math.round(l.price * 100),
        product_data: { name: holiday && l.variant !== 'holiday' ? `${l.name} (holiday label)` : l.name },
      },
    };
  });
  try {
    const session = await stripeApi(env, '/v1/checkout/sessions', {
      mode: 'payment',
      line_items,
      shipping_address_collection: { allowed_countries: { 0: 'US' } },
      shipping_options: { 0: { shipping_rate_data: { type: 'fixed_amount', display_name: shipCost ? 'USPS shipping' : 'Free shipping', fixed_amount: { amount: Math.round(shipCost * 100), currency: STORE.currency.toLowerCase() } } } },
      success_url: `${origin}/?paid=1`,
      cancel_url: `${origin}/#bag`,
      client_reference_id: ref || undefined,
      metadata: { ref: ref || '' },
      payment_intent_data: { metadata: { ref: ref || '' } },
    });
    return json(200, { url: session.url });
  } catch (err) {
    console.error(err);
    return reply(502, 'Checkout is having a moment');
  }
}

// One-off: register dirksauce.com (and www) with Stripe for Apple Pay / Google Pay / Link.
// Takes no input; only ever registers this site's own domains.
async function stripeDomains(request, env) {
  if (request.method !== 'POST' || !env.STRIPE_SECRET_KEY) return reply(405);
  const out = [];
  for (const domain_name of ['dirksauce.com', 'www.dirksauce.com']) {
    try {
      const d = await stripeApi(env, '/v1/payment_method_domains', { domain_name });
      out.push({ domain: domain_name, enabled: d.enabled, apple_pay: d.apple_pay?.status, apple_pay_error: d.apple_pay?.status_details?.error_message, google_pay: d.google_pay?.status, link: d.link?.status });
    } catch (err) {
      out.push({ domain: domain_name, error: err.stripe?.message || 'failed' });
    }
  }
  return json(200, out);
}
