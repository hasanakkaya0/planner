/* Planner — UI: event wiring, subscriptions and start-up.
   Shared mutable state lives on S and shared functions on App (both created in app-state.js). */
(function () {
  "use strict";
  /* ---------- olaylar ---------- */
  $("prev").onclick = () => App.nav(-1);
  $("next").onclick = () => App.nav(1);
  $("todayBtn").onclick = () => { S.TODAY = GD.key(new Date()); App.go(S.TODAY); };
  $("viewSeg").onclick = (e) => { const b = e.target.closest("[data-view]"); if (b) App.setView(b.dataset.view); };
  $("weekView").onclick = (e) => {
    let x;
    if ((x = e.target.closest("[data-wk-toggle]"))) { e.stopPropagation(); return App.toggleTask(x.dataset.wkToggle); }
    if ((x = e.target.closest(".wblk"))) return App.openFromRange(x.dataset.day, { id: x.dataset.blk, rec: x.dataset.rec === "1" });
    if ((x = e.target.closest(".wslot"))) { const h = +x.dataset.h; return App.openFromRange(x.dataset.day, { s: h * 60, e: Math.min((h + 1) * 60, 24 * 60) }); }
    if ((x = e.target.closest(".hcell"))) return App.toggleHabit(x.dataset.hab, x.dataset.day);
    if ((x = e.target.closest("[data-go]"))) { if (x.dataset.tab) setTab(x.dataset.tab); App.go(x.dataset.go); App.setView("day"); }
  };
  $("monthView").onclick = (e) => {
    const cell = e.target.closest(".mo-cell");
    /* phone: the first tap selects the day (its list shows under the calendar), a tap on the selected day opens it */
    if (cell && window.matchMedia("(max-width:880px)").matches && cell.dataset.go !== S.sel) { App.go(cell.dataset.go); return; }
    const x = e.target.closest("[data-go]");
    if (x) { App.go(x.dataset.go); App.setView("day"); }
  };
  $("moDayOpen").onclick = () => App.setView("day");
  /* the buttons of the empty-list drawings ("İlk görevini ekle") jump to the matching input */
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-empty-focus]"); if (b && $(b.dataset.emptyFocus)) $(b.dataset.emptyFocus).focus(); });
  $("week").onclick = (e) => { const b = e.target.closest(".wd"); if (b) App.go(b.dataset.k); };

  function setTab(name) {
    document.body.dataset.tab = name;
    document.querySelectorAll(".tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.tab === name)));
    try { localStorage.setItem("gunDefteri.tab", name); } catch (e) { /* none */ }
  }
  document.querySelector(".tabs").onclick = (e) => { const b = e.target.closest(".tab"); if (b) setTab(b.dataset.tab); };

  $("bAdd").onclick = App.addBlockQuick;
  $("bTitle").onkeydown = (e) => { if (e.key === "Enter") App.addBlockQuick(); };
  $("bMore").onclick = () => App.openBlockModal({ s: GD.toMin($("bStart").value) || 540, e: GD.toMin($("bEnd").value) || 600, repeat: true });
  $("tl").onclick = (e) => {
    const b = e.target.closest("[data-blk]");
    if (b) { App.openBlockModal({ id: b.dataset.blk, rec: b.dataset.rec === "1" }); return; }
    const slot = e.target.closest(".slot");
    if (slot) { const h = +slot.dataset.h; App.openBlockModal({ s: h * 60, e: Math.min((h + 1) * 60, 24 * 60) }); }
  };

  $("statsBtn").onclick = () => App.openStats();
  $("gradesBtn").onclick = () => App.openGrades();
  $("tAdd").onclick = App.addTask;
  $("tRep").onclick = () => App.openRepModal();
  $("tTitle").onkeydown = (e) => { if (e.key === "Enter") App.addTask(); };
  $("tSearch").addEventListener("input", () => { S.tSearch = $("tSearch").value; App.renderTasks(); });
  $("tSearch").addEventListener("keydown", (e) => { if (e.key === "Escape" && $("tSearch").value) { e.stopPropagation(); $("tSearch").value = ""; S.tSearch = ""; App.renderTasks(); } });
  $("tFilter").addEventListener("change", () => { S.tFilter = $("tFilter").value; App.renderTasks(); });
  $("taskList").onclick = (e) => {
    let x;
    if ((x = e.target.closest("[data-toggle]"))) return App.toggleTask(x.dataset.toggle);
    if ((x = e.target.closest("[data-star]"))) {
      const t = App.findTask(x.dataset.star); if (!t || !App.guard()) return;
      const ch = { imp: !t.imp }; if (!t.imp && !t.date) ch.date = S.sel;
      App.w(S.store.update("tasks", t.id, ch)); App.toast(t.imp ? "Öne çıkarma kaldırıldı" : "Öne çıkarıldı: Yaklaşanlar ve takvimde görünecek"); return;
    }
    if ((x = e.target.closest("[data-postpone]"))) return App.postpone(x.dataset.postpone);
    if ((x = e.target.closest("[data-focus-task]"))) { const t = App.findTask(x.dataset.focusTask); if (t) App.startFocus({ title: t.title, cat: t.cat, taskId: t.id }); return; }
    if ((x = e.target.closest("[data-del-task]"))) return App.delTask(x.dataset.delTask);
    if ((x = e.target.closest("[data-sub]"))) return App.toggleSub(x.dataset.sub);
    if ((x = e.target.closest("[data-subs-toggle]"))) return App.toggleSubsOpen(x.dataset.subsToggle);
    if ((x = e.target.closest("[data-edit-task]"))) return App.openTaskModal(x.dataset.editTask);
  };
  $("overdueBar").onclick = (e) => { if (e.target.closest("#moveOverdue")) App.moveOverdue(); else if (e.target.closest("#moveOverdueTom")) App.moveOverdue(true); };
  $("upcList").onclick = (e) => { const b = e.target.closest("[data-go]"); if (b) App.go(b.dataset.go); };

  $("hAdd").onclick = App.addHabit;
  $("hTitle").onkeydown = (e) => { if (e.key === "Enter") App.addHabit(); };
  $("habitList").onclick = (e) => {
    let x;
    if ((x = e.target.closest("[data-habit]"))) return App.toggleHabit(x.dataset.habit);
    if ((x = e.target.closest("[data-edit-habit]"))) return App.openHabitModal(x.dataset.editHabit);
  };

  $("note").oninput = function () {
    S.pendingNote = { k: S.sel, text: this.value, blind: !S.dayLoaded };   /* blind: written before the day's document arrived */
    $("noteSaved").textContent = "yazılıyor…";
    clearTimeout(S.noteTimer);
    S.noteTimer = setTimeout(App.flushNote, 800);
  };
  $("note").onblur = () => App.flushNote();
  window.addEventListener("pagehide", () => App.flushNote(true));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") App.flushNote(true); });

  $("setBtn").onclick = () => App.openSettings();

  document.addEventListener("keydown", (e) => {
    if (S.deep) {   /* deep focus: Esc shrinks it, Space pauses; nothing else reaches the page behind it */
      if (e.key === "Escape") { e.preventDefault(); App.exitDeep(); }
      else if (e.key === " " && !(e.target.closest && e.target.closest("button"))) { e.preventDefault(); App.pauseFocus(); }
      return;
    }
    if (App.modalOpen()) { if (e.key === "Escape") { e.preventDefault(); App.askClose(); } return; }
    const tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") { if (e.key === "Escape") e.target.blur(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key.toLocaleLowerCase("tr");
    if (e.key === "ArrowLeft") { e.preventDefault(); App.nav(-1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); App.nav(1); }
    else if (key === "t") { S.TODAY = GD.key(new Date()); App.go(S.TODAY); }
    else if (key === "g") App.setView("day");
    else if (key === "h") App.setView("week");
    else if (key === "a") App.setView("month");
    else if (key === "k") App.toggleTheme();
    else if (key === "i") App.openStats();
    else if (e.key === "/") { e.preventDefault(); $("qa").focus(); }
    else if (key === "d") { e.preventDefault(); App.enterDeep(); }
    else if (key === "o") { e.preventDefault(); if (!S.focus) App.openFocusPop(); else if (S.focus.phase === "done") App.stopFocus(); else App.pauseFocus(); }
    else if (e.key === ",") App.openSettings();
    else if (key === "n") { e.preventDefault(); if (S.view !== "day") App.setView("day"); setTab("gorevler"); $("tTitle").focus(); }
    else if (key === "b") {
      e.preventDefault();
      if (S.view !== "day") App.setView("day");
      setTab("program");
      if (S.dayLoaded) App.openBlockModal({ s: GD.toMin($("bStart").value) || 540, e: GD.toMin($("bEnd").value) || 600 });
    }
  });

  /* redraw measurement-dependent views when the window is resized */
  let resizeT = null;
  window.addEventListener("resize", () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(() => { App.applyFit(); if (S.view === "week") App.renderWeekView(); else if (S.view === "month") App.renderMonthView(); else App.renderTL(); }, 150);
  });

  /* the room for the timeline changes without a window resize too: see refit() in app-day.js */
  if (typeof ResizeObserver === "function") new ResizeObserver(() => App.refit()).observe(document.querySelector(".tl-scroll"));
  window.addEventListener("load", () => App.refit());
  setInterval(() => App.refit(), 1500);

  /* midnight rollover and the "now" line. Nothing moves under an open window or a drag: what is being edited belongs
     to the day it was opened on; the next tick after it closes catches up. */
  function minuteTick() {
    if (App.modalOpen() || S.drag) return;
    const nk = GD.key(new Date());
    if (nk !== S.TODAY) { const was = S.sel === S.TODAY; S.TODAY = nk; if (was) App.go(nk); else App.renderAll(); return; }
    if (S.view === "day" && S.sel === S.TODAY) App.renderTL();
    else if (S.view === "week" && GD.weekDays(S.sel).indexOf(S.TODAY) >= 0) App.renderWeekView();
  }
  App.minuteTick = minuteTick;
  setInterval(minuteTick, 60000);

  /* ---------- start ---------- */
  const SEED_HABITS = [["h_ders", "Ders tekrarı", 7], ["h_spor", "Spor", 3], ["h_kitap", "Kitap okuma", 7], ["h_erken", "Erken kalkma", 5]];

  function startSubs() {
    /* a live list hit its size limit: older records may be hidden (a backup still contains everything) */
    const warned = {};
    S.store.onLimit = (col) => {
      if (warned[col]) return;
      warned[col] = true;
      App.toast("Liste çok büyüdü; en eski kayıtlar görünmeyebilir. Yedeğin hepsini içerir.");
    };
    S.store.watchDoc("settings", "main", (d) => { S.cfg = GD.normalizeSettings(d); App.applyCfg(); }, App.onErr);
    S.store.watch("tasks", (rows) => {
      S.tasksLoaded = true;
      S.tasks = rows.map((o) => ({
        id: o.id, title: o.title || "", cat: typeof o.cat === "string" && o.cat ? o.cat : S.cfg.defaultCat,
        kind: typeof o.kind === "string" && o.kind ? o.kind : "normal",
        date: GD.isKey(o.date) ? o.date : null, done: !!o.done, imp: !!o.imp, doneAt: o.doneAt || null, createdAt: o.createdAt || 0,
        blk: typeof o.blk === "string" && o.blk ? o.blk : null,
        est: +o.est > 0 ? +o.est : null,
        note: typeof o.note === "string" ? o.note : "",
        subs: Array.isArray(o.subs) ? o.subs.filter((x) => x && typeof x.t === "string").map((x) => ({ t: x.t, d: !!x.d })) : []
      }));
      App.renderHead(); App.renderWeek(); App.renderUpcoming(); App.renderTasks();
      if (S.view === "day" && !S.drag) App.renderTL();   /* quiz/exam badges on blocks depend on tasks */
      if (S.view !== "day") App.renderRange();
    }, App.onErr);
    S.store.watch("habits", (rows) => {
      S.habits = rows.map((o) => ({ id: o.id, name: o.name || "", order: o.order || 0, target: +o.target || 7 }))
        .sort((a, b) => a.order - b.order);
      App.renderHead(); App.renderHabits();
      if (S.view !== "day") App.renderRange();
    }, App.onErr);
    S.store.watch("focus", (rows) => {
      const byDay = {}, byTask = {};
      rows.forEach((r) => {
        const m = +r.mins || 0;
        if (GD.isKey(r.date)) byDay[r.date] = (byDay[r.date] || 0) + m;
        if (r.taskId) byTask[r.taskId] = (byTask[r.taskId] || 0) + m;
      });
      S.focusByDay = byDay; S.focusByTask = byTask;
      S.focusRows = rows.map((r) => ({ date: r.date, mins: +r.mins || 0, cat: r.cat }));
      App.renderHead(); App.renderTasks();
      if (S.view !== "day") App.renderRange();
    }, App.onErr);
    S.store.watch("habitlog", (rows) => {
      const L = {};
      rows.forEach((o) => { L[GD.isKey(o.date) ? o.date : o.id] = o.done || {}; });
      S.logs = L; App.renderHead(); App.renderHabits();
      if (S.view !== "day") App.renderRange();
    }, App.onErr);
    S.store.watch("grades", (rows) => {
      const b = rows.find((r) => r.id === "base");
      S.gradeBase = b ? { cgpa: +b.cgpa || 0, credits: +b.credits || 0 } : null;
      S.gradeTerms = rows.filter((r) => r.id !== "base" && Array.isArray(r.courses)).sort((a, b) => (a.order || 0) - (b.order || 0))
        .map((r) => ({ id: r.id, name: r.name || "", courses: r.courses.map((c) => ({ id: c.id || uid(), name: c.name || "", credit: c.credit == null ? "" : c.credit, grade: c.grade || "", old: c.old || "", scn: c.scn || "" })) }));
    }, App.onErr);
    S.store.watch("recurring", (rows) => {
      /* one collection, two kinds of series: weekly blocks (have s/e) and recurring tasks (task: true) */
      S.recurring = rows.filter((o) => !o.task && Array.isArray(o.dow) && typeof o.s === "number" && typeof o.e === "number")
        .map((o) => ({ id: o.id, t: o.t || "", c: o.c || S.cfg.defaultCat, loc: o.loc || "", s: o.s, e: o.e, dow: o.dow, from: o.from || null, until: o.until || null }));
      S.rtasks = rows.filter((o) => o.task === true && Array.isArray(o.dow) && o.dow.length)
        .map((o) => ({ id: o.id, title: o.title || "", cat: typeof o.cat === "string" && o.cat ? o.cat : S.cfg.defaultCat, kind: typeof o.kind === "string" && o.kind ? o.kind : "normal",
          dow: o.dow, from: o.from || null, until: o.until || null, doneOn: o.doneOn && typeof o.doneOn === "object" ? o.doneOn : {}, skip: Array.isArray(o.skip) ? o.skip : [], createdAt: o.createdAt || 0 }));
      App.renderHead(); App.renderTL(); App.renderWeek(); App.renderUpcoming(); App.renderTasks();
      if (S.view !== "day") App.renderRange();
    }, App.onErr);
    App.subDay();
    App.subRange();
  }

  async function boot() {
    let tab = "program";
    try { tab = localStorage.getItem("gunDefteri.tab") || "program"; } catch (e) { /* none */ }
    setTab(["program", "gorevler", "rutinler"].indexOf(tab) >= 0 ? tab : "program");
    $("tDate").value = S.sel;
    let v = "day";
    try { v = localStorage.getItem("gunDefteri.view") || "day"; } catch (e) { /* none */ }
    App.applyFit();
    App.setView(v);
    App.fBoot();

    S.store = await window.GDStore.create();
    if (S.store.mode === "cloud") {
      S.modeHtml = "<b>Bulutta</b> · bu linki hangi cihazda açarsan aynı veriyi görürsün";
      try {
        const u = await window.claude.use("user");
        const can = u ? await u.can("data.write") : null;
        if (can === false) { S.writable = false; App.banner("Görüntüleme modundasın; değişiklik kaydedilmez.", true); }
      } catch (e) { /* unknown: try writing */ }
      window.claude.use("downloads").then((d) => { S.canExport = !!d; }).catch(() => {});
    } else if (S.store.mode === "firebase") {
      S.modeHtml = "<b>Senkron</b> · " + esc(S.store.user.email) + " · telefon ve bilgisayar aynı veriyi görür; internet yokken de çalışır";
      S.canExport = true;
    } else {
      S.modeHtml = S.store.fallback
        ? "<b>Bu tarayıcıda</b> · bulut bağlantısı kurulamadı"
        : "<b>Bu tarayıcıda</b> · veriler bu tarayıcıda durur; ayda bir yedek indir";
      if (!S.store.persistent) App.banner("Tarayıcı kayda izin vermiyor (gizli pencere?). Kapatınca veriler gider.", true);
      S.canExport = true;
      let seeded = false;
      try { seeded = !!localStorage.getItem("gunDefteri.seeded"); localStorage.setItem("gunDefteri.seeded", "1"); } catch (e) { seeded = true; }
      if (!seeded && S.store.isEmpty()) {
        SEED_HABITS.forEach((h, i) => S.store.set("habits", h[0], { name: h[1], target: h[2], order: i + 1, createdAt: Date.now() + i }));
      }
    }
    startSubs();
    if (S.store.mode === "firebase") App.initSync();
    App.startReminders();
    if (S.focus) App.renderFocus();
    firstRun(0);
  }
  /* A new user gets the welcome card, a returning one the list of changes. "New" means no data, so wait until the first
     task list has arrived (on a slow connection it can take a while); after ~12 s decide with what is there. */
  function firstRun(tries) {
    if (!S.tasksLoaded && tries < 24) { setTimeout(() => firstRun(tries + 1), 500); return; }
    setTimeout(() => { App.maybeWelcome(); App.maybeNews(); }, 1200);
  }
  /* the opening screen stays at least a moment (no flash on a warm start), then fades out */
  function hideSplash() {
    const el = $("splash");
    if (!el || el.classList.contains("done")) return;
    setTimeout(() => { el.classList.add("done"); setTimeout(() => el.remove(), 500); }, Math.max(0, 450 - (window.performance ? performance.now() : 450)));
  }
  setTimeout(hideSplash, 8000);   /* never trap the app behind it */
  boot().then(hideSplash, () => { hideSplash(); S.modeHtml = "Kayıt bağlantısı kurulamadı. Sayfayı yenile."; App.banner(S.modeHtml, true); });
})();
