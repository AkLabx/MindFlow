/* MindFlow Custom Service Worker Add-on (Web Push + PWA Share Target + Private Media Cache) */
const MF_CHAT_MEDIA_CACHE = 'mf-chat-media-v1';
const MF_SHARE_TARGET_CACHE = 'mf-share-target-v1';
const MF_MAX_CHAT_MEDIA_ENTRIES = 150;

async function enforceCacheLimit(cache, maxEntries) {
  try {
    const keys = await cache.keys();
    if (keys.length > maxEntries) {
      const excess = keys.length - maxEntries;
      await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
    }
  } catch {
    // Best-effort LRU/FIFO cap
  }
}

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'MINDFLOW_CLEAR_USER_CACHES') {
    event.waitUntil(
      Promise.all([
        caches.delete(MF_CHAT_MEDIA_CACHE),
        caches.delete(MF_SHARE_TARGET_CACHE),
      ]).catch(() => {})
    );
  }
});

function extractCanonicalMediaCacheRequest(urlObj) {
  const match = urlObj.pathname.match(/\/storage\/v1\/object\/(?:sign|public|authenticated)\/chat_media\/(.+)$/);
  if (!match || !match[1]) return null;
  const scopeOrigin = self.location.origin;
  return new Request(`${scopeOrigin}/__mf_chat_media__/${match[1]}`, { method: 'GET' });
}

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let data = {};
  try {
    data = event.data.json();
  } catch {
    data = { title: 'MindFlow', body: event.data.text() };
  }

  const title = data.title || 'MindFlow';
  const scopeUrl = new URL(self.registration?.scope || '/', self.location.origin);
  const resolvedIcon = data.icon
    ? new URL(String(data.icon).replace(/^\/+/, ''), scopeUrl).href
    : new URL('mindflow-logo-192x192.png', scopeUrl).href;
  const resolvedBadge = data.badge
    ? new URL(String(data.badge).replace(/^\/+/, ''), scopeUrl).href
    : new URL('mindflow-icon.svg', scopeUrl).href;

  const options = {
    body: data.body || 'New activity in MindFlow',
    icon: resolvedIcon,
    badge: resolvedBadge,
    vibrate: [120, 60, 120],
    tag: data.tag || 'mindflow-general',
    renotify: Boolean(data.tag),
    data: data.data || { route: data.url || '/messages' },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const payload = event.notification.data || {};
  const rawRoute = payload.route || payload.url || '/messages';
  const cleanHash = rawRoute.startsWith('#')
    ? rawRoute
    : rawRoute.startsWith('/')
    ? `#${rawRoute}`
    : `#/${rawRoute}`;

  const scopeUrl = self.registration?.scope || `${self.location.origin}/`;
  const targetUrl = new URL(cleanHash, scopeUrl).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          await client.focus();
          client.postMessage({ type: 'MINDFLOW_NAVIGATE', url: rawRoute, route: rawRoute });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // 1. PWA Web Share Target POST interception
  if (event.request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    event.respondWith(
      (async () => {
        try {
          const formData = await event.request.formData();
          const title = String(formData.get('title') || '');
          const text = String(formData.get('text') || '');
          const sharedUrl = String(formData.get('url') || '');
          const files = formData.getAll('media').filter((f) => f && typeof f.arrayBuffer === 'function');

          const cache = await caches.open(MF_SHARE_TARGET_CACHE);
          const metaItems = [];
          for (let i = 0; i < Math.min(files.length, 10); i += 1) {
            const file = files[i];
            if (file.size > 25 * 1024 * 1024) continue;
            const itemKey = `/__mf_share_item__/${Date.now()}_${i}`;
            await cache.put(
              new Request(itemKey),
              new Response(file, {
                headers: {
                  'Content-Type': file.type || 'application/octet-stream',
                  'X-File-Name': encodeURIComponent(file.name || `shared_${i}`),
                },
              })
            );
            metaItems.push({ cacheKey: itemKey, name: file.name || `shared_${i}`, mimeType: file.type, size: file.size });
          }

          await cache.put(
            new Request('/__mf_share_manifest__'),
            new Response(
              JSON.stringify({
                text: [title, text, sharedUrl].filter(Boolean).join('\n').trim(),
                items: metaItems,
                receivedAt: Date.now(),
              }),
              { headers: { 'Content-Type': 'application/json' } }
            )
          );
        } catch (err) {
          console.error('[sw-custom] Share target staging failed:', err);
        }

        const scopeUrl = self.registration?.scope || '/';
        return Response.redirect(`${scopeUrl}#/messages?shared=pwa`, 303);
      })()
    );
    return;
  }

  // 2. Runtime Private chat_media cache normalized without signed ?token= query
  if (event.request.method === 'GET' && url.pathname.includes('/chat_media/')) {
    const cacheReq = extractCanonicalMediaCacheRequest(url);
    if (!cacheReq) return;

    event.respondWith(
      caches.open(MF_CHAT_MEDIA_CACHE).then(async (cache) => {
        const cached = await cache.match(cacheReq);
        if (cached) return cached;

        try {
          const networkRes = await fetch(event.request);
          if (networkRes && networkRes.ok && networkRes.type !== 'opaque') {
            cache
              .put(cacheReq, networkRes.clone())
              .then(() => enforceCacheLimit(cache, MF_MAX_CHAT_MEDIA_ENTRIES))
              .catch(() => {});
          }
          return networkRes;
        } catch (err) {
          if (cached) return cached;
          throw err;
        }
      })
    );
  }
});
