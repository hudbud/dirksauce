// Dirk's Hot Sauce on Cloudflare Workers: serves the site in public/
// (bundled in at build time by scripts/build.mjs). Orders are taken by email,
// so there's no server-side checkout.
import { FILES } from './site.generated.js';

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
    const cache = path.startsWith('/assets/') ? 'public, max-age=604800' : path.endsWith('.html') ? 'public, max-age=300' : 'public, max-age=3600';
    return new Response(request.method === 'HEAD' ? null : file.body, {
      headers: {
        'content-type': file.type,
        'cache-control': cache,
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'strict-origin-when-cross-origin',
      },
    });
  },
};
