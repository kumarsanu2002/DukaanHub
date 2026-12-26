/**
 * Cloudflare Pages worker (advanced mode). The built React app is served from
 * the same origin as the API, so login cookies and WebSockets need no
 * cross-site setup.
 *
 * Set API_ORIGIN in Cloudflare Pages > Settings > Environment variables, for
 * example: API_ORIGIN = https://dukaanhub-api.up.railway.app
 *
 * Proxied to the API: /api/*, /socket.io/*, /uploads/*, /store/*,
 * /sitemap.xml and /robots.txt. All other paths serve the app files, with a
 * fallback to index.html for client-side routes.
 */

const PROXY_PREFIXES = ['/api/', '/socket.io/', '/uploads/', '/store/'];
const PROXY_EXACT = new Set(['/sitemap.xml', '/robots.txt']);

function shouldProxy(pathname) {
  if (PROXY_EXACT.has(pathname)) return true;
  return PROXY_PREFIXES.some((prefix) => pathname === prefix.slice(0, -1) || pathname.startsWith(prefix));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (shouldProxy(url.pathname)) {
      const apiOrigin = String(env.API_ORIGIN || '').trim().replace(/\/$/, '');
      if (!apiOrigin) {
        return new Response('API_ORIGIN is not set in this Cloudflare Pages project.', {
          status: 500,
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
        });
      }

      // Same path, method, headers and body. This also passes the WebSocket
      // upgrade for /socket.io/ and keeps the Razorpay webhook body byte-exact.
      const target = new URL(`${url.pathname}${url.search}`, apiOrigin);
      return fetch(new Request(target.toString(), request));
    }

    const response = await env.ASSETS.fetch(request);
    const acceptsHtml = (request.headers.get('accept') || '').includes('text/html');
    if (
      response.status === 404 &&
      acceptsHtml &&
      (request.method === 'GET' || request.method === 'HEAD')
    ) {
      return env.ASSETS.fetch(new Request(new URL('/index.html', url.origin).toString(), request));
    }
    return response;
  },
};
