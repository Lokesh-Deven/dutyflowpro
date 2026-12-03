// DutyFlow PWA Service Worker: Fast static shell caching + fresh-first Supabase/API reads
const STATIC_CACHE = 'dutyflow-static-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== STATIC_CACHE)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients?.claim?.())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never cache API routes, Supabase requests, or RSC/data payloads — always fetch fresh
  if (
    url.pathname.startsWith('/api/') ||
    url.hostname.includes('supabase.co') ||
    url.searchParams.has('_rsc') ||
    req.headers.get('accept')?.includes('text/html')
  ) {
    event.respondWith(
      fetch(new Request(req, { cache: 'no-store' })).catch(() => fetch(req))
    );
    return;
  }

  // Static Next.js build chunks & icons: stale-while-revalidate for low-lag PWA shell
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/manifest.json'
  ) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((res) => {
            if (res && res.ok) {
              cache.put(req, res.clone());
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkPromise;
      })
    );
    return;
  }

  // Default: network-first
  event.respondWith(fetch(req));
});
