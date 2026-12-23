/* Planner — UI: day view: header, week strip, timeline, upcoming list, day document, blocks, day mutations.
   Shared mutable state lives on S and shared functions on App (both created in app-state.js). */
(function () {
  "use strict";
  /* ---------- rendering ---------- */
  function rangeStats(days) {
    let total = 0, done = 0, key = 0, mins = 0, fmin = 0;
    const kk = App.keyKinds();
    days.forEach((k) => {
      const s = GD.daySummary(S.rangeDays[k] || null, S.recurring, App.allTasks(), k, kk);
      total += s.open + s.done; done += s.done; key += s.key.filter((t) => !t.done).length; mins += s.mins; fmin += S.focusByDay[k] || 0;
    });
    return { total: total, done: done, key: key, mins: mins, fmin: fmin };
  }
  function statLine(s) {
    return "görev <b>" + s.done + "/" + s.total + "</b> · " + esc(App.keyLabel()) + " <b>" + s.key + "</b> · plan <b>" + (s.mins ? GD.durText(s.mins) : "–") + "</b>" + (s.fmin ? " · odak <b>" + GD.durText(s.fmin) + "</b>" : "");
  }

  /* category icons on the timeline blocks (the picture comes from the category's name, see GD.catIcon) */
  const ICONS = {
    book: '<path d="M2.5 3.5C4.5 3 6.5 3.3 8 4.5c1.5-1.2 3.5-1.5 5.5-1v8.5c-2-.5-4-.2-5.5 1-1.5-1.2-3.5-1.5-5.5-1z"/><path d="M8 4.5V13"/>',
    dumbbell: '<path d="M2.5 6v4M4.5 4.5v7M11.5 4.5v7M13.5 6v4M4.5 8h7"/>',
    bag: '<rect x="2" y="5" width="12" height="8" rx="1.5"/><path d="M6 5V3.8c0-.4.3-.8.8-.8h2.4c.5 0 .8.4.8.8V5M2 8.5h12"/>',
    heart: '<path d="M8 13.5S2.5 10 2.5 6.2A2.9 2.9 0 0 1 8 5a2.9 2.9 0 0 1 5.5 1.2C13.5 10 8 13.5 8 13.5z"/>'
  };
  const iconSvg = (name) => { const k = GD.catIcon(name); return ICONS[k] ? '<svg class="bi" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[k] + "</svg>" : ""; };

  function renderHead() {
    $("dayRing").setAttribute("hidden", ""); $("greet").hidden = true;   /* an SVG has no .hidden property: use the attribute */
    const d = GD.parseKey(S.sel);
    if (S.view === "week") {
      const days = GD.weekDays(S.sel);
      $("dateTitle").textContent = GD.weekLabel(S.sel);
      $("dateSub").textContent = GD.isoWeek(S.sel) + ". hafta" + (days.indexOf(S.TODAY) >= 0 ? " · bu hafta" : "");
      $("stat").innerHTML = statLine(rangeStats(days));
      return;
    }
    if (S.view === "month") {
      const mon = S.sel.slice(0, 7);
      $("dateTitle").textContent = GD.AY[d.getMonth()] + " " + d.getFullYear();
      $("dateSub").textContent = mon === S.TODAY.slice(0, 7) ? "bu ay" : "";
      $("stat").innerHTML = statLine(rangeStats(GD.monthGrid(S.sel).filter((k) => k.slice(0, 7) === mon)));
      return;
    }
    $("dateTitle").textContent = d.getDate() + " " + GD.AY[d.getMonth()];
    let rel = "";
    if (S.sel === S.TODAY) rel = " · bugün";
    else if (S.sel === GD.addDays(S.TODAY, 1)) rel = " · yarın";
    else if (S.sel === GD.addDays(S.TODAY, -1)) rel = " · dün";
    $("dateSub").textContent = GD.GUN[d.getDay()] + ", " + d.getFullYear() + rel;

    const dayTasks = App.allTasks().filter((t) => t.date === S.sel);
    const done = dayTasks.filter((t) => t.done).length;
    const lg = S.logs[S.sel] || {};
    const hd = S.habits.filter((h) => lg[h.id]).length;
    const mins = GD.plannedMinutes(App.currentBlocks());
    const dp = GD.dayProgress(dayTasks, S.habits, lg);
    if (dp.pct != null) {
      $("dayRing").removeAttribute("hidden");
      $("dayRingFg").setAttribute("stroke-dasharray", dp.pct + " 100");
      $("dayRingTx").textContent = dp.pct + "%";
      $("dayRing").classList.toggle("full", dp.pct === 100);
      $("dayRing").setAttribute("aria-label", "Günün ilerlemesi: " + dp.done + "/" + dp.total);
    }
    if (S.sel === S.TODAY) {
      const nb = App.currentBlocks().length, open = dayTasks.length - done;
      const bits = [nb ? nb + " blok" : "", open ? open + " açık görev" : ""].filter(Boolean);
      $("greet").textContent = GD.greeting(new Date().getHours()) + (bits.length ? " · " + bits.join(", ") : dp.total && dp.pct === 100 ? " · bugünkü her şey tamam" : " · bugün sakin");
      $("greet").hidden = false;
    }
    $("stat").innerHTML = "görev <b>" + done + "/" + dayTasks.length + "</b> · rutin <b>" + hd + "/" + S.habits.length + "</b> · plan <b>" + (mins ? GD.durText(mins) : "–") + "</b>" + (S.focusByDay[S.sel] ? " · odak <b>" + GD.durText(S.focusByDay[S.sel]) + "</b>" : "");
  }

  function renderWeek() {
    const ws = GD.weekStart(S.sel);
    let html = "";
    for (let i = 0; i < 7; i++) {
      const k = GD.addDays(ws, i), dd = GD.parseKey(k);
      const n = GD.openCountByDay(App.allTasks(), k);
      const ex = App.allTasks().some((t) => t.date === k && !t.done && App.isKeyTask(t));
      let pips = ex ? '<span class="pip ex"></span>' : "";
      for (let j = 0; j < Math.min(n - (ex ? 1 : 0), ex ? 2 : 3); j++) pips += '<span class="pip"></span>';
      html += '<button class="wd' + (k === S.sel ? " sel" : "") + (k === S.TODAY ? " today" : "") + '" data-k="' + k + '" aria-label="' + dd.getDate() + " " + GD.AY[dd.getMonth()] + (n ? ", " + n + " açık görev" : "") + '">' +
        '<span class="dn">' + App.dayName(dd) + '</span><span class="dd">' + dd.getDate() + '</span><span class="pips">' + pips + "</span></button>";
    }
    $("week").innerHTML = html;
  }

  function renderTL() {
    renderFreeHint();
    let hh = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--hour-h")) || 54;
    if (S.view === "day" && App.isFit()) {
      /* the inner height of the timeline box (sized by flex) is divided across the hours */
      const box = $("tl").parentElement, cs = getComputedStyle(box);
      const avail = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - 4;
      /* at least 36px: anything smaller is unreadable; hours that don't fit scroll inside the timeline */
      const fitted = GD.fitHourHeight(avail, GD.DAY_END - GD.DAY_START, 36, 130);
      if (fitted) hh = fitted;
      S.fitBoxH = box.clientHeight;   /* what refit() compares against */
    }
    $("tl").style.setProperty("--hour-h", hh + "px");
    let html = "";
    for (let h = GD.DAY_START; h < GD.DAY_END; h++) {
      html += '<div class="hour"><span class="hl">' + GD.pad(h) + ':00</span><button class="slot" data-h="' + h + '" aria-label="' + GD.pad(h) + ':00 için blok ekle"></button></div>';
    }
    const blocks = App.currentBlocks();
    const nowD = new Date(), nowMin = nowD.getHours() * 60 + nowD.getMinutes();
    const links = GD.linkKeyTasks(blocks, App.allTasks(), S.sel, App.keyKinds());
    let bh = "";
    GD.lanes(blocks).forEach((b) => {
      const kd = App.keyDeco(links.byBlock[b.id]);
      const top = (Math.max(b.s, GD.DAY_START * 60) - GD.DAY_START * 60) / 60 * hh;
      const hgt = Math.max((Math.min(b.e, GD.DAY_END * 60) - Math.max(b.s, GD.DAY_START * 60)) / 60 * hh - 3, 20);
      const wdt = 100 / b._lanes, left = b._lane * wdt;
      const live = S.sel === S.TODAY && b.s <= nowMin && nowMin < b.e;
      const loc = b.loc ? '<span class="loc">' + esc(b.loc) + "</span>" : "";
      bh += '<button class="blk c-' + App.catOf(b.c).color + (hgt < 50 ? " short" : "") + (hgt < 28 ? " tiny" : "") + (live ? " now" : "") + kd.cls + '" data-blk="' + esc(b.id) + '" data-rec="' + (b.rec ? 1 : 0) + '" ' +
        'style="top:' + top + "px;height:" + hgt + "px;left:calc(" + left + "% + 2px);width:calc(" + wdt + '% - 6px)" title="' + esc(b.t) + " · " + GD.fmtMin(b.s) + "–" + GD.fmtMin(b.e) + (b.loc ? " · " + esc(b.loc) : "") + (b.rec ? " · her hafta" : "") + esc(kd.tip) + '">' + kd.html +
        (live ? '<span class="bprog" style="width:' + Math.round((nowMin - b.s) / (b.e - b.s) * 100) + '%"></span>' : "") +
        (hgt >= 40 ? iconSvg(App.catOf(b.c).name) : "") +
        '<span class="bt">' + esc(b.t) + (b.rec ? '<span class="rec">↻</span>' : "") + "</span>" +
        '<span class="bh">' + GD.fmtMin(b.s) + "–" + GD.fmtMin(b.e) + (hgt >= 66 ? '<span class="bd">' + GD.durText(b.e - b.s) + "</span>" : "") + loc + "</span>" +
        '<span class="rsz" aria-hidden="true"></span></button>';
    });
    if (S.sel === S.TODAY) {
      const now = new Date(), nm = now.getHours() * 60 + now.getMinutes();
      if (nm >= GD.DAY_START * 60 && nm <= GD.DAY_END * 60) bh += '<div class="nowline" style="top:' + ((nm - GD.DAY_START * 60) / 60 * hh) + 'px;left:0"><span class="nl-t">' + GD.fmtMin(nm) + "</span></div>";
    }
    $("tl").innerHTML = html + '<div class="blocks">' + bh + "</div>";
    S.dayHH = hh;
    const box = $("tl").parentElement;
    if (S.view === "day" && S.tlScrolledFor !== S.sel && box.scrollHeight > box.clientHeight + 4) {
      S.tlScrolledFor = S.sel;
      const nowM = new Date().getHours() * 60 + new Date().getMinutes();
      const target = S.sel === S.TODAY ? nowM - 60 : (blocks.length ? blocks[0].s - 30 : 8 * 60);
      box.scrollTop = Math.max(0, (target - GD.DAY_START * 60) / 60 * hh);
    }
    $("blkCount").textContent = blocks.length ? blocks.length + " blok · " + GD.durText(GD.plannedMinutes(blocks)) : "";
    renderNextBar();

  }

  /* The hour height is measured from the room the timeline has, and that room also changes without a window resize
     (the strip above it appears once data arrives, the browser zoom changes). refit() draws the timeline again when
     the room differs from what the last drawing measured. Called from a ResizeObserver, after the strip changes and
     on a slow timer (a hidden tab gets no observer callbacks). */
  let refitT = null;
  function refit() {
    clearTimeout(refitT);
    refitT = setTimeout(() => {
      if (S.view !== "day" || !App.isFit() || S.drag || App.modalOpen()) return;
      const box = $("tl").parentElement;
      if (Math.abs(box.clientHeight - (S.fitBoxH || 0)) >= 3) renderTL();
    }, 50);
  }

  /* "Şimdi / Sıradaki" strip above today's timeline */
  function renderNextBar() {
    const el = $("nextBar");
    if (S.view !== "day" || S.sel !== S.TODAY) { el.hidden = true; refit(); return; }
    const blocks = App.currentBlocks();
    const n = GD.nextUp({ now: new Date(), today: S.TODAY, blocks: blocks, tasks: App.allTasks(), keyKinds: App.keyKinds() });
    const where = (b) => (b.loc ? " · " + esc(b.loc) : "");
    let main;
    if (n.current) main = '<span class="nb-dot" aria-hidden="true"></span><b>Şimdi</b> ' + esc(n.current.t) + ' <span class="nb-sub">' + GD.fmtMin(n.current.s) + "–" + GD.fmtMin(n.current.e) + where(n.current) + " · " + GD.durText(n.minsLeft) + " kaldı</span>";
    else if (n.next) main = "<b>Sıradaki</b> " + esc(n.next.t) + ' <span class="nb-sub">' + GD.fmtMin(n.next.s) + where(n.next) + " · " + GD.durText(n.minsUntil) + " sonra</span>";
    else main = blocks.length ? "<b>Bugünkü bloklar bitti</b>" : "";
    let side = "";
    if (n.open + n.done) side += '<span class="nb-chip">görev <b>' + n.done + "/" + (n.open + n.done) + "</b></span>";
    if (n.key) side += '<span class="nb-chip"><span class="pill k c-' + App.keyColor(n.key.t) + '">' + esc(App.keyName(n.key.t)) + "</span> " + esc(n.key.t.title) + " · " + (n.key.days === 0 ? "bugün" : n.key.days === 1 ? "yarın" : n.key.days + " gün sonra") + "</span>";
    if (!main && !side) { el.hidden = true; refit(); return; }
    el.innerHTML = (main ? '<div class="nb-main">' + main + "</div>" : "") + (side ? '<div class="nb-side">' + side + "</div>" : "");
    el.hidden = false;
    refit();
  }

  function renderFreeHint() {
    const blocks = App.currentBlocks();
    let hint = "";
    if (S.sel >= S.TODAY) {
      /* the whole chosen day range counts (Ayarlar → Saat çizelgesi); on today only what is still ahead */
      const n = new Date();
      const best = GD.bestFreeSlot(blocks, GD.DAY_START, GD.DAY_END, S.sel === S.TODAY ? n.getHours() * 60 + n.getMinutes() : null, 60);
      if (best) hint = "en uzun boş aralık <b>" + GD.fmtMin(best.s) + "–" + GD.fmtMin(best.e) + "</b> (" + GD.durText(best.e - best.s) + ")";
      /* the day's load: estimated minutes of its open tasks against the free time left */
      const load = GD.dayLoad(GD.visibleTasks(App.allTasks(), S.sel, S.TODAY).map((x) => x.t), blocks, GD.DAY_START, GD.DAY_END, S.sel === S.TODAY ? n.getHours() * 60 + n.getMinutes() : null);
      if (load.count) hint += (hint ? " · " : "") + '<span class="load' + (load.over ? " over" : "") + '">görevler <b>' + GD.durText(load.est) + "</b> / boş " + GD.durText(load.free) + (load.over ? " · sığmıyor" : "") + "</span>";
    }
    $("freeHint").innerHTML = hint;
    $("freeHint").hidden = !hint;
  }

  function keyRow(t) {
    const d = GD.parseKey(t.date), diff = GD.diffDays(S.TODAY, t.date);
    const right = t.done ? "tamamlandı" : GD.untilText(S.TODAY, t.date);
    return '<li' + (t.done ? ' class="done"' : "") + '><button data-go="' + t.date + '"><span class="ud"><b>' + d.getDate() + " " + GD.AY[d.getMonth()].slice(0, 3) + "</b>" + GD.GUNK[d.getDay()] + "</span>" +
      '<span class="ut"><span class="pill k c-' + App.keyColor(t) + '">' + esc(App.keyName(t)) + '</span><span class="utt">' + esc(t.title) + "</span></span>" +
      '<span class="ul' + (!t.done && diff >= 0 && diff <= 2 ? " soon" : "") + '">' + right + "</span></button></li>";
  }
  function renderUpcoming() {
    const list = GD.upcoming(App.allTasks(), S.TODAY, S.cfg.upcomingDays, App.keyKinds());
    $("upcPanel").hidden = !list.length;
    $("upcDays").textContent = S.cfg.upcomingDays + " gün";
    $("upcList").innerHTML = list.map(keyRow).join("");
  }

  /* ---------- day document ---------- */
  /* Writes only what changed since the day was last read (GD.dayDiff): two devices editing the same day, one of them
     offline, keep both changes. When the day was never read here, the whole document is written as before. */
  function saveDay(k, doc) {
    const base = S.dayRaw[k];
    if (base === undefined || !S.store.patchDoc) {
      const blocks = (doc.blocks || []).map(GD.canonBlock);
      return App.w(App.sent(S.store.set("days", k, { date: k, blocks: blocks, note: doc.note || "", skip: doc.skip || [] })));
    }
    const patch = GD.dayDiff(k, base, doc);
    if (!patch) return Promise.resolve();
    S.dayRaw[k] = GDStore.applyPatch(base, patch);   /* what it is about to be, until the store reports back */
    return App.w(App.sent(S.store.patchDoc("days", k, patch)));
  }
  function subDay() {
    if (S.unsubDay) { S.unsubDay(); S.unsubDay = null; }
    if (!S.store) return;
    const k = S.sel;
    S.dayLoaded = false;
    S.unsubDay = S.store.watchDoc("days", k, (d) => {
      S.dayRaw[k] = d || null;
      if (k !== S.sel) return;
      S.dayDoc = {
        /* known fields only (v1 also saved the overlap fields _lane/_lanes); one copy per block id */
        blocks: d && Array.isArray(d.blocks) ? GD.dedupeBlocks(d.blocks).map((b) => ({ id: b.id, s: b.s, e: b.e, t: b.t, c: b.c, loc: b.loc || "" })) : [],
        note: d && typeof d.note === "string" ? d.note : "",
        skip: d && Array.isArray(d.skip) ? d.skip : []
      };
      S.dayLoaded = true;
      if (S.pendingNote && S.pendingNote.k === k) {
        if (S.pendingNote.blind) {   /* written before the day arrived: put it under the note that was already there */
          S.pendingNote = { k: k, text: joinNote(S.dayDoc.note, S.pendingNote.text) };
          $("note").value = S.pendingNote.text;
          clearTimeout(S.noteTimer); S.noteTimer = setTimeout(flushNote, 800);
        }
        S.dayDoc.note = S.pendingNote.text;
      }
      renderHead(); renderTL(); App.renderNote();
      if (S.pendingOpen && S.pendingOpen.k === k) { const po = S.pendingOpen; S.pendingOpen = null; openBlockModal(po.opt); }
    }, App.onErr);
  }
  const joinNote = (stored, typed) => (!typed.trim() ? stored : !stored || !stored.trim() ? typed : stored + "\n" + typed);
  /* leaving: the day (or the app) is about to be left, so a note whose day has not arrived yet cannot wait for it */
  function flushNote(leaving) {
    clearTimeout(S.noteTimer);
    if (!S.pendingNote || !S.store || !S.writable) return;
    const p = S.pendingNote;
    if (p.blind) {
      if (leaving !== true) return;   /* watchDoc picks it up when the day arrives */
      S.pendingNote = null;
      mutateDay(p.k, (doc) => { doc.note = joinNote(doc.note, p.text); }).catch(App.onErr);
      return;
    }
    S.pendingNote = null;
    S.dayDoc.note = p.text;
    saveDay(p.k, S.dayDoc).then(() => {
      const n = new Date();
      $("noteSaved").textContent = "kaydedildi " + GD.pad(n.getHours()) + ":" + GD.pad(n.getMinutes());
    });
  }

  function go(k) {
    if (!GD.isKey(k)) return;
    flushNote(true);
    S.sel = k;
    S.dayDoc = { blocks: [], note: "", skip: [] };
    $("tDate").value = k;
    $("noteSaved").textContent = "";
    App.subRange();
    App.renderAll();
    subDay();
  }

  /* ---------- bloklar ---------- */
  function addBlockQuick() {
    const t = $("bTitle").value.trim(), s = GD.toMin($("bStart").value), e = GD.toMin($("bEnd").value);
    if (!t) { $("bTitle").focus(); return; }
    const err = GD.blockError(s, e, t);
    if (err) { App.banner(err); return; }
    if (!App.guardDay()) return;
    S.dayDoc.blocks = S.dayDoc.blocks.concat([{ id: uid(), s: s, e: e, t: t, c: $("bCat").value }]);
    saveDay(S.sel, S.dayDoc);
    renderHead(); renderTL();
    $("bTitle").value = "";
    $("bStart").value = GD.fmtMin(Math.min(e, 23 * 60));
    $("bEnd").value = GD.fmtMin(Math.min(e + 60, 24 * 60 - 1));
  }

  function openBlockModal(opt) {
    /* opt: {id, rec} to edit or {s, e, repeat} for a new one */
    let b = null, r = null;
    if (opt.id) {
      if (opt.rec) r = S.recurring.find((x) => x.id === opt.id);
      else b = S.dayDoc.blocks.find((x) => x.id === opt.id);
      if (!r && !b) return;
    }
    const src = r || b || { t: "", s: opt.s, e: opt.e, c: $("bCat").value };
    const editing = !!(r || b);
    const isRec = !!r;
    const dows = r ? r.dow : [GD.isoDow(S.sel)];
    const body =
      '<label class="field"><span>Başlık</span><input type="text" id="mT" maxlength="80" value="' + esc(src.t) + '" placeholder="ör. Matematik dersi" autocomplete="off"></label>' +
      '<div class="row"><label class="field"><span>Başlangıç</span><input type="time" id="mS" step="300" value="' + GD.fmtMin(src.s) + '"></label>' +
      '<label class="field"><span>Bitiş</span><input type="time" id="mE" step="300" value="' + GD.fmtMin(Math.min(src.e, 24 * 60 - 1)) + '"></label>' +
      '<label class="field"><span>Tür</span><select id="mC">' + App.catOptions(src.c) + "</select></label></div>" +
      '<label class="field"><span>Yer / not</span><input type="text" id="mL" maxlength="60" value="' + esc(src.loc || "") + '" placeholder="ör. MM-101, Kütüphane 2. kat" autocomplete="off"></label>' +
      (isRec ? '<label class="check"><input type="checkbox" id="mOnce"> ' + onceLabel(r, S.sel) + "</label>" : '<label class="check"><input type="checkbox" id="mRep"' + (opt.repeat ? " checked" : "") + "> Her hafta tekrarla</label>") +
      '<div id="mDowWrap"' + (isRec || opt.repeat ? "" : " hidden") + '><div class="field"><span>Günler</span><div class="chips">' + App.dowChips(dows) + "</div></div></div>" +
      (editing ? keySection(src) : "") +
      (isRec ? '<p class="info" id="mRecInfo"></p>' : "");
    let footer = '<button type="submit" class="btn">' + (editing ? "Kaydet" : "Ekle") + "</button><span class=\"sp\"></span>";
    if (editing) footer += '<button type="button" class="btn-ghost" id="mFocus" title="Bu blok için odak sayacını başlat">▶ Odak</button>';
    if (b) footer += '<button type="button" class="btn-danger" id="mDel">Sil</button>';
    if (r) footer += '<button type="button" class="btn-ghost" id="mSkip" title="Sadece bu gün gösterme">Bu gün yok</button><button type="button" class="btn-danger" id="mEnd">Bu günden itibaren kaldır</button>';

    App.openModal(editing ? (isRec ? "Haftalık bloğu düzenle" : "Bloğu düzenle") : "Yeni blok", body, footer, () => {
      const t = $("mT").value.trim(), s = GD.toMin($("mS").value), e = GD.toMin($("mE").value === "23:59" ? "24:00" : $("mE").value), c = $("mC").value, loc = $("mL").value.trim();
      const err = GD.blockError(s, e, t);
      if (err) { App.mErr(err); return; }
      const rep = isRec || ($("mRep") && $("mRep").checked);
      const dow = App.pickedDows();
      if (rep && !dow.length) { App.mErr("En az bir gün seç."); return; }
      if (!App.guardDay()) return;
      if (r && $("mOnce").checked) {
        const same = t === r.t && s === r.s && e === r.e && c === r.c && loc === (r.loc || "");
        App.closeModal();
        if (!same) changeOnce(r, S.sel, S.sel, { s: s, e: e, t: t, c: c, loc: loc });
        return;
      }
      if (r) {
        App.w(S.store.update("recurring", r.id, { t: t, s: s, e: e, c: c, loc: loc, dow: dow }));
      } else if (rep) {
        App.w(S.store.set("recurring", uid(), { t: t, s: s, e: e, c: c, loc: loc, dow: dow, from: GD.weekStart(S.sel), until: null, createdAt: Date.now() }));
        if (b) { S.dayDoc.blocks = S.dayDoc.blocks.filter((x) => x.id !== b.id); saveDay(S.sel, S.dayDoc); }
        App.toast("Haftalık blok eklendi: " + dow.map((d) => GD.ISO_KISA[d]).join(", "));
      } else if (b) {
        S.dayDoc.blocks = S.dayDoc.blocks.map((x) => x.id === b.id ? Object.assign({}, x, { t: t, s: s, e: e, c: c, loc: loc }) : x);
        saveDay(S.sel, S.dayDoc);
      } else {
        S.dayDoc.blocks = S.dayDoc.blocks.concat([{ id: uid(), s: s, e: e, t: t, c: c, loc: loc }]);
        saveDay(S.sel, S.dayDoc);
      }
      App.closeModal(); renderHead(); renderTL();
    });

    const once = $("mOnce");
    if (once) {
      const show = () => {
        $("mDowWrap").hidden = once.checked;
        $("mRecInfo").textContent = once.checked
          ? "Yalnız " + fmtLong(S.sel) + " değişir, dersin geri kalanı aynı kalır."
          : "Haftalık blok. Kaydettiğin değişiklik tüm haftalara uygulanır" + (r.from ? " (" + fmtShort(r.from) + "'den beri)" : "") + ".";
      };
      once.onchange = show; show();
    }
    const rep = $("mRep");
    if (rep) rep.onchange = () => { $("mDowWrap").hidden = !rep.checked; };
    if ($("mFocus")) $("mFocus").onclick = () => { App.closeModal(); App.startFocus({ title: src.t, cat: src.c }); };
    $("modal").querySelectorAll("[data-addkey]").forEach((btn) => {
      btn.onclick = () => {
        if (!App.guard()) return;
        const kind = App.kindOf(btn.dataset.addkey), id = uid(), typed = $("mKT") ? $("mKT").value.trim() : "";
        const title = typed || (src.t + " " + kind.name);
        App.w(S.store.set("tasks", id, { title: title, cat: src.c, kind: kind.id, date: S.sel, blk: src.id, done: false, createdAt: Date.now() }));
        App.closeModal();
        App.toast(fmtShort(S.sel) + " · " + src.t + ": " + kind.name + " eklendi", () => App.w(S.store.del("tasks", id)));
      };
    });
    if ($("mKT")) $("mKT").addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault(); e.stopPropagation();
      if (!$("mKT").value.trim()) return;
      const nb = $("modal").querySelector('[data-addkey="normal"]');
      if (nb) nb.click();
    });
    $("modal").querySelectorAll("[data-unlink]").forEach((btn) => {
      btn.onclick = () => { App.closeModal(); App.delTask(btn.dataset.unlink); };
    });
    if (b) App.armed($("mDel"), () => {
      if (!App.guardDay()) return;
      S.dayDoc.blocks = S.dayDoc.blocks.filter((x) => x.id !== b.id);
      saveDay(S.sel, S.dayDoc); App.closeModal(); renderHead(); renderTL();
      const k = S.sel;
      App.toast("Blok silindi", () => mutateDay(k, (doc) => { if (!doc.blocks.some((x) => x.id === b.id)) doc.blocks.push(b); }).catch(App.onErr));
    });
    if (r) {
      $("mSkip").onclick = () => {
        if (!App.guardDay()) return;
        S.dayDoc.skip = (S.dayDoc.skip || []).concat([r.id]);
        saveDay(S.sel, S.dayDoc); App.closeModal(); renderHead(); renderTL();
        const k = S.sel;
        App.toast("Bu gün için kaldırıldı", () => mutateDay(k, (doc) => { doc.skip = doc.skip.filter((x) => x !== r.id); }).catch(App.onErr));
      };
      App.armed($("mEnd"), () => {
        if (!App.guard()) return;
        const snapshot = Object.assign({}, r); delete snapshot.id;
        if (!r.from || r.from >= S.sel) App.w(S.store.del("recurring", r.id));
        else App.w(S.store.update("recurring", r.id, { until: GD.addDays(S.sel, -1) }));
        App.closeModal();
        App.toast("Haftalık blok kaldırıldı (geçmiş günler duruyor)", () => App.w(S.store.set("recurring", r.id, snapshot)));
      });
    }
  }
  /* in the block dialog: what's on in this class that day (quiz, exam…) */
  function keySection(src) {
    const linked = GD.linkKeyTasks(App.currentBlocks(), App.allTasks(), S.sel, App.keyKinds()).byBlock[src.id] || [];
    const kinds = S.cfg.kinds.filter((k) => k.key).concat(S.cfg.kinds.filter((k) => !k.key));
    return '<div class="field"><span>Bu derste / blokta · ' + fmtShort(S.sel) + '</span>' +
      '<input type="text" id="mKT" maxlength="140" placeholder="Bu bloğa görev ekle, ör. slaytları getir (Enter)" autocomplete="off">' +
      '<div class="keyrow">' +
      linked.map((t) => '<span class="pill k c-' + App.keyColor(t) + '">' + esc(App.keyName(t)) + ": " + esc(t.title) +
        '<button type="button" data-unlink="' + esc(t.id) + '" title="Sil" aria-label="Sil">×</button></span>').join("") +
      kinds.map((k) => '<button type="button" class="kchip c-' + k.color + '" data-addkey="' + esc(k.id) + '">+ ' + esc(k.name) + "</button>").join("") +
      "</div></div>";
  }
  function fmtShort(k) { const d = GD.parseKey(k); return d.getDate() + " " + GD.AY[d.getMonth()]; }

  /* The stored document of a day that is not the open one. The week / month list is used only while it is live
     (S.rangeKey); after going back to the day view it goes stale. Offline, a day this device has never seen cannot be
     read: it is taken as "exists, content unknown", so that only additions are sent and merged on the server. */
  async function readDay(k) {
    let base;
    if (S.rangeKey && S.rangeDays[k]) base = S.rangeDays[k];
    else {
      try { base = await S.store.getDoc("days", k); }
      catch (e) { if (S.store.mode !== "firebase" || !e || e.code !== "unavailable") throw e; base = { date: k }; }
    }
    S.dayRaw[k] = base || null;
    return base || null;
  }
  /* all blocks of a day (one-off + weekly), reading them if needed */
  async function blocksOn(k) {
    if (k === S.sel && S.dayLoaded) return App.currentBlocks();
    return GD.blocksForDay(S.store ? await readDay(k) : null, S.recurring, k);
  }
  /* ---------- change a day's blocks (reads it first if not loaded) ---------- */
  async function mutateDay(k, fn) {
    const base = k === S.sel && S.dayLoaded ? S.dayDoc : await readDay(k);
    const doc = {
      blocks: GD.dedupeBlocks((base && base.blocks) || []).map((b) => ({ id: b.id, s: b.s, e: b.e, t: b.t, c: b.c, loc: b.loc || "" })),
      note: base && typeof base.note === "string" ? base.note : "",
      skip: base && Array.isArray(base.skip) ? base.skip.slice() : []
    };
    fn(doc);
    if (k === S.sel) {
      if (S.pendingNote && S.pendingNote.k === k && !S.pendingNote.blind) doc.note = S.pendingNote.text;
      S.dayDoc = doc; renderHead(); renderTL();
    }
    return saveDay(k, doc);
  }
  /* ---------- change one occurrence of a weekly block ----------
     The day `k` skips the series and the day `nk` (the same one, or another one it was dragged to) gets a block of its
     own; the series is not touched. The id is made from the series and the day, so two devices doing this give one block. */
  function changeOnce(r, k, nk, f) {
    const nb = { id: r.id + "-" + k, s: f.s, e: f.e, t: f.t, c: f.c, loc: f.loc || "" };
    const put = (doc) => { doc.blocks = doc.blocks.filter((x) => x.id !== nb.id).concat([nb]); };
    const drop = (doc) => { doc.blocks = doc.blocks.filter((x) => x.id !== nb.id); };
    const skip = (doc) => { if (doc.skip.indexOf(r.id) < 0) doc.skip.push(r.id); };
    const back = (doc) => { doc.skip = doc.skip.filter((x) => x !== r.id); };
    /* tasks tied to the block by hand stay tied to it (on another day they cannot be: the task has its own date) */
    const tied = nk === k ? S.tasks.filter((t) => t.date === k && t.blk === r.id).map((t) => t.id) : [];
    const tie = (to) => tied.forEach((id) => App.w(S.store.update("tasks", id, { blk: to })));
    const fail = (e) => { App.onErr(e); App.renderAll(); };
    /* two days: first add, then hide the old one; a failure in between leaves a copy, never a loss */
    (nk === k ? mutateDay(k, (doc) => { put(doc); skip(doc); }) : mutateDay(nk, put).then(() => mutateDay(k, skip))).catch(fail);
    tie(nb.id);
    App.toast((nk === k ? "Yalnız " + fmtShort(k) + " değişti: " : "Yalnız bu ders → " + fmtDayShort(nk) + " ") + GD.fmtMin(nb.s) + "–" + GD.fmtMin(nb.e), () => {
      (nk === k ? mutateDay(k, (doc) => { drop(doc); back(doc); }) : mutateDay(k, back).then(() => mutateDay(nk, drop))).catch(fail);
      tie(r.id);
    });
  }
  /* a series on several days a week: "this week" would be unclear, name the day */
  const onceLabel = (r, k) => (r.dow.length > 1 ? "Sadece " + fmtShort(k) : "Sadece bu hafta");
  const fmtLong = (k) => fmtShort(k) + " " + GD.GUN[GD.parseKey(k).getDay()];
  const fmtDayShort = (k) => {
    if (k === S.TODAY) return "bugün";
    if (k === GD.addDays(S.TODAY, 1)) return "yarın";
    const d = GD.parseKey(k); return d.getDate() + " " + GD.AY[d.getMonth()].slice(0, 3) + " " + GD.GUNK[d.getDay()];
  };

  /* shared with the other app-*.js files */
  Object.assign(App, {
    refit,
    renderNextBar,
    renderHead,
    renderWeek,
    renderTL,
    renderFreeHint,
    keyRow,
    renderUpcoming,
    subDay,
    flushNote,
    go,
    addBlockQuick,
    openBlockModal,
    fmtShort,
    blocksOn,
    mutateDay,
    changeOnce,
    onceLabel,
    fmtLong,
    fmtDayShort
  });
})();
