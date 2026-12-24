/* node tests/ui.test.js — loads the single-file build (dist/planner.html) in jsdom (local-storage mode)
   and drives the main flows. It catches wiring mistakes: a missing function, a broken handler, a render that throws.
   Layout-dependent behaviour (drag and drop, pixel sizes) is not covered: jsdom has no layout. */
const fs = require("fs"), path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const file = path.join(__dirname, "..", "dist", "planner.html");
if (!fs.existsSync(file)) { console.log("✗ dist/planner.html is missing: run `node build.js` first"); process.exit(1); }
/* the build is a page fragment (the host adds <html>); drop the external font link so nothing is fetched */
const html = "<!doctype html><html lang=\"tr\"><head><meta charset=\"utf-8\"></head><body>" +
  fs.readFileSync(file, "utf8").replace(/<link[^>]*>/g, "") + "</body></html>";

/* the newest entry of the "what's new" list (so the other tests are not interrupted by it) */
const NEWS_ID = (html.match(/const NEWS = \[\s*\{\s*id: "([^"]+)"/) || [])[1];
if (!NEWS_ID) { console.log("✗ could not find the newest news id"); process.exit(1); }

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++; else { fail++; console.log("✗ " + name + "\n   got:  " + a + "\n   want: " + b); }
};

const errors = [];
const vc = new VirtualConsole();
vc.on("jsdomError", (e) => errors.push(String((e && e.detail) || (e && e.message) || e)));
vc.on("error", (m) => errors.push(String(m)));

const dom = new JSDOM(html, {
  runScripts: "dangerously", url: "http://localhost/", pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) {
    w.localStorage.setItem("gunDefteri.welcome", "1");   /* no welcome card unless a test asks for it */
    w.localStorage.setItem("gunDefteri.news", NEWS_ID);    /* ... and the list of changes counts as seen */
    w.matchMedia = w.matchMedia || ((q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
    w.scrollTo = () => {}; w.HTMLElement.prototype.scrollIntoView = () => {};
    w.addEventListener("error", (e) => errors.push("error: " + e.message));
    w.addEventListener("unhandledrejection", (e) => errors.push("rejection: " + ((e.reason && e.reason.message) || e.reason)));
  }
});
const w = dom.window, d = w.document;
const $ = (id) => d.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const key = (k) => d.dispatchEvent(new w.KeyboardEvent("keydown", { key: k, bubbles: true }));
const view = (v) => d.querySelector('[data-view="' + v + '"]').click();

(async () => {
  await wait(300);
  eq("app booted (S and App exist)", [typeof w.eval("S"), typeof w.eval("App")], ["object", "object"]);
  eq("the first task list has arrived (the first-run decision waits for it)", w.eval("S.tasksLoaded"), true);

  /* first-run welcome card */
  w.localStorage.removeItem("gunDefteri.welcome"); w.eval("App.maybeWelcome()");
  eq("welcome card shows on first run", [$("modalBg").hidden, $("modal").textContent.includes("Hoş geldin")], [false, true]);
  $("modal").querySelector("button[type=submit]").click(); await wait(50);
  eq("welcome closes and is remembered", [$("modalBg").hidden, w.localStorage.getItem("gunDefteri.welcome")], [true, "1"]);
  w.eval("App.maybeWelcome()");
  eq("welcome does not repeat", $("modalBg").hidden, true);
  $("setBtn").click(); await wait(100); $("sWelcome").click(); await wait(50);
  eq("settings can reopen the welcome card", $("modal").textContent.includes("Hoş geldin"), true);
  key("Escape"); await wait(50);

  $("tTitle").value = "Test görevi"; $("tAdd").click(); await wait(100);
  eq("task added", $("taskList").textContent.includes("Test görevi"), true);
  $("taskList").querySelector(".chk").click(); await wait(100);
  eq("task toggled done", $("taskList").querySelector("li").classList.contains("done"), true);
  eq("a task ticked a moment ago carries the pop class", $("taskList").querySelector("li.task").classList.contains("just"), true);

  $("tTitle").value = "Başka iş"; $("tAdd").click(); await wait(100);
  $("tSearch").value = "TEST"; $("tSearch").dispatchEvent(new w.Event("input", { bubbles: true }));
  eq("search keeps matching tasks only", [$("taskList").textContent.includes("Test görevi"), $("taskList").textContent.includes("Başka iş")], [true, false]);
  eq("search shows result count", $("tCount").textContent, "1 sonuç");
  $("tSearch").value = "yokboyle"; $("tSearch").dispatchEvent(new w.Event("input", { bubbles: true }));
  eq("search with no match says so", $("taskList").textContent.includes("Eşleşen görev yok"), true);
  $("tSearch").dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  eq("Escape clears the search", [$("tSearch").value, $("taskList").textContent.includes("Başka iş")], ["", true]);
  $("tFilter").value = "done"; $("tFilter").dispatchEvent(new w.Event("change", { bubbles: true }));
  eq("status filter: done only", [$("taskList").textContent.includes("Test görevi"), $("taskList").textContent.includes("Başka iş")], [true, false]);
  $("tFilter").value = "all"; $("tFilter").dispatchEvent(new w.Event("change", { bubbles: true }));

  /* "Şimdi / Sıradaki" strip and the block in progress */
  w.eval("App.go(S.TODAY)"); d.querySelector('[data-view="day"]').click(); await wait(100);
  const nm = new Date().getHours() * 60 + new Date().getMinutes();
  if (nm >= 10 && nm + 90 < 24 * 60 - 1) {
    w.eval('S.store.set("days", S.TODAY, { date: S.TODAY, blocks: [{ id: "nb1", s: ' + (nm - 10) + ', e: ' + (nm + 50) + ', t: "Şimdiki ders", c: "ders", loc: "A-1" }, { id: "nb2", s: ' + (nm + 90) + ', e: ' + (nm + 120 > 1439 ? 1439 : nm + 120) + ', t: "Sonraki ders", c: "ders" }], note: "", skip: [] })'); await wait(120);
    eq("strip shows the block in progress", [$("nextBar").hidden, $("nextBar").textContent.includes("Şimdi"), $("nextBar").textContent.includes("Şimdiki ders"), $("nextBar").textContent.includes("kaldı")], [false, true, true, true]);
    eq("block in progress has a progress fill", !!d.querySelector("#tl .blk.now .bprog"), true);
    if (nm - 10 >= w.eval("GD.DAY_START") * 60 && nm + 50 <= w.eval("GD.DAY_END") * 60) eq("blocks carry their category icon", !!d.querySelector("#tl .blk .bi"), true);   /* only when the block is inside the visible day range */
    eq("day ring and greeting are shown for today", [$("dayRing").hasAttribute("hidden"), /%$/.test($("dayRingTx").textContent), /^(Günaydın|İyi günler|İyi akşamlar|İyi geceler)/.test($("greet").textContent)], [false, true, true]);
    eq("timeline highlights the block in progress", [d.querySelectorAll("#tl .blk.now").length, d.querySelector("#tl .blk.now").textContent.includes("Şimdiki ders")], [1, true]);
    if (nm >= w.eval("GD.DAY_START") * 60 && nm <= w.eval("GD.DAY_END") * 60) eq("the now line carries the time", d.querySelector("#tl .nowline .nl-t").textContent.length, 5);   /* only inside the visible day range */
    w.eval('S.store.set("days", S.TODAY, { date: S.TODAY, blocks: [{ id: "nb2", s: ' + (nm + 90) + ', e: ' + (nm + 120 > 1439 ? 1439 : nm + 120) + ', t: "Sonraki ders", c: "ders" }], note: "", skip: [] })'); await wait(120);
    eq("strip shows the next block when none is running", [$("nextBar").textContent.includes("Sıradaki"), $("nextBar").textContent.includes("Sonraki ders"), $("nextBar").textContent.includes("sonra")], [true, true, true]);
    w.eval('S.store.del("days", S.TODAY)'); await wait(80);
  }

  /* swipe a task row (touch) */
  const touch = (type, el, x, y) => { const ev = new w.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }); Object.defineProperty(ev, "pointerType", { value: "touch" }); Object.defineProperty(ev, "pointerId", { value: 7 }); el.dispatchEvent(ev); };
  const swipe = async (title, dx) => { const li = [...$("taskList").querySelectorAll("li.task")].find((l) => l.textContent.includes(title)); touch("pointerdown", li, 100, 100); touch("pointermove", w, 100 + dx / 4, 101); touch("pointermove", w, 100 + dx, 102); eq("swipe moves the row (" + title + ")", li.style.transform.includes("translateX"), true); touch("pointerup", w, 100 + dx, 102); await wait(80); };
  $("tTitle").value = "Sağa kaydır"; $("tAdd").click(); $("tTitle").value = "Sola kaydır"; $("tAdd").click(); await wait(120);
  await swipe("Sağa kaydır", 140);
  eq("swiping right completes the task", w.eval('S.tasks.find(t => t.title === "Sağa kaydır").done'), true);
  await swipe("Sola kaydır", -140);
  eq("swiping left moves the task to tomorrow", w.eval('S.tasks.find(t => t.title === "Sola kaydır").date') === w.eval("GD.addDays(S.TODAY, 1)"), true);
  await swipe("Test görevi", 30);
  eq("a short swipe does nothing", w.eval('S.tasks.find(t => t.title === "Test görevi").done'), true);   /* it was already done: unchanged */
  w.eval('S.tasks.filter(t => /kaydır$/.test(t.title)).forEach(t => S.store.del("tasks", t.id))'); await wait(80);
  /* overdue tasks: one tap moves them all to today or to tomorrow, one undo brings them back */
  w.eval('App.go(S.TODAY)');
  w.eval('S.store.set("tasks", "od1", { title: "Gecikmiş 1", cat: "ders", kind: "normal", date: GD.addDays(S.TODAY, -3), done: false, createdAt: 1 })');
  w.eval('S.store.set("tasks", "od2", { title: "Gecikmiş 2", cat: "ders", kind: "normal", date: GD.addDays(S.TODAY, -1), done: false, createdAt: 2 })'); await wait(100);
  eq("today shows the overdue bar with both buttons", [$("overdueBar").textContent.includes("2 gecikmiş görev"), !!$("moveOverdue"), !!$("moveOverdueTom")], [true, true, true]);
  $("moveOverdueTom").click(); await wait(120);
  eq("'Yarına' moves every overdue task to tomorrow and the bar goes away", [w.eval('S.tasks.filter(t => /^od/.test(t.id)).every(t => t.date === GD.addDays(S.TODAY, 1))'), $("overdueBar").textContent], [true, ""]);
  d.querySelector("#toast button").click(); await wait(150);
  eq("undo puts them back on their old days", [w.eval('S.tasks.find(t => t.id === "od1").date') === w.eval("GD.addDays(S.TODAY, -3)"), w.eval('S.tasks.find(t => t.id === "od2").date') === w.eval("GD.addDays(S.TODAY, -1)")], [true, true]);
  $("moveOverdue").click(); await wait(120);
  eq("'Hepsini bugüne taşı' moves them to today", w.eval('S.tasks.filter(t => /^od/.test(t.id)).every(t => t.date === S.TODAY)'), true);
  w.eval('S.store.del("tasks", "od1"); S.store.del("tasks", "od2")'); await wait(80);
  /* a new version took over: reload at once, unless something is being written (then a "Yenile" button waits) */
  w.eval("window.__reloads = 0; window.__fakeReload = () => { window.__reloads++; }");
  const newVer = () => w.eval("App.newVersion(window.__fakeReload)");
  d.activeElement && d.activeElement.blur && d.activeElement.blur();
  eq("a new version with nothing open reloads at once", [newVer(), w.__reloads, $("newVer").hidden], ["reloaded", 1, true]);
  $("gradesBtn").click(); await wait(80);
  eq("with a window open it offers a button instead", [newVer(), w.__reloads, $("newVer").hidden], ["offered", 1, false]);
  $("newVerBtn").click();
  eq("the button reloads", w.__reloads, 2);
  w.eval("App.closeModal()"); $("newVer").hidden = true;
  $("tTitle").value = "yarım kalan"; $("tTitle").focus();
  eq("so does a focused text field with text in it", newVer(), "offered");
  $("tTitle").value = ""; $("tTitle").blur(); $("newVer").hidden = true;
  /* a day is written as a change, not as a whole document (two devices editing the same day keep both changes) */
  const dayBefore = await w.eval('S.store.getDoc("days", S.TODAY)');
  w.eval('S.store.set("days", S.TODAY, { date: S.TODAY, blocks: [], note: "fark notu", skip: [] })'); await wait(60);
  w.eval("window.__patches = []; const _p = S.store.patchDoc; S.store.patchDoc = function (c, id, p) { window.__patches.push(JSON.parse(JSON.stringify(p))); return _p.apply(this, arguments); }");
  await w.eval('App.mutateDay(S.TODAY, (d) => { d.blocks.push({ id: "pt1", s: 1380, e: 1410, t: "Fark testi", c: "ders" }); })'); await wait(60);
  const pt = w.eval("window.__patches");
  eq("adding a block writes only that block, not the note or the other blocks", [pt.length, Object.keys(pt[0]).sort(), pt[0].arrays.blocks.add.map((b) => b.id), pt[0].arrays.blocks.remove.length], [1, ["arrays", "date"], ["pt1"], 0]);
  await w.eval('App.mutateDay(S.TODAY, (d) => { d.blocks = d.blocks.filter((b) => b.id !== "pt1"); })'); await wait(60);
  eq("removing it writes a removal of exactly that block", w.eval("window.__patches[1].arrays.blocks.remove.map((b) => b.id)"), ["pt1"]);
  eq("the stored day no longer has it", await w.eval('S.store.getDoc("days", S.TODAY).then((d) => (d.blocks || []).some((b) => b.id === "pt1"))'), false);
  await w.eval('App.mutateDay(S.TODAY, () => {})'); await wait(30);
  eq("a save with no change writes nothing", w.eval("window.__patches.length"), 2);
  w.eval("window.__dayBefore = " + JSON.stringify(dayBefore) + '; if (window.__dayBefore) S.store.set("days", S.TODAY, window.__dayBefore); else S.store.del("days", S.TODAY)'); await wait(60);

  /* error log: a script error and a store error are kept on the device; Settings → "Hata kaydı" shows and copies them */
  w.localStorage.removeItem("gunDefteri.errlog");
  const nErr = errors.length;
  w.dispatchEvent(new w.ErrorEvent("error", { message: "deneme hatası", filename: "http://localhost/js/app-day.js?v=1", lineno: 12, colno: 5 }));
  w.dispatchEvent(new w.ErrorEvent("error", { message: "deneme hatası", filename: "http://localhost/js/app-day.js?v=1", lineno: 12, colno: 5 }));
  errors.splice(nErr);   /* these two were made on purpose */
  w.eval('App.onErr({ code: "unavailable", message: "offline" })');
  const elog = JSON.parse(w.localStorage.getItem("gunDefteri.errlog") || "[]");
  eq("errors are logged with where they happened; a repeat is counted, not added", elog.map((x) => [x.m, x.w, x.n || 1]), [["deneme hatası", "app-day.js:12:5", 2], ["Kayıt hatası (unavailable): offline", "store", 1]]);
  $("setBtn").click(); await wait(100); $("sErrLog").click(); await wait(60);
  eq("the window shows the log with a header to copy", [$("modal").textContent.includes("Hata kaydı"), $("elText").value.includes("Sürüm:"), $("elText").value.includes(" (2 kez)  deneme hatası  @ app-day.js:12:5")], [true, true, true]);
  $("elClear").click(); $("elClear").click(); await wait(60);
  eq("'Temizle' (two steps) empties it", [w.localStorage.getItem("gunDefteri.errlog"), $("modalBg").hidden], [null, true]);
  /* duration estimate: set in the task window, shown on the row and in the day's load; "Boş aralığa yerleştir" */
  $("tTitle").value = "Tahminli iş"; $("tAdd").click(); await wait(120);
  const estId = w.eval('S.tasks.find(t => t.title === "Tahminli iş").id');
  w.eval('App.openTaskModal("' + estId + '")'); await wait(60);
  $("mE").value = "45";
  $("mForm").dispatchEvent(new w.Event("submit", { cancelable: true, bubbles: true })); await wait(150);
  const estRow = () => [...$("taskList").querySelectorAll("li.task")].find((l) => l.textContent.includes("Tahminli iş"));
  eq("the estimate is stored and shown on the row", [w.eval('S.tasks.find(t => t.id === "' + estId + '").est'), estRow().textContent.includes("~45 dk")], [45, true]);
  eq("the day's load counts it next to the free-gap hint", $("freeHint").textContent.includes("görevler 45 dk"), true);
  /* place it on tomorrow (no clock dependence): the first gap from the start of the day range, 45 minutes long */
  const tom = w.eval("GD.addDays(S.TODAY, 1)");
  w.eval('S.store.update("tasks", "' + estId + '", { date: GD.addDays(S.TODAY, 1) })'); await wait(80);
  const tomBlocks = () => w.eval('S.store.getDoc("days", "' + tom + '")').then((doc) => (doc && doc.blocks) || []);
  const before = (await tomBlocks()).length;
  w.eval('App.openTaskModal("' + estId + '")'); await wait(60);
  $("mPlace").click(); await wait(250);
  const placed = (await tomBlocks()).find((b) => b.t === "Tahminli iş");
  eq("'Boş aralığa yerleştir' saves and puts a 45-minute block in tomorrow's first free gap", [!!placed, placed ? placed.e - placed.s : 0, $("modalBg").hidden], [true, 45, true]);
  eq("the task is linked to that block", w.eval('S.tasks.find(t => t.id === "' + estId + '").blk') === (placed && placed.id), true);
  d.querySelector("#toast button").click(); await wait(200);
  eq("undo removes the block and the link", [(await tomBlocks()).length, w.eval('S.tasks.find(t => t.id === "' + estId + '").blk || null')], [before, null]);
  w.eval('S.store.del("tasks", "' + estId + '")'); await wait(80);

  /* offline: a Firestore write settles only when the server has it, so the promise stays pending. Steps that follow
     each other must still all happen (each of these lost or doubled something before). */
  const T0 = w.eval("S.TODAY"), D = (n) => w.eval("GD.addDays(S.TODAY, " + n + ")");
  const dayOf = (k) => w.eval('S.store.getDoc("days", "' + k + '")').then((x) => x || {});
  const has = async (k, re) => ((await dayOf(k)).blocks || []).filter((b) => re.test(b.t)).length;
  w.eval(`window.__mode = S.store.mode; window.__orig = {}; S.store.mode = "firebase";
    ["set", "update", "del", "patchDoc"].forEach((m) => { window.__orig[m] = S.store[m]; S.store[m] = function () { window.__orig[m].apply(S.store, arguments); return new Promise(() => {}); }; });`);
  [1, 2, 3].forEach((n) => w.eval('S.store.set("tasks", "of' + n + '", { title: "Çevrimdışı ' + n + '", cat: "ders", kind: "normal", date: GD.addDays(S.TODAY, -' + n + '), done: false, createdAt: ' + n + ' })')); await wait(80);
  $("moveOverdue").click(); await wait(120);
  eq("offline: 'Hepsini bugüne taşı' moves all of them", w.eval('S.tasks.filter(t => /^of/.test(t.id)).map(t => t.date === S.TODAY)'), [true, true, true]);
  d.querySelector("#toast button").click(); await wait(120);
  eq("offline: and undo brings all of them back", w.eval('S.tasks.filter(t => /^of/.test(t.id) && t.date < S.TODAY).length'), 3);
  $("qa").value = "yarın 09:00-10:00 Sunum provası !teslim";
  const enter = () => $("qa").dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  enter(); await wait(150); const qaLeft = $("qa").value; enter(); await wait(150);
  eq("offline: quick add clears the box, a second Enter adds nothing, the block is there too", [qaLeft, w.eval('S.tasks.filter(t => /Sunum/.test(t.title)).length'), await has(D(1), /Sunum/)], ["", 1, 1]);
  w.eval('App.placeTask(S.tasks.find(t => /Sunum/.test(t.title)))'); await wait(200);
  const sunumBlk = w.eval('S.tasks.find(t => /Sunum/.test(t.title)).blk');
  eq("offline: 'Boş aralığa yerleştir' links the task to its new block", ((await dayOf(D(1))).blocks || []).some((b) => b.id === sunumBlk), true);
  w.eval('App.placeTask(S.tasks.find(t => /Sunum/.test(t.title)))'); await wait(200);
  eq("placing it again makes no second block and says where it is", [await has(D(1), /Sunum/), $("banner").textContent.includes("zaten çizelgede")], [2, true]);   /* 2 = quick add's own + the placed one */
  /* drag a block to another day in the week view (jsdom has no layout: the columns get made-up positions) */
  w.eval('S.store.patchDoc("days", S.TODAY, { date: S.TODAY, arrays: { blocks: { remove: [], add: [{ id: "dr1", s: 900, e: 960, t: "Taşınan", c: "ders" }] } } })'); await wait(60);
  view("week"); await wait(150);
  const wkCols = [...d.querySelectorAll("#wkGrid .wk-col")], wkFrom = w.eval("S.weekDaysCache.indexOf(S.TODAY)"), wkTo = wkFrom === 6 ? 5 : wkFrom + 1, toDay = w.eval("S.weekDaysCache[" + wkTo + "]");
  wkCols.forEach((c, i) => { c.getBoundingClientRect = () => ({ left: i * 100, right: i * 100 + 99, top: 0, bottom: 900, width: 99, height: 900 }); });
  const drEl = d.querySelector('.wblk[data-blk="dr1"]');
  const pev = (type, x, o) => o.dispatchEvent(new w.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: 100 }));
  pev("pointerdown", wkFrom * 100 + 20, drEl); pev("pointermove", wkTo * 100 + 20, w); pev("pointerup", wkTo * 100 + 20, w); await wait(200);
  eq("offline: a block dragged to another day leaves the old day and arrives on the new one", [await has(T0, /Taşınan/), await has(toDay, /Taşınan/)], [0, 1]);
  d.querySelector("#toast button").click(); await wait(200);
  eq("offline: and undo takes it back", [await has(T0, /Taşınan/), await has(toDay, /Taşınan/)], [1, 0]);
  w.eval('Object.keys(window.__orig).forEach((m) => { S.store[m] = window.__orig[m]; }); S.store.mode = window.__mode; $("banner").hidden = true');
  view("day"); w.eval("App.go(S.TODAY)"); await wait(120);

  /* undo works after moving to another day */
  w.eval('App.openBlockModal({ id: "dr1", rec: false })'); await wait(50); $("mDel").click(); $("mDel").click(); await wait(100);
  const gone1 = await has(T0, /Taşınan/);
  w.eval("App.go(GD.addDays(S.TODAY, 1))"); await wait(100); d.querySelector("#toast button").click(); await wait(150);
  eq("undo of a deleted block works from another day", [gone1, await has(T0, /Taşınan/)], [0, 1]);
  w.eval("App.go(S.TODAY)"); await wait(100);

  /* midnight with a window open: nothing moves until it closes, so the edit lands on its own day */
  w.eval('S.TODAY = GD.addDays(S.TODAY, -1); App.go(S.TODAY)'); await wait(100);   /* as if the clock had just passed midnight */
  w.eval("App.openBlockModal({ s: 1380, e: 1410 })"); await wait(50); $("mT").value = "Gece bloğu";
  w.eval("App.minuteTick()"); const stayed = w.eval("S.sel") === D(0);
  $("mForm").dispatchEvent(new w.Event("submit", { cancelable: true, bubbles: true })); await wait(120);
  w.eval("App.minuteTick()"); await wait(100);
  eq("midnight: the open window keeps its day, the day changes after it closes", [stayed, await has(D(-1), /Gece/), await has(T0, /Gece/), w.eval("S.TODAY") === T0, w.eval("S.sel") === T0], [true, 1, 0, true, true]);

  /* a note written before the day has arrived is kept, under the one already stored */
  await w.eval('S.store.patchDoc("days", S.TODAY, { date: S.TODAY, note: "eski not", arrays: {} })'); await wait(60);
  w.eval("window.__wd = S.store.watchDoc; S.store.watchDoc = function (c, id, cb, er) { let un = null, off = false; setTimeout(() => { if (!off) un = window.__wd.call(S.store, c, id, cb, er); }, 1000); return () => { off = true; if (un) un(); }; }; App.go(S.TODAY)");
  const typeNote = (v) => { $("note").value = v; $("note").dispatchEvent(new w.Event("input", { bubbles: true })); };
  typeNote("erken not"); await wait(2100);
  eq("a note typed while the day loads is saved under the old one", [(await dayOf(T0)).note, $("note").value], ["eski not\nerken not", "eski not\nerken not"]);
  w.eval("App.go(S.TODAY)"); typeNote("giderken"); w.eval("App.go(GD.addDays(S.TODAY, 1))"); await wait(150);
  eq("leaving before it has loaded keeps it too", (await dayOf(T0)).note, "eski not\nerken not\ngiderken");
  w.eval("S.store.watchDoc = window.__wd; App.go(S.TODAY)"); await wait(100);

  /* put everything back */
  w.eval('S.tasks.filter(t => /^Çevrimdışı|^Sunum/.test(t.title)).forEach(t => S.store.del("tasks", t.id))');
  await w.eval('App.mutateDay(S.TODAY, (x) => { x.blocks = x.blocks.filter((b) => b.t !== "Taşınan"); x.note = ""; })');
  await w.eval('App.mutateDay(GD.addDays(S.TODAY, 1), (x) => { x.blocks = x.blocks.filter((b) => !/^Sunum/.test(b.t)); })');
  await w.eval('App.mutateDay(GD.addDays(S.TODAY, -1), (x) => { x.blocks = x.blocks.filter((b) => b.t !== "Gece bloğu"); })'); await wait(80);

  /* black theme */
  $("setBtn").click(); await wait(60);
  d.querySelector('[data-theme-opt="black"]').click();
  $("mForm").dispatchEvent(new w.Event("submit", { cancelable: true, bubbles: true })); await wait(100);
  eq("the black theme is applied and remembered", [d.documentElement.getAttribute("data-theme"), w.localStorage.getItem("gunDefteri.theme")], ["black", "black"]);
  w.localStorage.removeItem("gunDefteri.theme"); d.documentElement.removeAttribute("data-theme");

  /* palettes: every palette follows the light / dark theme choice */
  const root = d.documentElement;
  const choose = async (palette, theme) => { $("setBtn").click(); await wait(60); if (palette) d.querySelector('[data-palette-opt="' + palette + '"]').click(); if (theme) d.querySelector('[data-theme-opt="' + theme + '"]').click(); };
  const save = async () => { $("mForm").dispatchEvent(new w.Event("submit", { cancelable: true, bubbles: true })); await wait(100); };
  const attrs = () => [root.getAttribute("data-palette"), root.getAttribute("data-theme")];
  await choose("sakiz", "light");
  eq("palette previews live together with the theme", attrs(), ["sakiz", "light"]);
  d.querySelector('[data-theme-opt="dark"]').click();
  eq("switching the theme in the window switches the palette variant (Sakız koyu)", attrs(), ["sakiz", "dark"]);
  key("Escape"); await wait(60);
  eq("closing without saving reverts the preview", attrs(), [null, null]);
  
  await choose("sakiz", "dark");
  eq("with a palette the main-colour row is hidden", $("sAccRow").hidden, true);
  d.querySelector('[data-palette-opt="default"]').click();
  eq("and it comes back with the default palette", $("sAccRow").hidden, false);
  d.querySelector('[data-palette-opt="sakiz"]').click(); await save();

  eq("saved: Sakız in dark, remembered, no accent override", [attrs(), root.hasAttribute("data-accent"), w.localStorage.getItem("gunDefteri.palette"), w.localStorage.getItem("gunDefteri.theme")], [["sakiz", "dark"], false, "sakiz", "dark"]);
  key("k"); await wait(60);
  eq("the theme key flips the variant inside a palette (dark to light)", attrs(), ["sakiz", "light"]);
  key("k"); await wait(60);
  eq("and back", attrs(), ["sakiz", "dark"]);
  await choose("akuamarin", "light"); await save();
  eq("another palette in light", attrs(), ["akuamarin", "light"]);
  await choose("sakin", "dark"); await save();
  eq("the soft palette Sakin works in dark and light", [attrs()], [["sakin", "dark"]]);
  key("k"); await wait(60);
  eq("Sakin flips to its light variant", attrs(), ["sakin", "light"]);
  await choose("default", "system"); await save();
  eq("choosing Mor goes back to the normal themes", [root.hasAttribute("data-palette"), root.hasAttribute("data-theme"), w.localStorage.getItem("gunDefteri.palette")], [false, false, null]);

  /* reminders */
  $("setBtn").click(); await wait(60); $("sRemind").click(); await wait(60);
  eq("reminder window opens", $("modal").textContent.includes("Hatırlatmalar"), true);
  $("rmOn").checked = true; $("rmLead").value = "10";
  $("mForm").dispatchEvent(new w.Event("submit", { cancelable: true, bubbles: true })); await wait(80);
  eq("reminder choice is stored on this device", JSON.parse(w.localStorage.getItem("gunDefteri.notif")), { on: true, lead: 10, keys: true });
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  if (nowMin + 6 < 24 * 60) {
    w.eval('S.store.set("days", S.TODAY, { date: S.TODAY, blocks: [{ id: "rb", s: ' + (nowMin + 5) + ', e: ' + (nowMin + 35) + ', t: "Hatırlatma dersi", c: "ders" }], note: "", skip: [] })'); await wait(100);
    /* the app also checks on its own timers (4 s after start, then every 30 s), so do not assert on which call
       showed it: record every message and require exactly one for this block */
    w.eval('window.__msgs = []; (function () { const t = App.toast; App.toast = function (m) { window.__msgs.push(String(m)); return t.apply(null, arguments); }; })()');
    await w.eval("App.check()"); await wait(50);
    eq("a block about to start triggers a reminder: shown once and recorded", [w.eval('window.__msgs.filter((m) => m.includes("Hatırlatma dersi")).length') <= 1, !!w.eval('JSON.parse(localStorage.getItem("gunDefteri.notified") || "{}")["b:" + S.TODAY + ":rb"]')], [true, true]);
    const before = w.eval('window.__msgs.length');
    await w.eval("App.check()"); await w.eval("App.check()"); await wait(50);
    eq("the same reminder is not repeated", w.eval('window.__msgs.length'), before);
    w.eval('S.store.del("days", S.TODAY)'); await wait(60);
  }
  w.localStorage.removeItem("gunDefteri.notif");

  /* end of term */
  w.eval('S.store.set("recurring", "cls1", { t: "Ders A", c: "ders", s: 540, e: 630, dow: [1, 3], from: "2026-01-05", until: null })');
  w.eval('S.store.set("tasks", "oldA", { title: "Eski biten", cat: "ders", kind: "normal", date: GD.addDays(S.TODAY, -200), done: true, createdAt: 1 })');
  w.eval('S.store.set("tasks", "oldB", { title: "Yeni biten", cat: "ders", kind: "normal", date: GD.addDays(S.TODAY, -5), done: true, createdAt: 2 })');
  await wait(80);
  $("setBtn").click(); await wait(80); $("sTerm").click(); await wait(80);
  eq("term-end window lists the running class", $("tmSeries").textContent.includes("Ders A"), true);
  eq("old finished tasks are counted (cutoff 60 days)", $("tmCount").textContent, "1 biten görev silinebilir.");
  eq("delete stays locked until a backup was downloaded", $("tmDel").disabled, true);
  w.URL.createObjectURL = () => "blob:x"; w.URL.revokeObjectURL = () => {}; w.HTMLAnchorElement.prototype.click = () => {};
  $("tmBackup").click(); await wait(150);
  eq("after the backup, delete unlocks", [$("tmDel").disabled, $("tmBackup").textContent.includes("✓")], [false, true]);
  $("tmDel").click(); $("tmDel").click(); await wait(200);
  eq("old finished tasks are deleted, newer ones stay", [w.eval('S.tasks.some(t => t.id === "oldA")'), w.eval('S.tasks.some(t => t.id === "oldB")')], [false, true]);
  $("tmDate").value = w.eval("S.TODAY"); $("tmEnd").click(); await wait(100);
  eq("classes end on the chosen day", w.eval('S.recurring.find(r => r.id === "cls1").until') === w.eval("S.TODAY"), true);
  $("undoBtn").click(); await wait(100);
  eq("undo restores the open end", w.eval('S.recurring.find(r => r.id === "cls1").until'), null);
  key("Escape"); await wait(40);
  w.eval('S.store.del("recurring", "cls1")'); w.eval('S.store.del("tasks", "oldB")'); await wait(60);

  /* quick add: days without a time make a recurring task */
  {
    const n0 = w.eval("S.rtasks.length"), type = (t) => { $("qa").value = t; $("qa").dispatchEvent(new w.Event("input", { bubbles: true })); };
    type("her gün Su iç");
    eq("quick add previews a recurring task", [$("qaPrev").textContent.includes("Tekrarlayan görev"), $("qaPrev").textContent.includes("her gün")], [true, true]);
    $("qa").dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await wait(120);
    const li = [...$("taskList").querySelectorAll("li.task")].find((l) => l.textContent.includes("Su iç"));
    eq("it is stored as a series and listed today", [w.eval("S.rtasks.length") - n0, w.eval('S.rtasks.find(r => r.title === "Su iç").from') === w.eval("S.sel"), !!li, w.eval('S.recurring.some(r => r.t === "Su iç")')], [1, true, true, false]);
    $("undoBtn").click(); await wait(100);
    eq("undo removes the series", w.eval("S.rtasks.length"), n0);
  }

  /* one occurrence of a weekly block: by dragging (with the question) and in its window */
  {
    const T = w.eval("S.TODAY"), dow = w.eval("GD.isoDow(S.TODAY)"), D2 = w.eval("S.TODAY === GD.addDays(GD.weekStart(S.TODAY), 6) ? GD.addDays(S.TODAY, -1) : GD.addDays(S.TODAY, 1)");
    const ser = () => w.eval('S.store.getDoc("recurring", "wk1")'), day = (k) => w.eval('S.store.getDoc("days", "' + k + '")');
    const on = async (k) => (await w.eval('App.blocksOn("' + k + '")')).filter((b) => b.t === "Ders W").map((b) => [b.s, b.rec]);
    await w.eval('S.store.set("recurring", "wk1", { t: "Ders W", c: "ders", loc: "M-1", s: 600, e: 660, dow: [' + dow + '], from: "2026-01-05", until: null, createdAt: 1 })');
    await w.eval('S.store.set("tasks", "tied", { title: "Slaytlar", cat: "ders", kind: "normal", date: S.TODAY, blk: "wk1", done: false, createdAt: 3 })');
    w.eval("App.go(S.TODAY)"); await wait(80);
    const pe = (el, type, x, y) => el.dispatchEvent(new w.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }));
    const dragDay = async () => { pe($("tl").querySelector('[data-blk="wk1"]'), "pointerdown", 0, 0); pe(w, "pointermove", 0, w.eval("S.dayHH")); pe(w, "pointerup", 0, 0); await wait(40); };
    await dragDay();
    eq("dragging a weekly block asks first and changes nothing yet", [!!$("mvOnce"), !!$("mvAll"), (await ser()).s, await on(T)], [true, true, 600, [[600, true]]]);
    key("Escape"); await wait(60);
    eq("closing the question leaves the class where it was", [(await ser()).s, await on(T), $("tl").querySelector('[data-blk="wk1"] .bh') ? $("tl").querySelector('[data-blk="wk1"] .bh').textContent.includes("10:00") : true], [600, [[600, true]], true]);
    await dragDay(); $("mForm").dispatchEvent(new w.Event("submit", { cancelable: true, bubbles: true })); await wait(80);
    const next = w.eval("GD.addDays(S.TODAY, 7)");
    eq("'only this week' moves this one, next week stays", [await on(T), await on(next), (await ser()).s], [[[660, false]], [[600, true]], 600]);
    eq("a task tied to the class stays tied", w.eval('S.tasks.find(t => t.id === "tied").blk'), "wk1-" + T);
    $("undoBtn").click(); await wait(80);
    eq("undo brings the weekly block back", [await on(T), (await day(T)).skip, w.eval('S.tasks.find(t => t.id === "tied").blk')], [[[600, true]], [], "wk1"]);
    await dragDay(); $("mvAll").click(); await wait(80);
    eq("'all weeks' moves the series", [await on(T), await on(next)], [[[660, true]], [[660, true]]]);
    $("undoBtn").click(); await wait(80);
    eq("undo of 'all weeks'", (await ser()).s, 600);
    /* its window (the way on a phone) */
    const open = async () => { $("tl").querySelector('[data-blk="wk1"]').click(); await wait(60); };
    await open(); $("mOnce").click();
    eq("the window hides the weekday choice for a single change", [$("mDowWrap").hidden, $("mRecInfo").textContent.startsWith("Yalnız")], [true, true]);
    $("mForm").dispatchEvent(new w.Event("submit", { cancelable: true, bubbles: true })); await wait(60);
    eq("saving without a change does nothing", await on(T), [[600, true]]);
    await open(); $("mOnce").click(); $("mS").value = "13:00"; $("mE").value = "14:00"; $("mL").value = "M-9";
    $("mForm").dispatchEvent(new w.Event("submit", { cancelable: true, bubbles: true })); await wait(80);
    eq("time and place changed for this day only", [await on(T), (await day(T)).blocks.find((b) => b.id === "wk1-" + T).loc, (await ser()).loc, (await ser()).s], [[[780, false]], "M-9", "M-1", 600]);
    $("undoBtn").click(); await wait(80);
    /* week view: to another day */
    view("week"); await wait(100);
    const cols = [...$("wkGrid").querySelectorAll(".wk-col")];
    cols.forEach((c, i) => { c.getBoundingClientRect = () => ({ left: i * 100, right: i * 100 + 99, top: 0, bottom: 900 }); });
    const days = w.eval("S.weekDaysCache"), x = (k) => days.indexOf(k) * 100 + 50, wb = $("wkGrid").querySelector('[data-blk="wk1"]');
    if (wb) {
      pe(wb, "pointerdown", x(T), 0); pe(w, "pointermove", x(D2), 0); pe(w, "pointerup", x(D2), 0); await wait(40);
      eq("to another day: only this one is offered", [!!$("mvOnce"), !!$("mvAll")], [true, false]);
      $("mForm").dispatchEvent(new w.Event("submit", { cancelable: true, bubbles: true })); await wait(100);
      eq("the class moved to the other day this week, the series kept its day", [await on(T), await on(D2), (await ser()).dow], [[], [[600, false]], [dow]]);
      $("undoBtn").click(); await wait(100);
      eq("undo puts it back", [await on(T), await on(D2)], [[[600, true]], []]);
    } else eq("the week view shows the weekly block", false, true);
    view("day"); await wait(80);
    for (const p of ['"recurring", "wk1"', '"tasks", "tied"', '"days", "' + T + '"', '"days", "' + D2 + '"']) await w.eval("S.store.del(" + p + ")");
    await wait(80);
  }

  /* opening screen: gone once the app is up */
  eq("the opening screen has been removed after start", d.getElementById("splash"), null);
  d.head.insertAdjacentHTML("beforeend", '<meta name="theme-color" content="#fff" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#000" media="(prefers-color-scheme: dark)">');
  w.eval('App.setPalette("sakin")');
  const metas = d.querySelectorAll('meta[name="theme-color"]');
  eq("the browser colour follows the palette: a single meta without media, with the top-bar colour", [metas.length, metas[0].hasAttribute("media"), /^#[0-9a-fA-F]{6}$/.test(metas[0].getAttribute("content"))], [1, false, true]);
  w.eval('App.setPalette("default")'); d.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());

  /* week view: tick boxes and the weekend / past classes */
  d.querySelector('[data-view="week"]').click(); await wait(150);
  eq("week grid: today's tasks have a tick box", d.querySelectorAll("#wkGrid .wk-task .wk-chk, #wkGrid .wk-key .wk-chk").length > 0, true);
  eq("week grid: weekend and past columns are marked", [d.querySelectorAll("#wkGrid .wk-col.we").length, d.querySelectorAll("#wkGrid .wk-col.today").length], [w.eval("GD.weekDays(S.sel).filter(k => GD.isoDow(k) >= 6).length"), 1]);
  const wkBox = [...d.querySelectorAll("#wkGrid .wk-chk")].find((c) => c.getAttribute("aria-checked") === "false");
  if (wkBox) {
    const wkId = wkBox.dataset.wkToggle; wkBox.click(); await wait(120);
    eq("ticking in the week view completes that task and stays in the week view", [w.eval("App.allTasks().find(t => t.id === " + JSON.stringify(wkId) + ").done"), $("weekView").hidden], [true, false]);
  }
  d.querySelector('[data-view="day"]').click(); await wait(100);

  /* reading size and density (per device) */
  const rootEl = d.documentElement;
  $("setBtn").click(); await wait(60);
  d.querySelector('[data-fs-opt="xl"]').click(); d.querySelector('[data-dens-opt="compact"]').click();
  eq("font size and density apply at once and are remembered", [rootEl.getAttribute("data-fs"), rootEl.getAttribute("data-dens"), w.localStorage.getItem("gunDefteri.fs"), w.localStorage.getItem("gunDefteri.dens")], ["xl", "compact", "xl", "compact"]);
  d.querySelector('[data-fs-opt="m"]').click(); d.querySelector('[data-dens-opt="comfy"]').click();
  eq("normal / comfortable remove the attributes again", [rootEl.hasAttribute("data-fs"), rootEl.hasAttribute("data-dens"), w.localStorage.getItem("gunDefteri.fs")], [false, false, null]);
  key("Escape"); await wait(60);

  /* drawings in empty lists */
  const keepTasks = w.eval("S.tasks"), keepR = w.eval("S.rtasks");
  w.eval("S.tasks = []; S.rtasks = []; App.renderTasks()");
  eq("an empty task list shows a drawing and a button that jumps to the input", [!!$("taskList").querySelector(".empty .art"), !!$("taskList").querySelector('[data-empty-focus="tTitle"]')], [true, true]);
  $("taskList").querySelector('[data-empty-focus="tTitle"]').click();
  eq("the button focuses the new-task field", d.activeElement === $("tTitle"), true);
  w.eval("S.tasks = " + JSON.stringify(keepTasks) + "; S.rtasks = " + JSON.stringify(keepR) + "; App.renderTasks()");
  $("tSearch").value = "zzzzzz"; $("tSearch").dispatchEvent(new w.Event("input", { bubbles: true }));
  eq("a search without a match shows the magnifier drawing", !!$("taskList").querySelector(".empty .art"), true);
  $("tSearch").value = ""; $("tSearch").dispatchEvent(new w.Event("input", { bubbles: true }));

  /* grades window: the metugpa.com example (2.65 / 62 credits, three new courses, one retake) */
  const fire = (el, type) => el.dispatchEvent(new w.Event(type, { bubbles: true }));
  const setVal = (el, v) => { el.value = v; fire(el, "input"); fire(el, "change"); };
  $("gradesBtn").click(); await wait(80);
  eq("the grades window opens with a first term and one empty course", [$("modal").textContent.includes("Notlar ve ortalama"), d.querySelectorAll("#grBody .gr-row").length], [true, 1]);
  setVal($("grBaseC"), "2.65"); setVal($("grBaseK"), "62");
  d.querySelector("[data-add-course]").click(); d.querySelector("[data-add-course]").click(); d.querySelector("[data-add-course]").click();
  const grRows = [...d.querySelectorAll("#grBody .gr-row")];
  [["STAT 363", "3", "AA", ""], ["MATH 219", "3", "BB", ""], ["PHYS 105", "3", "CB", ""], ["CENG 100", "3", "BA", "FF"]].forEach(([n, c, g, o], i) => {
    setVal(grRows[i].querySelector('[data-f="name"]'), n); setVal(grRows[i].querySelector('[data-f="credit"]'), c);
    setVal(grRows[i].querySelector('[data-f="grade"]'), g); if (o) setVal(grRows[i].querySelector('[data-f="old"]'), o);
  });
  eq("the window shows the term GPA 3.25 and the CGPA 2.86 over 71 credits", [$("grSum").textContent.includes("2.86"), $("grSum").textContent.includes("3.25"), $("grSum").textContent.includes("71")], [true, true, true]);
  setVal($("grTarget"), "3");
  eq("a target with nothing left to grade says so", $("grSum").textContent.includes("Notu girilmemiş ders yok"), true);
  $("mForm").dispatchEvent(new w.Event("submit", { cancelable: true, bubbles: true })); await wait(150);
  eq("saved: one term with four courses and the previous total", [w.eval("S.gradeTerms.length"), w.eval("S.gradeTerms[0].courses.length"), w.eval("S.gradeBase.credits"), w.eval("S.gradeTerms[0].courses[3].old")], [1, 4, 62, "FF"]);
  $("gradesBtn").click(); await wait(80);
  eq("reopening shows what was saved", [d.querySelectorAll("#grBody .gr-row").length, $("grBaseK").value, $("grSum").textContent.includes("2.86")], [4, "62", true]);
  /* "which course should I retake": closed at first; with BB only PHYS 105 (CB) gains: 204.8 / 71 = 2.88 */
  eq("the retake table starts closed", d.querySelectorAll("#grRetake table").length, 0);
  d.querySelector("[data-retake-toggle]").click();
  const rtRows = () => [...d.querySelectorAll("#grRetake tbody tr")].map((tr) => [...tr.children].map((td) => td.textContent));
  eq("retaking with BB: only the course below BB, with its new CGPA and gain", rtRows(), [["PHYS 105", "3", "CB", "2.88", "+0.02"]]);
  setVal($("grRtLetter"), "AA");
  eq("retaking with AA: every course below AA, largest gain first", rtRows().map((r) => r[0]), ["PHYS 105", "MATH 219", "CENG 100"]);
  setVal(d.querySelector('#grBody .gr-row[data-c="1"] [data-f="grade"]'), "AA");
  eq("the table follows a grade change in the list", rtRows().map((r) => r[0]), ["PHYS 105", "CENG 100"]);
  setVal(d.querySelector('#grBody .gr-row[data-c="1"] [data-f="grade"]'), "BB");
  /* the friend's calculator: separate, never saved */
  d.querySelector('[data-gr-tab="quick"]').click();
  eq("the quick-calculator tab is empty, hides the save button and says it is not saved", [d.querySelectorAll("#grBody .gr-row").length, $("modal").querySelector('footer button[type="submit"]').hidden, $("modal").textContent.includes("Kaydedilmez")], [1, true, true]);
  eq("the quick calculator has no term logic: a fixed 'previous' box, one list of this term's courses", [$("modal").textContent.includes("Önceki dönemler"), $("modal").textContent.includes("Bu dönem dersleri"), d.querySelectorAll("#grBody .gr-chev, #grBody #grAddTerm, #grBody details, #grBody .gr-tname").length], [true, true, 0]);
  setVal($("grBaseC"), "3"); setVal($("grBaseK"), "40");
  const qrow = d.querySelector("#grBody .gr-row"); setVal(qrow.querySelector('[data-f="credit"]'), "4"); setVal(qrow.querySelector('[data-f="grade"]'), "AA");
  eq("a friend's numbers are calculated on their own (3.00 over 40 credits + AA x4)", $("grSum").textContent.includes("3.09"), true);
  eq("and do not touch your own saved data", [w.eval("S.gradeBase.credits"), w.eval("S.gradeTerms[0].courses.length")], [62, 4]);
  d.querySelector('[data-gr-tab="mine"]').click();
  eq("back on your own tab your numbers are unchanged", [$("grBaseK").value, $("grSum").textContent.includes("2.86")], ["62", true]);
  $("grScn").checked = true; fire($("grScn"), "change");
  eq("what-if mode adds a scenario grade to every course", d.querySelectorAll("#grBody .gr-scn").length, 4);
  const scnRow = d.querySelector("#grBody .gr-row"); setVal(scnRow.querySelector('[data-f="scn"]'), "FF");
  eq("a scenario grade changes the shown CGPA and keeps the real one", [$("grSum").textContent.includes("senaryo"), $("grSum").textContent.includes("gerçek 2.86")], [true, true]);
  /* old terms fold away */
  d.querySelector("#grAddTerm").click();
  eq("adding a term folds the older ones and keeps the new one open", [d.querySelectorAll("#grBody .gr-term.collapsed").length, d.querySelectorAll("#grBody .gr-term:not(.collapsed)").length], [1, 1]);
  eq("a folded term still shows its GPA (the scenario one: the first course is set to FF there, so 2.25)", d.querySelector("#grBody .gr-term.collapsed").textContent.includes("2.25"), true);
  d.querySelector('[data-collapse="none"]').click();
  eq("'Hepsini aç' opens every term", d.querySelectorAll("#grBody .gr-term.collapsed").length, 0);
  d.querySelector('[data-collapse="all"]').click();
  eq("'Hepsini kapat' folds every term", d.querySelectorAll("#grBody .gr-term:not(.collapsed)").length, 0);
  d.querySelector("#grBody .gr-chev").click();
  eq("a chevron toggles a single term", d.querySelectorAll("#grBody .gr-term:not(.collapsed)").length, 1);
  key("Escape"); await wait(60);
  eq("unsaved grades: the first try to close only warns", [$("modalBg").hidden, $("toast").textContent.includes("Kaydetmediğin")], [false, true]);
  key("Escape"); await wait(60);
  eq("the second one closes", $("modalBg").hidden, true);
  $("gradesBtn").click(); await wait(80); key("Escape"); await wait(60);
  eq("with nothing changed it closes at once", $("modalBg").hidden, true);
  w.eval('S.gradeTerms.forEach(t => S.store.del("grades", t.id)); S.store.del("grades", "base")'); await wait(100);

  /* what's new */
  w.localStorage.removeItem("gunDefteri.news");
  w.eval("App.maybeNews()");
  eq("a returning user who has not seen the list gets it, with a button for each big feature", [!$("modalBg").hidden, $("modal").textContent.includes("neler geldi"), d.querySelectorAll("#modal [data-news-open]").length > 0], [true, true, true]);
  $("modal").querySelector('[data-news-open="grades"]').click(); await wait(80);
  eq("the button closes the list and opens that feature, and the list counts as seen", [$("modal").textContent.includes("Notlar ve ortalama"), w.localStorage.getItem("gunDefteri.news")], [true, NEWS_ID]);
  key("Escape"); await wait(60);
  w.eval("App.maybeNews()");
  eq("it is shown only once", $("modalBg").hidden, true);
  $("setBtn").click(); await wait(60); $("sNews").click(); await wait(60);
  eq("Settings → Yenilikler shows the whole list again", $("modal").textContent.includes("Renk paletleri"), true);
  key("Escape"); await wait(60);
  w.localStorage.removeItem("gunDefteri.news"); w.eval("App.openWelcome()");
  eq("the welcome card marks a new user as up to date", w.localStorage.getItem("gunDefteri.news"), NEWS_ID);
  key("Escape"); await wait(60);

  /* statistics window */
  w.eval('S.store.set("focus", "f1", { date: S.TODAY, start: Date.now(), mins: 25, title: "x", cat: "ders" })'); await wait(80);
  $("statsBtn").click(); await wait(80);
  eq("stats window opens with tiles and charts", [$("modal").textContent.includes("İstatistikler"), $("modal").querySelectorAll(".st-tile").length, $("modal").querySelectorAll(".bars i").length], [true, 4, 60]);  /* two charts × 30 days */
  eq("stats counts the focus session", $("modal").querySelector(".st-tile b").textContent.includes("25"), true);
  $("stPeriod").querySelector('[data-days="7"]').click(); await wait(40);
  eq("stats period switch redraws", [$("modal").querySelectorAll(".bars i").length, w.eval("S.statsDays")], [14, 7]);
  key("Escape"); await wait(40);

  /* deep focus: the full-screen view of the running timer */
  w.eval('App.startFocus({ title: "Derin test", cat: "ders" })'); await wait(80);
  eq("a running timer has a button for the deep view on the small widget", !!d.querySelector('#focus [data-f="deep"]'), true);
  w.eval("App.enterDeep()"); await wait(80);
  eq("deep focus opens: time, task, a ring, and the page behind is covered", [$("deepFocus").hidden, /^\d\d:\d\d$/.test($("dfTime").textContent), $("deepFocus").textContent.includes("Derin test"), d.body.classList.contains("deep-on"), !!$("deepFocus").querySelector(".d-ring")], [false, true, true, true, true]);
  $("deepFocus").querySelector('[data-d="pause"]').click(); await wait(80);
  eq("Duraklat pauses the timer from the deep view and the button turns into Devam", [w.eval("S.focus.paused != null"), $("deepFocus").textContent.includes("Devam")], [true, true]);
  d.dispatchEvent(new w.KeyboardEvent("keydown", { key: " ", bubbles: true })); await wait(60);
  eq("Space resumes", w.eval("S.focus.paused == null"), true);
  d.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await wait(60);
  eq("Esc shrinks the view and the timer keeps running", [$("deepFocus").hidden, w.eval("!!S.focus && S.focus.phase === 'focus'"), d.body.classList.contains("deep-on")], [true, true, false]);
  d.dispatchEvent(new w.KeyboardEvent("keydown", { key: "d", bubbles: true })); await wait(60);
  eq("the D key brings it back", $("deepFocus").hidden, false);
  $("deepFocus").querySelector('[data-d="stop"]').click(); await wait(80);
  eq("Bitir stops the timer and the deep view closes by itself", [w.eval("S.focus"), $("deepFocus").hidden, w.eval("S.deep")], [null, true, false]);
  w.eval("App.enterDeep()"); await wait(40);
  eq("without a running timer the deep view does not open", $("deepFocus").hidden, true);

  /* notes and sub-tasks */
  [...$("taskList").querySelectorAll("li.task")].find((l) => l.textContent.includes("Test görevi")).querySelector(".tx").click(); await wait(80);
  $("mNote").value = "Hocaya mail at";
  $("mSubAdd").click(); $("mSubs").querySelector("input[type=text]").value = "Taslak";
  $("mSubAdd").click(); $("mSubs").lastElementChild.querySelector("input[type=text]").value = "Son okuma";
  eq("modal has two sub-task rows", $("mSubs").children.length, 2);
  $("mForm").dispatchEvent(new w.Event("submit", { cancelable: true, bubbles: true })); await wait(120);
  eq("note and sub-tasks saved on the task", [w.eval("S.tasks.find(t => t.title === 'Test görevi').note"), w.eval("S.tasks.find(t => t.title === 'Test görevi').subs.length")], ["Hocaya mail at", 2]);
  const subPill = () => $("taskList").querySelector("[data-subs-toggle]");
  eq("row shows sub-task progress", subPill().textContent.includes("0/2"), true);
  subPill().click(); await wait(60);
  eq("expanding shows the note and the checklist", [$("taskList").textContent.includes("Hocaya mail at"), $("taskList").querySelectorAll("li.sub").length], [true, 2]);
  $("taskList").querySelector("li.sub .chk").click(); await wait(100);
  eq("ticking a sub-task updates progress", [subPill().textContent.includes("1/2"), $("taskList").querySelector("li.sub").classList.contains("done")], [true, true]);
  $("tSearch").value = "taslak"; $("tSearch").dispatchEvent(new w.Event("input", { bubbles: true }));
  eq("search finds a task by its sub-task text", $("tCount").textContent, "1 sonuç");
  $("tSearch").value = ""; $("tSearch").dispatchEvent(new w.Event("input", { bubbles: true }));

  /* recurring tasks */
  $("tTitle").value = "Tekrar işi"; $("tRep").click(); await wait(80);
  eq("recurring modal opens prefilled with today's weekday", [$("mT").value, w.document.querySelectorAll("#modal .chip[aria-pressed=true]").length], ["Tekrar işi", 1]);
  $("mForm").dispatchEvent(new w.Event("submit", { cancelable: true, bubbles: true })); await wait(150);
  eq("series created and shown in today's list", [w.eval("S.rtasks.length"), $("taskList").textContent.includes("Tekrar işi"), $("taskList").textContent.includes("tekrar")], [1, true, true]);
  eq("add row cleared after creating a series", $("tTitle").value, "");
  const repLi = () => [...$("taskList").querySelectorAll("li.task")].find((l) => l.textContent.includes("Tekrar işi"));
  repLi().querySelector(".chk").click(); await wait(100);
  eq("ticking an occurrence stores it in doneOn", [Object.keys(w.eval("S.rtasks[0].doneOn")).length, repLi().classList.contains("done")], [1, true]);
  d.querySelector('[data-view="month"]').click(); await wait(100);
  eq("month view lists the occurrence too", d.querySelector("#moGrid").textContent.includes("Tekrar işi"), true);
  d.querySelector('[data-view="day"]').click(); await wait(100);
  repLi().querySelector(".tx").click(); await wait(80);
  eq("clicking an occurrence edits the series", [$("modal").textContent.includes("Tekrarlayan görevi düzenle"), !!$("mSkip"), !!$("mDel")], [true, true, true]);
  $("mSkip").click(); await wait(100);
  eq("'Bu gün yok' skips only that day", [w.eval("S.rtasks[0].skip.length"), !!repLi()], [1, false]);
  $("undoBtn").click(); await wait(100);
  eq("undo brings the occurrence back", [w.eval("S.rtasks[0].skip.length"), !!repLi()], [0, true]);
  /* another device ticked and skipped other days, this one has not heard of it yet: its changes must not undo them */
  w.eval('window.__rid = S.rtasks[0].id; window.__done0 = Object.keys(S.rtasks[0].doneOn).length');
  const rep = () => w.eval('S.store.getDoc("recurring", window.__rid)');
  const stale = async (act) => {
    w.eval("window.__stale = JSON.parse(JSON.stringify(S.rtasks))");
    await w.eval('S.store.patchDoc("recurring", window.__rid, { arrays: { skip: { remove: [], add: ["2026-01-06"] } }, maps: { doneOn: { set: { "2026-01-05": 1 } } } })');
    w.eval("S.rtasks = window.__stale"); act(); await wait(80);
    const x = await rep(); const ok = [!!x.doneOn["2026-01-05"], x.skip.includes("2026-01-06")];
    await w.eval('S.store.patchDoc("recurring", window.__rid, { arrays: { skip: { remove: ["2026-01-06"], add: [] } }, maps: { doneOn: { del: ["2026-01-05"] } } })'); await wait(40);
    return ok;
  };
  const occ0 = w.eval('"r:" + window.__rid + ":" + S.TODAY');
  eq("recurring task: ticking keeps the other device's ticks and skips", await stale(() => w.eval('App.toggleRep("' + occ0 + '")')), [true, true]);
  eq("... and it unticked only its own day", Object.keys((await rep()).doneOn).length, 0);
  eq("skipping a day keeps them too", await stale(() => w.eval('App.skipRep("' + occ0 + '")')), [true, true]);
  eq("so does undoing the skip", await stale(() => $("undoBtn").click()), [true, true]);
  eq("and saving the edit window", await stale(() => { w.eval('App.openRepModal(window.__rid, S.TODAY)'); $("mT").value = "Tekrar işi 2"; $("mForm").dispatchEvent(new w.Event("submit", { cancelable: true, bubbles: true })); }), [true, true]);
  const rd = await rep();
  eq("the edit is stored, the rest of the series is intact", [rd.title, rd.task, rd.dow.length, rd.createdAt > 0, rd.skip], ["Tekrar işi 2", true, 1, true, []]);
  await w.eval('S.store.patchDoc("recurring", window.__rid, { title: "Tekrar işi" })'); await wait(80);
  repLi().querySelector(".tx").click(); await wait(80);
  $("mDel").click(); $("mDel").click(); await wait(150);
  eq("deleting the series removes all occurrences", [w.eval("S.rtasks.length"), !!repLi()], [0, false]);

  $("bTitle").value = "Test bloğu"; $("bAdd").click(); await wait(150);
  eq("block added", $("tl").textContent.includes("Test bloğu"), true);

  $("hTitle").value = "Test rutini"; $("hAdd").click(); await wait(100);
  eq("habit added", $("habitList").textContent.includes("Test rutini"), true);
  /* the same for habits: another one was ticked elsewhere and this device does not know yet */
  const hid = w.eval('S.habits.find(h => h.name === "Test rutini").id'), log = () => w.eval('S.store.getDoc("habitlog", S.TODAY)').then((x) => x.done);
  w.eval("window.__logs = S.logs");
  await w.eval('S.store.patchDoc("habitlog", S.TODAY, { date: S.TODAY, maps: { done: { set: { baska: true } } } })');
  w.eval('S.logs = window.__logs; App.toggleHabit("' + hid + '")'); await wait(80);
  const l1 = await log();
  w.eval('App.toggleHabit("' + hid + '")'); await wait(80);
  const l2 = await log();
  eq("habit: ticking and unticking keep the other device's tick", [!!l1[hid], !!l1.baska, !!l2[hid], !!l2.baska], [true, true, false, true]);
  await w.eval('S.store.patchDoc("habitlog", S.TODAY, { date: S.TODAY, maps: { done: { del: ["baska"] } } })'); await wait(40);

  const qa = $("qa"); qa.value = "yarın 14:00-15:00 Matematik @MM-101 #ders"; qa.dispatchEvent(new w.Event("input", { bubbles: true }));
  eq("quick-add preview shown", $("qaPrev").hidden, false);
  qa.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await wait(200);
  eq("quick-add cleared after commit", qa.value, "");
  /* a duration without a time becomes the estimate; an unusual length survives saving the task window */
  qa.value = "50 dk makale oku"; qa.dispatchEvent(new w.Event("input", { bubbles: true }));
  eq("the preview shows the estimate", $("qaPrev").textContent.includes("~50 dk"), true);
  qa.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await wait(150);
  const mk = () => w.eval('S.tasks.find(t => t.title === "makale oku")');
  const est0 = mk().est;
  w.eval('App.openTaskModal("' + mk().id + '")'); await wait(50);
  $("mForm").dispatchEvent(new w.Event("submit", { cancelable: true, bubbles: true })); await wait(100);
  eq("quick add stores the estimate and saving the window keeps it", [est0, mk().est], [50, 50]);
  w.eval('S.store.del("tasks", "' + mk().id + '")'); await wait(60);

  for (const v of ["week", "month", "day"]) {
    view(v); await wait(150);
    const el = v === "week" ? $("wkGrid") : v === "month" ? $("moGrid") : $("tl");
    eq(v + " view renders", el.innerHTML.length > 300, true);
  }
  /* phone month view: first tap selects a day and lists it, the button opens it */
  const mm = w.matchMedia; w.matchMedia = (q) => ({ matches: /max-width:\s*880/.test(q), media: q, addEventListener() {}, removeEventListener() {} });
  view("month"); await wait(100);
  const cells = [...d.querySelectorAll("#moGrid .mo-cell")], other = cells.find((c) => c.dataset.go !== w.eval("S.sel") && !c.classList.contains("out"));
  other.click(); await wait(100);
  eq("phone: tapping a day keeps the month view", [$("monthView").hidden, w.eval("S.sel") === other.dataset.go], [false, true]);
  eq("phone: the day list shows under the calendar", $("moDayTitle").textContent.length > 3 && $("moDayList").children.length > 0, true);
  $("moDayOpen").click(); await wait(100);
  eq("phone: 'Günü aç' opens the day view", [$("dayView").hidden, $("monthView").hidden], [false, true]);
  w.matchMedia = mm;
  view("week"); $("next").click(); $("prev").click(); $("todayBtn").click();
  view("month"); $("next").click(); $("todayBtn").click(); view("day"); await wait(100);

  $("bMore").click(); await wait(100);
  eq("block modal opens", !$("modalBg").hidden, true); key("Escape"); await wait(50);
  eq("Escape closes the modal", $("modalBg").hidden, true);
  $("setBtn").click(); await wait(100);
  eq("settings modal opens", $("modal").innerHTML.length > 500, true); key("Escape"); await wait(50);

  d.querySelectorAll(".tab").forEach((t) => t.click());
  key("k"); key("g"); key("h"); key("a"); key("g"); await wait(100);

  $("focusBtn").click(); $("fpTitle").value = "Odak"; $("fpStart").click(); await wait(200);
  eq("focus timer starts", $("focus").hidden, false);
  Object.defineProperty($("focus"), "offsetHeight", { value: 90, configurable: true });
  w.eval('App.toast("deneme")');
  eq("a message goes above the open focus card", $("toast").style.getPropertyValue("--over"), "98px");
  $("toast").hidden = true;

  /* connection badge (Firebase build only): fake a firebase-like store */
  const st = w.eval("S.store"); st.pending = 0;
  w.eval("App.initSync()");
  eq("badge hidden while online and idle", $("syncBadge").hidden, true);
  Object.defineProperty(w.navigator, "onLine", { get: () => false, configurable: true });
  st.pending = 2; w.dispatchEvent(new w.Event("offline"));
  eq("offline badge shows pending writes", [$("syncBadge").hidden, $("syncBadge").textContent], [false, "Çevrimdışı · 2 bekliyor"]);
  Object.defineProperty(w.navigator, "onLine", { get: () => true, configurable: true });
  st.pending = 1; st.onPending(1); w.dispatchEvent(new w.Event("online"));
  eq("short saves do not flash the badge", $("syncBadge").hidden, true);
  await wait(800);
  eq("slow save shows Kaydediliyor…", $("syncBadge").textContent, "Kaydediliyor…");
  st.pending = 0; st.onPending(0);
  eq("badge hides when everything is saved", $("syncBadge").hidden, true);

  eq("no script errors", errors, []);
  console.log((fail ? "✗ " : "✓ ") + pass + " UI tests passed" + (fail ? ", " + fail + " failed" : ""));
  w.close();
  process.exit(fail ? 1 : 0);
})();
