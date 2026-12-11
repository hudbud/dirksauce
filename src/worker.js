// Dirk's Hot Sauce on Cloudflare Workers: serves the site in public/
// (bundled in at build time by scripts/build.mjs). Orders are taken by email; when someone
// clicks "Email my order" the page also posts the order to /api/order, which saves it in the
// dirks-orders D1 database, so an order isn't lost if the email never gets sent.
import { BUILD, FILES } from './site.generated.js';
import { STORE } from '../public/js/catalog.js';

const ORIGINS = /^https:\/\/(www\.)?dirksauce\.com$|^https:\/\/dirks-hotsauce\.[a-z0-9-]+\.workers\.dev$|^http:\/\/localhost(:\d+)?$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/order') return saveOrder(request, env);

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
    }
    const { pathname } = url;
    const path = pathname.endsWith('/') ? pathname + 'index.html' : pathname;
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
    if (!v || !(qty >= 1 && qty <= 48)) continue;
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
  return reply(204);
}
