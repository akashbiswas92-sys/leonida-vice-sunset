/* Offline/fast-reload cache for Leonida: Vice Sunset.
   - Game assets (models, textures, clips) and the pinned three.js CDN
     builds: served from the phone's cache instantly, refreshed in the
     background so a new deploy is picked up on the next visit.
   - Pages and scripts (html/js/css): network first, cache as fallback, so
     code updates are never stuck behind an old copy. */
var CACHE = "lvs-cache-v102";
// models and textures keep their own cache across updates (refreshed in the background), so a
// new version doesn't make a phone download every model again
var ASSETS = "lvs-assets-v1";
var CDN = /^https:\/\/(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|unpkg\.com)\//;

self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf("lvs-cache-") === 0 && k !== CACHE || k.indexOf("lvs-assets-") === 0 && k !== ASSETS; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function put(req, res, name) {
  if (res && (res.ok || res.type === "opaque")) {
    var copy = res.clone();
    caches.open(name || CACHE).then(function (c) { c.put(req, copy); });
  }
  return res;
}

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  var sameOrigin = url.origin === self.location.origin;
  if (CDN.test(req.url)) {
    // versioned library builds never change: cache first
    e.respondWith(caches.match(req).then(function (hit) {
      return hit || fetch(req).then(function (res) { return put(req, res); });
    }));
  } else if (sameOrigin && url.pathname.indexOf("/assets/") >= 0) {
    // stale-while-revalidate
    e.respondWith(caches.match(req).then(function (hit) {
      var net = fetch(req).then(function (res) { return put(req, res, ASSETS); });
      if (hit) { e.waitUntil(net.catch(function () {})); return hit; }
      return net;
    }));
  } else if (sameOrigin) {
    // "no-cache": always ask the server (a cheap check when nothing changed), never
    // the browser's own 10-minute copy, so every file comes from the same deploy
    var fresh = req.mode === "navigate" ? fetch(req.url, { cache: "no-cache", credentials: "same-origin" }) : fetch(req, { cache: "no-cache" });
    e.respondWith(fresh.then(function (res) { return put(req, res); })
      .catch(function () { return caches.match(req); }));
  }
});
