/* 工地主任專屬複習系統 v1.1 PWA Service Worker (iOS Safari / Netlify / GitHub Pages 相容) */
const CACHE_NAME = "site-director-pwa-v1.1.1";

const CORE_RELATIVE_URLS = [
  "./",
  "./index.html",
  "./handout.html",
  "./manifest.webmanifest",
  "./icons/apple-touch-icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-512-maskable.png"
];

function resolveInScope(relPath) {
  return new URL(relPath, self.registration.scope).href;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      for (const rel of CORE_RELATIVE_URLS) {
        const url = resolveInScope(rel);
        try {
          const response = await fetch(new Request(url, { cache: "reload" }));
          if (response && response.ok) {
            await cache.put(url, response.clone());
          }
        } catch (err) {
          // 若單一非必要路徑暫時失敗，其餘資源仍正常快取
          console.warn("[SW] Precache skipped:", url, err);
        }
      }
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      );
      await self.clients.claim();
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of clients) {
        client.postMessage({ type: "SW_OFFLINE_READY", version: CACHE_NAME });
      }
    })()
  );
});

self.addEventListener("message", (event) => {
  if (!event.data) return;
  if (event.data.type === "CHECK_OFFLINE_READY") {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const hitIndex =
          (await cache.match(resolveInScope("./index.html"), { ignoreSearch: true })) ||
          (await cache.match(resolveInScope("./"), { ignoreSearch: true }));
        const hitHandout = await cache.match(resolveInScope("./handout.html"), { ignoreSearch: true });
        if (event.source) {
          event.source.postMessage({
            type: "OFFLINE_STATUS",
            ready: Boolean(hitIndex && hitHandout),
            version: CACHE_NAME
          });
        }
      })()
    );
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const reqUrl = new URL(req.url);
  if (reqUrl.origin !== self.location.origin) return;
  if (reqUrl.pathname.endsWith("/sw.js")) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      // Cache-First：搭捷運訊號微弱或完全斷網時都能 0 延遲秒開
      let cached = await cache.match(req, { ignoreSearch: true });
      if (!cached && req.mode === "navigate") {
        cached =
          (await cache.match(resolveInScope("./index.html"), { ignoreSearch: true })) ||
          (await cache.match(resolveInScope("./"), { ignoreSearch: true }));
      }

      // 背景靜默檢查更新（Stale-While-Revalidate）
      const networkUpdate = fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === "basic") {
            cache.put(req, res.clone()).catch(() => {});
          }
          return res;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkUpdate);
        return cached;
      }

      const netRes = await networkUpdate;
      if (netRes) return netRes;

      if (req.mode === "navigate") {
        const fallback =
          (await cache.match(resolveInScope("./index.html"), { ignoreSearch: true })) ||
          (await cache.match(resolveInScope("./"), { ignoreSearch: true }));
        if (fallback) return fallback;
      }

      return new Response("目前處於離線狀態，請先連網載入一次以完成離線快取。", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8" }
      });
    })()
  );
});
