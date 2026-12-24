/* Planner — service worker: caches the app files so it opens without internet.
   App files: network first (latest version), cache when offline.
   Firebase library: cache first, in a cache of its own that survives app updates (its address carries its version, so
   a copy never goes stale). It is fetched at install: the first start after an update may be offline.
   Firestore / auth requests are never cached. */
const CACHE = "planner-v244dc184";
const SHELL = ["./", "index.html", "css/style.css", "js/core.js", "js/store.js", "js/sync.js", "js/app-state.js", "js/app-ui.js", "js/app-day.js", "js/app-lists.js", "js/app-week.js", "js/app-month.js", "js/app-settings.js", "js/app-quickadd.js", "js/app-dnd.js", "js/app-focus.js", "js/app-deep.js", "js/app-welcome.js", "js/app-news.js", "js/app-sync.js", "js/app-repeat.js", "js/app-stats.js", "js/app-grades.js", "js/app-term.js", "js/app-remind.js", "js/app-swipe.js", "js/app-errlog.js", "js/app.js", "js/firebase-config.js", "manifest.webmanifest", "fonts/plus-jakarta-sans-latin.woff2", "fonts/plus-jakarta-sans-latin-ext.woff2", "icons/apple-touch-icon.png", "icons/icon-192.png"];
const LIB = "planner-lib-10.14.1";
const LIBS = ["app", "auth", "firestore"].map((n) => "https://www.gstatic.com/firebasejs/10.14.1/firebase-" + n + "-compat.js");

/* one library file: the saved copy, else the network (asked with CORS, so an error page is recognised and not saved) */
async function libFile(url) {
  const c = await caches.open(LIB), hit = await c.match(url);
  if (hit) return hit;
  const res = await fetch(url, { mode: "cors", credentials: "omit" });
  if (res.ok) await c.put(url, res.clone()).catch(() => {});   /* storage full: still answer */
  return res;
}

self.addEventListener("install", (e) => {
  /* the library must not hold back an update: where it is blocked, the app says so itself (js/sync.js) */
  e.waitUntil(Promise.all(LIBS.map((u) => libFile(u).catch(() => {}))).then(() => caches.open(CACHE)).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== LIB).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
/* tapping a reminder brings the app to the front */
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ("focus" in c) return c.focus(); }
    return self.clients.openWindow("./");
  }));
});
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET") return;
  const u = new URL(r.url);
  const lib = u.hostname === "www.gstatic.com" && u.pathname.startsWith("/firebasejs/");
  if (lib) {
    e.respondWith(libFile(r.url).catch(() => fetch(r)));
    return;
  }
  if (u.origin !== self.location.origin) return;
  /* revalidate with the server every time (GitHub Pages sets a 10-minute HTTP cache) */
  e.respondWith(fetch(r, { cache: "no-cache" }).then((res) => {
    if (res.ok) { const cp = res.clone(); caches.open(CACHE).then((c) => c.put(r, cp)); }
    return res;
  }).catch(() => caches.match(r, { ignoreSearch: true }).then((hit) => hit || caches.match("index.html"))));
});
