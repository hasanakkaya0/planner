/* Planner — storage layer.
   Three backends, one interface:
     cloud    : page published on claude.ai → artifact database
     firebase : GitHub Pages build → Firebase Firestore (signed in; phone + computer stay in sync)
     local    : index.html opened directly → this browser's localStorage
   Interface:
     watch(col, cb)        → unsub   cb([{id, ...fields}])
     watchDoc(col, id, cb) → unsub   cb(fields | null)
     set / update / del    → Promise
     patchDoc(col, id, patch) → Promise   patch = {field: value…, arrays: {field: {remove: [...], add: [...]}}}: writes the
                           plain fields and merges the arrays (removes entries equal to `remove`, adds `add` entries that
                           are not there). Creates the document when missing. Firestore does the array part on the server
                           (arrayRemove / arrayUnion), so two devices writing the same document keep both changes.
                           maps: {field: {set: {key: value}, del: [key]}} does the same for single keys of a map field.
     dump()                → Promise<{col: {id: fields}}>
     bulk(data)            → Promise   (restore from backup; documents with the same id are overwritten) */
(function (root) {
  "use strict";

  var COLS = ["tasks", "habits", "habitlog", "days", "recurring", "settings", "focus", "grades"];
  var QUERY = {
    tasks: { order: ["createdAt", "desc"], limit: 3000 },
    habits: { order: ["order", "asc"], limit: 100 },
    habitlog: { order: ["date", "desc"], limit: 1500 },
    recurring: { order: ["createdAt", "asc"], limit: 200 },
    days: { order: ["date", "desc"], limit: 1000 },
    focus: { order: ["start", "desc"], limit: 3000 },
    grades: { order: ["order", "asc"], limit: 200 }
  };
  var BATCH = 400;   /* Firestore allows 500 writes per batch */
  var LS_KEY = "gunDefteri.v1";

  /* deep equality that ignores key order (as Firestore compares array entries) */
  function stableJson(v) {
    if (Array.isArray(v)) return "[" + v.map(stableJson).join(",") + "]";
    if (v && typeof v === "object") return "{" + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ":" + stableJson(v[k]); }).join(",") + "}";
    return JSON.stringify(v);
  }
  /* patchDoc in plain JS: the same result Firestore gives (see the interface above) */
  function applyPatch(doc, patch) {
    var out = JSON.parse(JSON.stringify(doc || {})), arrays = patch.arrays || {}, maps = patch.maps || {};
    Object.keys(patch).forEach(function (k) { if (k !== "arrays" && k !== "maps") out[k] = JSON.parse(JSON.stringify(patch[k])); });
    Object.keys(arrays).forEach(function (f) {
      var a = arrays[f], rem = (a.remove || []).map(stableJson);
      var cur = (Array.isArray(out[f]) ? out[f] : []).filter(function (x) { return rem.indexOf(stableJson(x)) < 0; });
      (a.add || []).forEach(function (x) { var sx = stableJson(x); if (!cur.some(function (y) { return stableJson(y) === sx; })) cur.push(JSON.parse(JSON.stringify(x))); });
      out[f] = cur;
    });
    Object.keys(maps).forEach(function (f) {
      var m = out[f] && typeof out[f] === "object" && !Array.isArray(out[f]) ? out[f] : {};
      Object.keys(maps[f].set || {}).forEach(function (k) { m[k] = maps[f].set[k]; });
      (maps[f].del || []).forEach(function (k) { delete m[k]; });
      out[f] = m;
    });
    return out;
  }

  function rows(snapDocs) {
    return snapDocs.map(function (d) { return Object.assign({ id: d.id }, d.data() || {}); });
  }

  /* ---------- bulut ---------- */
  /* pre: collection path prefix ("users/<uid>/" on Firebase; empty on claude.ai) */
  function cloudStore(db, pre) {
    pre = pre || "";
    function q(col) {
      var c = db.collection(pre + col), o = QUERY[col];
      return o ? c.orderBy(o.order[0], o.order[1]).limit(o.limit) : c;
    }
    var queue = {};   /* document path → the last patchDoc on it (see there) */
    function track(p) {
      api.pending++; if (api.onPending) api.onPending(api.pending);
      var done = function () { api.pending--; if (api.onPending) api.onPending(api.pending); };
      p.then(done, done);
      return p;
    }
    var api = {
      mode: "cloud",
      persistent: true,
      /* set by the app: called (col, limit) when a live list is full, i.e. older documents may be hidden */
      onLimit: null,
      watch: function (col, cb, onErr) {
        var lim = QUERY[col] && QUERY[col].limit;
        return q(col).onSnapshot(function (s) {
          if (lim && s.docs.length >= lim && api.onLimit) api.onLimit(col, lim);
          cb(rows(s.docs));
        }, onErr);
      },
      watchDoc: function (col, id, cb, onErr) {
        return db.doc(pre + col + "/" + id).onSnapshot(function (s) { cb(s.exists ? (s.data() || {}) : null); }, onErr);
      },
      /* documents whose field value is within [from, to] (e.g. the days of a week / month) */
      watchRange: function (col, field, from, to, cb, onErr) {
        return db.collection(pre + col).where(field, ">=", from).where(field, "<=", to).limit(100)
          .onSnapshot(function (s) { cb(rows(s.docs)); }, onErr);
      },
      getDoc: function (col, id) { return db.doc(pre + col + "/" + id).get().then(function (d) { return d.exists ? (d.data() || {}) : null; }); },
      /* writes not yet confirmed by the server (a write only settles once it is committed there; offline it stays pending) */
      pending: 0,
      onPending: null,
      set: function (col, id, data) { return track(db.doc(pre + col + "/" + id).set(data)); },
      update: function (col, id, patch) { return track(db.doc(pre + col + "/" + id).update(patch)); },
      del: function (col, id) { return track(db.doc(pre + col + "/" + id).delete()); },
      patchDoc: function (col, id, patch) {
        var ref = db.doc(pre + col + "/" + id), arrays = patch.arrays || {}, maps = patch.maps || {};
        var fs = root.firebase && root.firebase.firestore, FV = fs && fs.FieldValue;
        if (FV && FV.arrayUnion && FV.arrayRemove && typeof db.batch === "function") {
          /* Firestore: one batch (queued while offline) — the plain fields, then the removals, then the additions */
          var b = db.batch(), plain = {};
          Object.keys(patch).forEach(function (k) { if (k !== "arrays" && k !== "maps") plain[k] = patch[k]; });
          /* a merge write touches only the keys it names; a map without keys would replace the whole field: leave it out */
          Object.keys(maps).forEach(function (f) {
            var m = Object.assign({}, maps[f].set);
            (maps[f].del || []).forEach(function (k) { m[k] = FV.delete(); });
            if (Object.keys(m).length) plain[f] = m;
          });
          b.set(ref, plain, { merge: true });
          Object.keys(arrays).forEach(function (f) { var o = {}; if ((arrays[f].remove || []).length) { o[f] = FV.arrayRemove.apply(FV, arrays[f].remove); b.set(ref, o, { merge: true }); } });
          Object.keys(arrays).forEach(function (f) { var o = {}; if ((arrays[f].add || []).length) { o[f] = FV.arrayUnion.apply(FV, arrays[f].add); b.set(ref, o, { merge: true }); } });
          return track(b.commit());
        }
        /* a database without array operations (claude.ai): read the latest version, merge here, write it. One at a
           time per document: two quick ticks must not both start from the same version. */
        var path = col + "/" + id, run = function () { return ref.get().then(function (d) { return ref.set(applyPatch(d.exists ? d.data() : null, patch)); }); };
        var p = (queue[path] || Promise.resolve()).then(run, run);
        queue[path] = p;
        return track(p);
      },
      dump: function () {
        var out = {};
        return COLS.reduce(function (p, col) {
          return p.then(function () {
            /* backup reads everything: no limit, and no orderBy (it would skip documents missing that field) */
            return db.collection(pre + col).get().then(function (s) {
              out[col] = {};
              s.docs.forEach(function (d) { out[col][d.id] = d.data(); });
            });
          });
        }, Promise.resolve()).then(function () { return out; });
      },
      bulk: function (data) {
        var jobs = [];
        COLS.forEach(function (col) {
          Object.keys(data[col] || {}).forEach(function (id) { jobs.push([col, id, data[col][id]]); });
        });
        var done = function () { return jobs.length; };
        if (typeof db.batch !== "function") {
          /* database without batch support: one write per document, sequentially */
          return jobs.reduce(function (p, j) {
            return p.then(function () { return db.doc(pre + j[0] + "/" + j[1]).set(j[2]); });
          }, Promise.resolve()).then(done);
        }
        var chunks = [];
        for (var i = 0; i < jobs.length; i += BATCH) chunks.push(jobs.slice(i, i + BATCH));
        return chunks.reduce(function (p, chunk) {
          return p.then(function () {
            var b = db.batch();
            chunk.forEach(function (j) { b.set(db.doc(pre + j[0] + "/" + j[1]), j[2]); });
            return b.commit();
          });
        }, Promise.resolve()).then(done);
      }
    };
    return api;
  }

  /* ---------- yerel ---------- */
  function localStore() {
    var state = {}, persistent = true;
    COLS.forEach(function (c) { state[c] = {}; });
    try {
      var raw = root.localStorage.getItem(LS_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        COLS.forEach(function (c) { if (parsed[c] && typeof parsed[c] === "object") state[c] = parsed[c]; });
      }
    } catch (e) { persistent = false; }

    var colL = {}, docL = {};
    function save() {
      try { root.localStorage.setItem(LS_KEY, JSON.stringify(state)); }
      catch (e) { persistent = false; api.persistent = false; }
    }
    function list(col) {
      var o = QUERY[col], arr = Object.keys(state[col]).map(function (id) { return Object.assign({ id: id }, state[col][id]); });
      if (o) {
        var f = o.order[0], dir = o.order[1] === "desc" ? -1 : 1;
        arr.sort(function (a, b) {
          var x = a[f], y = b[f];
          if (x === y) return a.id < b.id ? -1 : 1;
          if (x === undefined) return 1;
          if (y === undefined) return -1;
          return (x < y ? -1 : 1) * dir;
        });
      }
      return arr;
    }
    function emit(col, id) {
      (colL[col] || []).forEach(function (cb) { cb(list(col)); });
      var k = col + "/" + id;
      (docL[k] || []).forEach(function (cb) { cb(state[col][id] ? Object.assign({}, state[col][id]) : null); });
    }
    function emitAll() {
      COLS.forEach(function (col) { (colL[col] || []).forEach(function (cb) { cb(list(col)); }); });
      Object.keys(docL).forEach(function (k) {
        var p = k.split("/"), v = state[p[0]][p[1]];
        docL[k].forEach(function (cb) { cb(v ? Object.assign({}, v) : null); });
      });
    }
    function merge(a, b) {
      var out = Object.assign({}, a);
      Object.keys(b).forEach(function (k) {
        var v = b[k];
        if (v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object" && !Array.isArray(out[k])) out[k] = merge(out[k], v);
        else out[k] = v;
      });
      return out;
    }
    /* pick up changes made in another tab */
    try {
      root.addEventListener("storage", function (e) {
        if (e.key !== LS_KEY || !e.newValue) return;
        try {
          var p = JSON.parse(e.newValue);
          COLS.forEach(function (c) { state[c] = (p[c] && typeof p[c] === "object") ? p[c] : {}; });
          emitAll();
        } catch (err) { /* corrupt data: ignore */ }
      });
    } catch (e) { /* node */ }

    var api = {
      mode: "local",
      persistent: persistent,
      watch: function (col, cb) {
        (colL[col] = colL[col] || []).push(cb);
        setTimeout(function () { cb(list(col)); }, 0);
        return function () { colL[col] = (colL[col] || []).filter(function (x) { return x !== cb; }); };
      },
      watchRange: function (col, field, from, to, cb) {
        function wrap(all) { cb(all.filter(function (r) { return r[field] >= from && r[field] <= to; })); }
        (colL[col] = colL[col] || []).push(wrap);
        setTimeout(function () { wrap(list(col)); }, 0);
        return function () { colL[col] = (colL[col] || []).filter(function (x) { return x !== wrap; }); };
      },
      watchDoc: function (col, id, cb) {
        var k = col + "/" + id;
        (docL[k] = docL[k] || []).push(cb);
        setTimeout(function () { cb(state[col][id] ? Object.assign({}, state[col][id]) : null); }, 0);
        return function () { docL[k] = (docL[k] || []).filter(function (x) { return x !== cb; }); };
      },
      getDoc: function (col, id) { return Promise.resolve(state[col][id] ? JSON.parse(JSON.stringify(state[col][id])) : null); },
      set: function (col, id, data) {
        state[col][id] = JSON.parse(JSON.stringify(data)); save(); emit(col, id); return Promise.resolve();
      },
      update: function (col, id, patch) {
        if (!state[col][id]) return Promise.reject({ code: "invalid_argument", message: "Belge yok." });
        state[col][id] = merge(state[col][id], JSON.parse(JSON.stringify(patch))); save(); emit(col, id); return Promise.resolve();
      },
      del: function (col, id) { delete state[col][id]; save(); emit(col, id); return Promise.resolve(); },
      patchDoc: function (col, id, patch) { state[col][id] = applyPatch(state[col][id], patch); save(); emit(col, id); return Promise.resolve(); },
      dump: function () { return Promise.resolve(JSON.parse(JSON.stringify(state))); },
      bulk: function (data) {
        var n = 0;
        COLS.forEach(function (col) {
          Object.keys(data[col] || {}).forEach(function (id) { state[col][id] = data[col][id]; n++; });
        });
        save(); emitAll(); return Promise.resolve(n);
      },
      isEmpty: function () { return COLS.every(function (c) { return !Object.keys(state[c]).length; }); }
    };
    return api;
  }

  /* inside claude.ai: its database; with a Firebase config: Firebase (GitHub Pages / phone); otherwise local */
  function create() {
    var c = root.claude;
    if ((!c || typeof c.use !== "function") && root.PlannerSync && root.PlannerSync.configured()) {
      return root.PlannerSync.connect().then(function (r) {
        var s = cloudStore(r.db, "users/" + r.user.uid + "/");
        s.mode = "firebase"; s.user = r.user; s.signOut = r.signOut;
        return s;
      });
    }
    if (!c || typeof c.use !== "function") return Promise.resolve(localStore());
    return c.use("db").then(function (db) {
      if (!db) { var s = localStore(); s.fallback = true; return s; }
      return cloudStore(db);
    }, function () { var s = localStore(); s.fallback = true; return s; });
  }

  var GDStore = { create: create, localStore: localStore, cloudStore: cloudStore, applyPatch: applyPatch, COLS: COLS };
  if (typeof module !== "undefined" && module.exports) module.exports = GDStore;
  else root.GDStore = GDStore;
})(typeof window !== "undefined" ? window : globalThis);
