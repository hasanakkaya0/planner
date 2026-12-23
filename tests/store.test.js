/* node tests/store.test.js — cloudStore against a small fake Firestore (limits, backup, batched restore) */
const GDStore = require("../js/store.js");
let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++; else { fail++; console.log("✗ " + name + "\n   got:  " + a + "\n   want: " + b); }
};

/* fake Firestore: data = { "users/u/tasks": { id: fields } } */
function fakeDb(data, opts) {
  const log = { queries: [], batches: [], singles: 0 };
  const snap = (col, order, lim) => {
    let docs = Object.keys(data[col] || {}).map((id) => ({ id, data: () => data[col][id] }));
    if (order) {   /* like Firestore: orderBy skips documents that lack the field */
      docs = docs.filter((d) => d.data()[order[0]] !== undefined)
        .sort((a, b) => (a.data()[order[0]] < b.data()[order[0]] ? -1 : 1) * (order[1] === "desc" ? -1 : 1));
    }
    if (lim) docs = docs.slice(0, lim);
    return { docs };
  };
  const coll = (col, order, lim) => ({
    orderBy: (f, d) => coll(col, [f, d], lim),
    limit: (n) => coll(col, order, n),
    onSnapshot: (cb) => { log.queries.push({ col, order, lim }); cb(snap(col, order, lim)); return () => {}; },
    get: () => { log.queries.push({ col, order, lim, get: true }); return Promise.resolve(snap(col, order, lim)); }
  });
  const ref = (path) => ({ path, update: (v) => (opts && opts.slow ? opts.slow() : Promise.resolve()), delete: () => (opts && opts.slow ? opts.slow() : Promise.resolve()), set: (v) => { log.singles++; const i = path.lastIndexOf("/"); (data[path.slice(0, i)] = data[path.slice(0, i)] || {})[path.slice(i + 1)] = v; return Promise.resolve(); } });
  const db = { collection: coll, doc: ref };
  if (!opts || opts.batch !== false) {
    db.batch = () => {
      const ops = [];
      return {
        set: (r, v) => ops.push([r, v]),
        commit: () => { log.batches.push(ops.length); ops.forEach(([r, v]) => { const i = r.path.lastIndexOf("/"); (data[r.path.slice(0, i)] = data[r.path.slice(0, i)] || {})[r.path.slice(i + 1)] = v; }); return Promise.resolve(); }
      };
    };
  }
  return { db, log };
}

(async () => {
  /* 1) backup is complete: no limit, no orderBy, includes docs missing the sort field */
  const tasks = {};
  for (let i = 0; i < 3500; i++) tasks["t" + i] = { title: "x", createdAt: i };
  tasks.legacy = { title: "no createdAt" };
  const f1 = fakeDb({ "users/u/tasks": tasks });
  const S1 = GDStore.cloudStore(f1.db, "users/u/");
  const dump = await S1.dump();
  eq("dump has every task", Object.keys(dump.tasks).length, 3501);
  eq("dump includes doc without createdAt", !!dump.tasks.legacy, true);
  eq("dump queries are unlimited and unordered", f1.log.queries.filter((q) => q.get).every((q) => !q.lim && !q.order), true);

  /* 2) live list full → onLimit fires once per snapshot; not full → silent */
  const f2 = fakeDb({ "users/u/tasks": tasks });
  const S2 = GDStore.cloudStore(f2.db, "users/u/");
  const hits = [];
  S2.onLimit = (col, lim) => hits.push([col, lim]);
  let rowsSeen = 0;
  S2.watch("tasks", (r) => { rowsSeen = r.length; });
  eq("watch is capped at the limit", rowsSeen, 3000);
  eq("onLimit reported", hits, [["tasks", 3000]]);
  const f3 = fakeDb({ "users/u/tasks": { a: { createdAt: 1 } } });
  const S3 = GDStore.cloudStore(f3.db, "users/u/");
  let called = false;
  S3.onLimit = () => { called = true; };
  S3.watch("tasks", () => {});
  eq("onLimit silent when list is not full", called, false);

  /* 3) restore uses batches of ≤ 400 */
  const data = { tasks: {} };
  for (let i = 0; i < 1000; i++) data.tasks["t" + i] = { title: "n" + i };
  const store = {};
  const f4 = fakeDb(store);
  const S4 = GDStore.cloudStore(f4.db, "users/u/");
  const n = await S4.bulk(data);
  eq("bulk returns the count", n, 1000);
  eq("bulk writes in batches", f4.log.batches, [400, 400, 200]);
  eq("bulk wrote the documents", Object.keys(store["users/u/tasks"]).length, 1000);

  /* 4) database without batch support falls back to single writes */
  const store5 = {};
  const f5 = fakeDb(store5, { batch: false });
  const S5 = GDStore.cloudStore(f5.db, "");
  await S5.bulk({ tasks: { a: { title: "x" }, b: { title: "y" } } });
  eq("fallback: single writes", f5.log.singles, 2);

  /* 5) pending writes are counted until the server confirms them */
  let ctl; const slow = () => new Promise((res, rej) => { ctl = { res, rej }; });
  const f6 = fakeDb({}, { slow });
  const S6 = GDStore.cloudStore(f6.db, "users/u/");
  const seen6 = []; S6.onPending = (n) => seen6.push(n);
  const w6 = S6.update("tasks", "a", { done: true });
  eq("a write in flight counts as pending", [S6.pending, seen6], [1, [1]]);
  ctl.res(); await w6;
  eq("confirmed write is no longer pending", [S6.pending, seen6], [0, [1, 0]]);
  const w7 = S6.del("tasks", "a"); let failed = false; const w7r = w7.catch(() => { failed = true; });
  ctl.rej({ code: "x" }); await w7r;
  eq("a failed write is no longer pending either", [S6.pending, failed], [0, true]);

  /* 6) patchDoc: two devices change the same day; Firestore merges the array changes on the server */
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  function fsLike() {
    const docs = {}, log = [];
    const applyOne = (path, v, opts) => {
      const cur = opts && opts.merge ? Object.assign({}, docs[path] || {}) : {};
      Object.keys(v).forEach((k) => {
        const x = v[k];
        if (x && x.__fv === "union") { const a = (cur[k] || []).slice(); x.a.forEach((e) => { if (!a.some((y) => same(y, e))) a.push(e); }); cur[k] = a; }
        else if (x && x.__fv === "remove") cur[k] = (cur[k] || []).filter((y) => !x.a.some((e) => same(y, e)));
        else if (opts && opts.merge && x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).length) {
          /* a merge write names single keys of a map; an empty map replaces the field (as in Firestore) */
          cur[k] = Object.assign({}, cur[k]);
          Object.keys(x).forEach((m) => { if (x[m] && x[m].__fv === "delete") delete cur[k][m]; else cur[k][m] = x[m]; });
        } else cur[k] = x;
      });
      docs[path] = cur;
    };
    const ref = (path) => ({ path, set: (v, o) => { log.push(["set", o]); applyOne(path, v, o); return Promise.resolve(); }, get: () => Promise.resolve({ exists: !!docs[path], data: () => docs[path] }) });
    const db = { doc: ref, collection: () => ({}), batch: () => { const ops = []; return { set: (r, v, o) => ops.push([r, v, o]), commit: () => { log.push(["batch", ops.map((x) => Object.keys(x[1]).join("+") + (x[2] && x[2].merge ? "/merge" : ""))]); ops.forEach(([r, v, o]) => applyOne(r.path, v, o)); return Promise.resolve(); } }; } };
    return { db, docs, log };
  }
  globalThis.firebase = { firestore: { FieldValue: { arrayUnion: (...a) => ({ __fv: "union", a }), arrayRemove: (...a) => ({ __fv: "remove", a }), delete: () => ({ __fv: "delete" }) } } };
  const fs1 = fsLike(), F = GDStore.cloudStore(fs1.db, "users/u/");
  const B1 = { id: "b1", s: 540, e: 600, t: "MATH", c: "ders" }, B2 = { id: "b2", s: 660, e: 720, t: "STAT", c: "ders" }, B3 = { id: "b3", s: 900, e: 960, t: "Spor", c: "kisisel" };
  fs1.docs["users/u/days/2026-12-22"] = { date: "2026-12-22", blocks: [B1], note: "sabah", skip: [] };
  /* both devices read the same version, then write their change (the phone's arrives later, after being offline) */
  await F.patchDoc("days", "2026-12-22", { date: "2026-12-22", arrays: { blocks: { remove: [], add: [B3] } } });
  await F.patchDoc("days", "2026-12-22", { date: "2026-12-22", arrays: { blocks: { remove: [B1], add: [Object.assign({}, B1, { e: 630 }), B2] } } });
  const d1 = fs1.docs["users/u/days/2026-12-22"];
  eq("Firestore: both devices' blocks are kept, the edit replaced the old block, the note was not touched", [d1.blocks.map((b) => b.id + ":" + b.e), d1.note], [["b3:960", "b1:630", "b2:720"], "sabah"]);
  eq("Firestore: one batch of merge writes (fields, then removals, then additions)", fs1.log[fs1.log.length - 1], ["batch", ["date/merge", "blocks/merge", "blocks/merge"]]);
  /* single keys of a map (habit ticks, the ticked days of a recurring task) */
  fs1.docs["users/u/habitlog/2026-12-22"] = { date: "2026-12-22", done: { spor: true } };
  const tick = (St, m) => St.patchDoc("habitlog", "2026-12-22", { date: "2026-12-22", maps: { done: m } });
  await tick(F, { set: { kitap: true } }); await tick(F, { set: { ders: true } }); await tick(F, { del: ["spor"] });
  eq("Firestore: ticks from two devices are all kept, an untick removes only its own key", fs1.docs["users/u/habitlog/2026-12-22"], { date: "2026-12-22", done: { kitap: true, ders: true } });
  await tick(F, { set: {}, del: [] });
  eq("Firestore: a patch without keys does not empty the map", Object.keys(fs1.docs["users/u/habitlog/2026-12-22"].done), ["kitap", "ders"]);
  /* 7) a database without array operations (claude.ai): read the latest, merge, write */
  delete globalThis.firebase;
  const fs2 = fsLike(), A = GDStore.cloudStore(fs2.db, "");
  fs2.docs["days/2026-12-22"] = { date: "2026-12-22", blocks: [B1, B3], note: "x", skip: [] };
  await A.patchDoc("days", "2026-12-22", { date: "2026-12-22", note: "y", arrays: { blocks: { remove: [], add: [B2] }, skip: { remove: [], add: ["r1"] } } });
  eq("without array operations: the latest version is read and merged", [fs2.docs["days/2026-12-22"].blocks.map((b) => b.id), fs2.docs["days/2026-12-22"].note, fs2.docs["days/2026-12-22"].skip], [["b1", "b3", "b2"], "y", ["r1"]]);
  fs2.docs["habitlog/2026-12-22"] = { date: "2026-12-22", done: { spor: true } };
  await Promise.all([tick(A, { set: { kitap: true } }), tick(A, { set: { ders: true } }), tick(A, { del: ["spor"] })]);
  eq("without array operations: quick ticks do not overwrite each other", fs2.docs["habitlog/2026-12-22"].done, { kitap: true, ders: true });
  /* 8) the local store does the same, and creates a missing document */
  const L = GDStore.localStore();
  await L.patchDoc("days", "2026-12-23", { date: "2026-12-23", note: "", arrays: { blocks: { remove: [B1], add: [B2] } } });
  eq("local store: a missing day is created from the patch", await L.getDoc("days", "2026-12-23"), { date: "2026-12-23", note: "", blocks: [B2] });

  console.log((fail ? "✗ " : "✓ ") + pass + " store tests passed" + (fail ? ", " + fail + " failed" : ""));
  process.exit(fail ? 1 : 0);
})();
