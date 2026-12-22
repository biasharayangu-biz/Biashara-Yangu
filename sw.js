// Biashara Yangu service worker: keeps the app files on the phone so it opens without internet.
var V = 'by-v1';
var LOCAL = ['./', 'index.html', 'admin.html', 'app.html', 'fb-api.js', 'firebase-config.js', 'manifest.json', 'icon-192.png', 'icon-512.png'];
var FB = ['app', 'auth', 'firestore'].map(function (n) { return 'https://www.gstatic.com/firebasejs/10.12.2/firebase-' + n + '-compat.js'; });

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) {
    return Promise.all(LOCAL.map(function (u) { return c.add(u).catch(function () {}); })
      .concat(FB.map(function (u) { return fetch(u, { mode: 'no-cors' }).then(function (r) { return c.put(u, r); }).catch(function () {}); })));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== V; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var r = e.request; if (r.method !== 'GET') return;
  var u = new URL(r.url);
  var same = u.origin === location.origin;
  var stat = u.hostname === 'www.gstatic.com' || u.hostname === 'fonts.gstatic.com' || u.hostname === 'fonts.googleapis.com';
  if (!same && !stat) return; // Firebase data calls are handled by Firestore's own offline copy
  e.respondWith(caches.open(V).then(function (c) {
    return c.match(r, { ignoreSearch: true }).then(function (hit) {
      var net = fetch(r).then(function (res) { if (res && (res.ok || res.type === 'opaque')) c.put(r, res.clone()); return res; }).catch(function () { return null; });
      if (hit) { e.waitUntil(net); return hit; }          // saved copy first, refresh in background
      return net.then(function (res) { return res || (r.mode === 'navigate' ? c.match('index.html') : Response.error()); });
    });
  }));
});
