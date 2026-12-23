/* node tests/offline.test.js — starting without the Firebase library, and the service worker's caches (fakes, no network) */
const fs = require("fs"), path = require("path"), vm = require("vm");
const { JSDOM } = require("jsdom");
const R = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++; else { fail++; console.log("✗ " + name + "\n   got:  " + a + "\n   want: " + b); }
};
const tick = () => new Promise((r) => setTimeout(r, 20));

/* ---------- start-up ---------- */
function page(url, config, firebase, onLine) {
  const w = new JSDOM('<body><div id="splash"></div></body>', { runScripts: "outside-only", url }).window;
  if (config !== undefined) w.PLANNER_FIREBASE = config;
  if (firebase) w.firebase = firebase;
  Object.defineProperty(w.navigator, "onLine", { value: onLine });
  w.eval(R("js/sync.js")); w.eval(R("js/store.js"));
  return w;
}
const CFG = { apiKey: "k", projectId: "p" }, SITE = "https://example.test/planner/";

/* ---------- service worker ---------- */
const BASE = "https://example.test/planner/", LIBRE = /gstatic\.com\/firebasejs/;
function worker(stores, net) {
  const on = {}, abs = (r) => new URL(typeof r === "string" ? r : r.url, BASE).href;
  const open = (n) => {
    const m = stores[n] = stores[n] || {};
    return { match: async (r) => m[abs(r)], put: async (r, v) => { m[abs(r)] = v; }, addAll: async (rs) => { for (const r of rs) m[abs(r)] = { ok: true, body: "app" }; } };
  };
  const caches = {
    open: async (n) => open(n), keys: async () => Object.keys(stores), delete: async (n) => delete stores[n],
    match: async (r) => { for (const n of Object.keys(stores)) if (stores[n][abs(r)]) return stores[n][abs(r)]; }
  };
  const self = { addEventListener: (t, f) => { on[t] = f; }, skipWaiting() {}, clients: { claim() {} }, location: { origin: "https://example.test" } };
  const fetch = async (r) => { const x = net(abs(r)); if (!x) throw new TypeError("offline"); return Object.assign({ clone() { return this; } }, x); };
  vm.runInNewContext(R("sw.js"), { self, caches, fetch, URL, Request: function (u) { this.url = new URL(u, BASE).href; }, Promise, console });
  const life = async (t) => { let p; on[t]({ waitUntil: (x) => { p = x; } }); await p; };
  const get = async (url) => { let p; on.fetch({ request: { method: "GET", url }, respondWith: (x) => { p = x; } }); return p; };
  return { life, get };
}
const libsIn = (st) => Object.keys(st).reduce((n, c) => n + Object.keys(st[c]).filter((u) => LIBRE.test(u)).length, 0);

(async () => {
  for (const [name, fb, onLine, word] of [["nothing loaded, offline", null, false, "İnternet yok"], ["nothing loaded, online", null, true, "reklam engelleyici"], ["only a part loaded", { initializeApp() {} }, true, "reklam engelleyici"]]) {
    const w = page(SITE, CFG, fb, onLine); let store = null;
    w.GDStore.create().then((s) => { store = s; }); await tick();
    const el = w.document.getElementById("noLib");
    eq("library missing (" + name + "): the app says so and opens no store", [!!el && el.textContent.includes(word), store, !!w.document.getElementById("splash"), w.localStorage.length], [true, null, false, 0]);
  }
  {
    const w = page(SITE, CFG, null, false); let n = 0;
    w.PlannerSync.connect(() => n++); await tick();
    w.document.getElementById("noLibGo").click(); w.dispatchEvent(new w.Event("online"));
    eq("'Tekrar dene' and the connection coming back both reload", n, 2);
  }
  for (const [name, url, cfg] of [["no Firebase config", SITE, null], ["opened as a file", "file:///C:/planner/index.html", CFG]]) {
    const w = page(url, cfg, null, true), s = await w.GDStore.create();
    eq(name + ": still this browser's storage", [s.mode, !!w.document.getElementById("noLib")], ["local", false]);
  }

  const online = (u) => ({ ok: true, body: LIBRE.test(u) ? "lib" : "app" }), LIBURL = "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js";
  {
    const st = { "planner-vold": { [LIBURL]: { ok: true, body: "lib" } } };
    const a = worker(st, online); await a.life("install"); await a.life("activate");
    eq("install saves the three library files, activate drops the old app cache", [libsIn(st), "planner-vold" in st], [3, false]);
    /* the next app version: the library is unreachable, only the app files are new */
    st["planner-v0000"] = {};
    const b = worker(st, (u) => (LIBRE.test(u) ? null : online(u))); await b.life("install"); await b.life("activate");
    const off = worker(st, () => null);
    eq("an update keeps the library: it opens offline right after", [libsIn(st), (await off.get(LIBURL)).body, "planner-v0000" in st], [3, "lib", false]);
  }
  {
    const st = {}, a = worker(st, (u) => (LIBRE.test(u) ? null : online(u)));
    await a.life("install");
    eq("a blocked library does not stop the update", [libsIn(st), Object.keys(st).some((k) => /^planner-v/.test(k) && Object.keys(st[k]).length > 5)], [0, true]);
    const bad = worker(st, () => ({ ok: false, body: "error page" })); await bad.get(LIBURL);
    eq("an error page is not saved as the library", libsIn(st), 0);
  }
  console.log(fail ? "✗ " + pass + " passed, " + fail + " failed" : "✓ " + pass + " offline tests passed");
  process.exit(fail ? 1 : 0);
})();
