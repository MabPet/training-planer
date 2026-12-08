// Service worker: makes the app work offline.
//
// It keeps a complete copy of the app's files (HTML, CSS, JavaScript, icons) in the
// browser's cache, and the app is always loaded from that copy. So one start always uses
// one version of the app, never a mix of old and new files (a new file that needs
// something from another new file would otherwise break the start).
//
// Updates ("all or nothing"):
//   1. After the page has loaded, it asks for an update (see app.js).
//   2. The service worker downloads ALL files of the app again into memory. It finds them
//      by itself: index.html names the CSS, the manifest and app.js; each JavaScript file
//      names the files it imports; the manifest names the icons. So there is no list of
//      files to keep up to date.
//   3. Only when every file arrived, the saved copy is replaced (and files the app no
//      longer uses are removed). If anything failed (offline, a broken download), the
//      old copy stays as it is and the next start tries again.
// So a new version is shown at the next start. (Ctrl+F5 skips the service worker and
// always loads the newest files.)
//
// Only files of this app (same address) are handled; the app makes no other requests.
// Your data (sessions, plans) is not here: it is in IndexedDB.

const CACHE = "training-planer";

// Where the search for the app's files starts
const START_FILES = ["./", "index.html", "manifest.webmanifest"];

self.addEventListener("install", (event) => {
  // save a complete copy right away; if that fails, the app still works online
  event.waitUntil(updateApp().catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim()); // also for the page that is already open
});

// The page has loaded: look for a new version. It also sends the files it loaded,
// which are saved too (in case the search above missed one).
self.addEventListener("message", (event) => {
  const urls = (event.data && event.data.cacheUrls) || [];
  event.waitUntil(updateApp(urls).catch(() => {}));
});

// ---------- Update ----------

let running = null; // only one update at a time

function updateApp(pageFiles = []) {
  if (!running) {
    running = downloadAll(pageFiles).finally(() => {
      running = null;
    });
  }
  return running;
}

// The address of a file without "?…" and "#…"; null for files of other websites
function ownUrl(url, base = self.location.href) {
  const full = new URL(url, base);
  if (full.origin !== self.location.origin) return null;
  full.search = "";
  full.hash = "";
  return full.href;
}

async function downloadAll(pageFiles) {
  const files = new Map(); // address -> Response
  const queue = [...START_FILES, ...pageFiles].map((url) => ownUrl(url));

  while (queue.length > 0) {
    const url = queue.shift();
    if (!url || files.has(url)) continue;
    // "no-cache": ask the server, not the browser's short-term copy (an unchanged file
    // is not downloaded again). Offline: fetch fails and the whole update stops.
    const response = await fetch(url, { cache: "no-cache" });
    if (response.status >= 500) throw new Error(`Server problem with ${url}`);
    // not found: a file of the old version that is gone, or something the search
    // misread (e.g. in a comment), so it is not saved
    if (!response.ok) continue;
    files.set(url, response);
    queue.push(...(await filesNamedIn(url, response.clone())));
  }
  // the start page must be there, otherwise something is wrong with the download
  if (!files.has(ownUrl("./"))) throw new Error("The start page is missing");

  // everything is here: replace the copy
  const cache = await caches.open(CACHE);
  for (const [url, response] of files) await cache.put(url, response);
  for (const request of await cache.keys()) {
    if (!files.has(request.url)) await cache.delete(request);
  }
}

// The app's files that a file names (imports, styles, icons, …)
async function filesNamedIn(url, response) {
  const type = response.headers.get("content-type") || "";
  const path = new URL(url).pathname;
  let found = [];
  if (type.includes("html") || path.endsWith("/") || path.endsWith(".html")) {
    const text = await response.text();
    found = [...text.matchAll(/\b(?:src|href)="([^"#][^"]*)"/g)].map((m) => m[1]);
  } else if (path.endsWith(".js")) {
    // import … from "./x.js";   import "./x.js";   import("./x.js")
    const text = await response.text();
    found = [...text.matchAll(/\b(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1]);
  } else if (path.endsWith(".css")) {
    const text = await response.text();
    found = [...text.matchAll(/url\(\s*["']?([^"')]+)/g)].map((m) => m[1]);
  } else if (path.endsWith(".webmanifest")) {
    const manifest = await response.json().catch(() => ({}));
    found = (manifest.icons || []).map((icon) => icon.src);
  }
  return found
    .filter((name) => !/^(data|blob|mailto):/.test(name))
    .map((name) => ownUrl(name, url))
    .filter(Boolean);
}

// ---------- Loading a file ----------

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const isPage = request.mode === "navigate";
      // the saved copy (for the page itself also with "?…" in the address)
      const cached = await cache.match(request, { ignoreSearch: isPage });
      if (cached) return cached;
      // not saved yet (first visit): from the internet; the update saves it later
      try {
        return await fetch(request);
      } catch {
        // offline and not saved: for the page itself use the saved start page
        if (isPage) {
          const page = (await cache.match("./")) || (await cache.match("index.html"));
          if (page) return page;
        }
        return Response.error();
      }
    })()
  );
});
