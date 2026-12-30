const cacheName = "conniecomes-python-5";
const files = [
  "/",
  "/index.html",
  "/styles.css",
  "/app.js",
  "/sync.js",
  "/mark.svg",
];
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(cacheName)
      .then((c) => c.addAll(files))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith("conniecomes-") && name !== cacheName)
          await caches.delete(name);
      await clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    url.origin === location.origin &&
    event.request.method === "GET" &&
    files.includes(url.pathname)
  )
    event.respondWith(
      caches
        .open(cacheName)
        .then((c) => c.match(url.pathname))
        .then((r) => r || fetch(event.request)),
    );
});
