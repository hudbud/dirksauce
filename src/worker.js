// Dirk's Hot Sauce on Cloudflare Workers: serves the site in public/
// (bundled in at build time by scripts/build.mjs). Orders are taken by email,
// so there's no server-side checkout.
import { BUILD, FILES } from './site.generated.js';

export default {
  async fetch(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
    }
    const { pathname } = new URL(request.url);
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
