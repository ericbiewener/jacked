// The build injects a content-addressed cache name and the complete static asset list.
const { cacheName, assets } = self.jackedShell;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll(assets);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith("jacked-shell-") && key !== cacheName)
          await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request,
    url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  const path = request.mode === "navigate" ? "/" : url.pathname;
  if (!assets.includes(path)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match(path)) || fetch(request);
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const client = windows.find(
        (w) => new URL(w.url).origin === self.location.origin,
      );
      if (client) {
        await client.focus();
        client.postMessage({ type: "open-workout" });
      } else {
        await self.clients.openWindow(
          `/?workout=${encodeURIComponent(event.notification.data?.workout || "")}`,
        );
      }
    })(),
  );
});
