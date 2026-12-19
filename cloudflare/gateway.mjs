import { verifyAccess } from './access.mjs';

const security = {
  'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'X-Robots-Tag': 'noindex, nofollow',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
};
function response(value, status = 200) { return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...security } }); }
function protect(result) { const headers = new Headers(result.headers); for (const [name, value] of Object.entries(security)) headers.set(name, value); return new Response(result.body, { status: result.status, statusText: result.statusText, headers }); }
async function limitedRequest(request, maximum) {
  if (['GET','HEAD'].includes(request.method)) return new Request(request);
  if (Number(request.headers.get('Content-Length') || 0) > maximum) throw Object.assign(new Error('Request too large.'), { status: 413 });
  const reader = request.body?.getReader(); if (!reader) return new Request(request);
  let length = 0; const chunks = [];
  while (true) {
    const part = await reader.read(); if (part.done) break;
    length += part.value.length;
    if (length > maximum) { await reader.cancel(); throw Object.assign(new Error('Request too large.'), { status: 413 }); }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(length); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return new Request(request, { body: bytes });
}
const bookingPages = new Set(['/', '/index.html', '/booking-status.html', '/guest-registration.html', '/booking-terms.html', '/privacy.html', '/admin.html']);

function createGateway({ verify, liveOrigin = null }) {
  return async function fetchBooking(request, env) {
    try {
      const url = new URL(request.url);
      let base; try { base = new URL(env.BASE_URL); } catch { return response({ error: 'Private testing has not been configured.' }, 503); }
      if (base.protocol !== 'https:' || url.origin !== base.origin || liveOrigin && base.origin !== liveOrigin) {
        return response({ error: 'Use the configured booking address.' }, 403);
      }
      let path; try { path = decodeURIComponent(url.pathname); } catch { return response({ error: 'Invalid address.' }, 400); }
      const liveAsset = /^\/(assets|images)\/[A-Za-z0-9._ -]+$/.test(path) && url.pathname === path.replaceAll(' ', '%20');
      // Production serves only canonical paths. The Access check precedes every owner route.
      if (liveOrigin && !liveAsset && (path !== url.pathname || !/^\/[A-Za-z0-9._/-]*$/.test(path) || path.includes('//'))) {
        return response({ error: 'Invalid address.' }, 400);
      }
      // Stripe signs the raw request body instead of using an interactive Access login.
      const webhook = path === '/api/stripe/webhook' && url.pathname === path && request.method === 'POST';
      const ownerPath = path === '/admin' || path === '/admin.html' || path.startsWith('/api/admin');
      let identity;
      if (liveOrigin) {
        if (ownerPath || path === '/api/access') {
          identity = await verify(request, { ...env, TESTER_EMAILS: env.OWNER_EMAIL });
          if (!identity?.owner) return response({ error: 'This area is available to the owner only.' }, 403);
        }
      } else if (!webhook) {
        identity = await verify(request, env);
      }
      if (ownerPath && !identity?.owner) return response({ error: 'This area is available to the owner only.' }, 403);
      if (path === '/api/access' && request.method === 'GET') return response(identity);
      if (path.startsWith('/api/')) {
        if (!env.BOOKINGS) return response({ error: 'The private booking database has not been connected.' }, 503);
        const forwarded = await limitedRequest(request, webhook ? 1048576 : 16384);
        if (ownerPath) {
          if (String(env.ADMIN_TOKEN || '').length < 32) return response({ error: 'Owner access has not been configured.' }, 503);
          forwarded.headers.set('Authorization', 'Bearer ' + env.ADMIN_TOKEN);
        }
        forwarded.headers.set('X-Summit-Client-IP', request.headers.get('CF-Connecting-IP') || 'unknown');
        const stub = env.BOOKINGS.get(env.BOOKINGS.idFromName(liveOrigin ? 'summit-live-v1' : 'summit-private-test-v1'));
        return protect(await stub.fetch(forwarded));
      }
      if (!['GET','HEAD'].includes(request.method)) return response({ error: 'Method not supported.' }, 405);
      if (liveOrigin) {
        if (path === '/admin') return protect(Response.redirect(base.origin + '/admin.html', 302));
        if (!bookingPages.has(path) && !liveAsset) {
          return response({ error: 'Not found.' }, 404);
        }
      }
      if (!env.ASSETS) return response({ error: 'The booking website has not been built.' }, 503);
      // The production asset binding uses exact filenames.
      if (liveOrigin && path === '/') {
        url.pathname = '/index.html';
        return protect(await env.ASSETS.fetch(new Request(url, request)));
      }
      return protect(await env.ASSETS.fetch(request));
    } catch (error) {
      const status = error.status || 503;
      return response({ error: error.status ? error.message : 'The booking service is temporarily unavailable.' }, status);
    }
  };
}

export function createPrivateGateway({ verify = verifyAccess } = {}) {
  return createGateway({ verify });
}

export function createLiveGateway({ origin, verify = verifyAccess }) {
  if (!origin || new URL(origin).origin !== origin) throw new Error('Provide the canonical live booking origin.');
  return createGateway({ verify, liveOrigin: origin });
}
