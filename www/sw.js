// Service worker: makes the app work offline.
//
// It keeps a copy of the app's files (HTML, CSS, JavaScript, icons) in the browser's cache.
// How a file is loaded ("stale while revalidate"):
//   1. The copy from the cache is used right away (fast, and works without internet).
//   2. At the same time the file is downloaded again (if online) and the copy is replaced.
// So after an update of the app, the new version is shown at the next start.
// (Ctrl+F5 skips the service worker and always loads the newest files.)
//
// Only files of this app (same address) are handled; the app makes no other requests.
// Your data (sessions, plans) is not here: it is in IndexedDB.

const CACHE = "training-planer";

// Saved right when the service worker is installed. All other files (JavaScript, CSS)
// are sent by the page after it has loaded (see app.js), so this list stays short.
const CORE_FILES = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(CORE_FILES.map((url) => new Request(url, { cache: "no-cache" }))))
      .then(() => self.skipWaiting()) // use the new service worker right away
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim()); // also for the page that is already open
});

// The page sends the list of files it loaded: save them all for offline use
self.addEventListener("message", (event) => {
  const urls = (event.data && event.data.cacheUrls) || [];
  const ownFiles = urls.filter((url) => new URL(url).origin === self.location.origin);
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      // one by one, so one missing file does not stop the others
      Promise.all(ownFiles.map((url) => cache.add(new Request(url, { cache: "no-cache" })).catch(() => {})))
    )
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request, { ignoreSearch: true });

      // "no-cache": always ask the server if there is a newer file, instead of using the
      // browser's own short-term copy (GitHub Pages allows browsers to keep files for
      // 10 minutes, which would delay updates). An unchanged file is not downloaded again.
      const download = fetch(request, { cache: "no-cache" })
        .then((response) => {
          if (response.ok) cache.put(request, response.clone());
          return response;
        })
        .catch(() => null); // offline

      if (cached) {
        event.waitUntil(download); // update the copy in the background
        return cached;
      }
      const response = await download;
      if (response) return response;
      // offline and not saved: for the page itself use the saved index.html
      if (request.mode === "navigate") {
        const page = await cache.match("index.html");
        if (page) return page;
      }
      return Response.error();
    })()
  );
});
