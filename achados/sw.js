/* Achados AO service worker : online-first / network-first for HTML+JS.
   Goal: installed PWA always reflects the latest Cloudflare Pages deploy.
   Images/icons/manifest may be cached briefly; HTML, JS, and CSS are network-first (no long-lived cache).
*/
const SW_VERSION = 'achados-ao-v7';
const STATIC_CACHE = `static-${SW_VERSION}`;

// Only cache these path prefixes as static (revisioned by filename when possible)
const STATIC_PATTERNS = [
  /\/assets\//,
  /\/manifest\.webmanifest$/,
  /\/manifest-admin\.webmanifest$/,
  /\/favicon/,
  /\/icon-/
];

self.addEventListener('install', (event) => {
  // Activate immediately so the next page load uses this SW
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith('static-') && k !== STATIC_CACHE)
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

function isStaticAsset(url) {
  const path = url.pathname;
  return STATIC_PATTERNS.some((re) => re.test(path));
}

function isNavigation(request) {
  return request.mode === 'navigate' ||
    (request.method === 'GET' && request.headers.get('accept')?.includes('text/html'));
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Same-origin only
  if (url.origin !== self.location.origin) return;

  // HTML / navigations / JS / CSS: network-first, no long-lived cache
  // (CSS was cache-first and caused "only fixed after hard reload" after style deploys)
  if (
    isNavigation(request) ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('.css') ||
    url.pathname.includes('/css/')
  ) {
    event.respondWith(networkFirst(request));
    return;
  }

  // Static assets: cache-first with network fallback
  if (isStaticAsset(url)) {
    event.respondWith(cacheFirst(request));
    return;
  }

  // Default: network only (API is cross-origin Worker anyway)
  event.respondWith(fetch(request));
});

async function networkFirst(request) {
  try {
    // Bypass HTTP disk cache so soft reloads / PWA reopen get latest HTML+JS from Pages
    // (plain fetch() still honours Cache-Control and caused "only after hard reload" staleness)
    const response = await fetch(request, { cache: 'no-store' });
    return response;
  } catch (err) {
    // Online-only product: no offline shell. Fail visibly.
    return new Response(
      '<!DOCTYPE html><html lang="pt"><head><meta charset="UTF-8"><title>Sem ligação</title></head><body style="font-family:system-ui;padding:2rem;text-align:center"><h1>Sem ligação à internet</h1><p>O Achados AO precisa de rede. Tente novamente quando estiver online.</p></body></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  } catch (err) {
    return cached || Response.error();
  }
}
