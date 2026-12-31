// عامل خدمة بسيط: تخزين ملفات التطبيق الثابتة للعمل دون اتصال.
const CACHE = "3bot-salary-v8";
const ASSETS = [
  ".", "suite.mjs", "device.mjs", "index.html", "styles.css", "app.js", "logic.mjs", "backup.mjs", "logo-data.mjs", "icon-data.mjs",
  "manifest.webmanifest", "icons/app-icon.webp", "icons/icon-192.webp", "icons/icon-512.webp",
  "icons/icon-maskable-512.webp", "icons/favicon-32.png", "icons/icon-180.png",
];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('3bot-salary-v') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true })),
  );
});
