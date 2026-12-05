// Network first, falling back to the cache, so the app works offline
// but always picks up new versions when online.
// The publish workflow replaces 'dev' with the version being published.
const CACHE = 'comic-book-maker-dev';
const FILES = [
  './', 'index.html', 'css/style.css', 'js/layouts.js', 'js/storage.js', 'js/render.js',
  'js/camera.js', 'js/app.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png',
  'fonts/ComicNeue-Bold.ttf', 'fonts/Bangers-Regular.ttf',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' skips the browser's HTTP cache so the offline copy is current.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // 'no-cache' asks the server whether the file changed (skipping the browser's
  // HTTP cache), so a new version shows up right away instead of minutes later.
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
