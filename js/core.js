/* Planner — core logic.
   Independent of the UI and storage; window.GD in the browser, require("./core.js") in Node. */
(function (root) {
  "use strict";

  var GUN = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
  var GUNK = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
  var AY = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
  /* ISO weekday: 1 = Monday … 7 = Sunday */
  var ISO_KISA = { 1: "Pzt", 2: "Sal", 3: "Çar", 4: "Per", 5: "Cum", 6: "Cmt", 7: "Paz" };
  var CATS = ["ders", "is", "kisisel"];
  var CATNAME = { ders: "Ders", is: "Kulüp / İş", kisisel: "Kişisel" };
  var KINDS = ["normal", "teslim", "sinav"];
  var KINDNAME = { normal: "Görev", teslim: "Teslim", sinav: "Sınav" };
  var DAY_START = 6, DAY_END = 24; // changed from settings via setDayRange

  /* ---------- tarih ---------- */
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function key(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function isKey(k) { return typeof k === "string" && /^\d{4}-\d{2}-\d{2}$/.test(k); }
  function parseKey(k) { var p = k.split("-"); return new Date(+p[0], +p[1] - 1, +p[2], 12); } // noon: guards against DST shifts
  function addDays(k, n) { var d = parseKey(k); d.setDate(d.getDate() + n); return key(d); }
  function isoDow(k) { return ((parseKey(k).getDay() + 6) % 7) + 1; }
  function weekStart(k) { return addDays(k, -(isoDow(k) - 1)); }
  function diffDays(a, b) { return Math.round((parseKey(b) - parseKey(a)) / 86400000); } // b - a
  function weekDays(k) { var ws = weekStart(k), out = []; for (var i = 0; i < 7; i++) out.push(addDays(ws, i)); return out; }
  function monthStart(k) { return k.slice(0, 8) + "01"; }
  function daysInMonth(y, m0) { return new Date(y, m0 + 1, 0).getDate(); }
  /* n months forward/back; if the day doesn't exist in the target month it is clamped (Jan 31 + 1 month = Feb 28/29) */
  function addMonths(k, n) {
    var p = k.split("-"), y = +p[0], m = +p[1] - 1 + n, d = +p[2];
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    return y + "-" + pad(m + 1) + "-" + pad(Math.min(d, daysInMonth(y, m)));
  }
  /* Month calendar: 6 weeks (42 days) starting on the Monday of the week that contains the 1st */
  function monthGrid(k) {
    var start = weekStart(monthStart(k)), out = [];
    for (var i = 0; i < 42; i++) out.push(addDays(start, i));
    return out;
  }
  /* ISO 8601 week number */
  function isoWeek(k) {
    var thu = addDays(k, 4 - isoDow(k));          // Thursday of the week
    var jan1 = thu.slice(0, 4) + "-01-01";
    return Math.floor(diffDays(jan1, thu) / 7) + 1;
  }
  /* "12–18 Ekim" · "28 Eylül – 4 Ekim" · "29 Aralık 2026 – 4 Ocak 2027" */
  function weekLabel(k) {
    var a = parseKey(weekStart(k)), b = parseKey(addDays(weekStart(k), 6));
    if (a.getFullYear() !== b.getFullYear()) return a.getDate() + " " + AY[a.getMonth()] + " " + a.getFullYear() + " – " + b.getDate() + " " + AY[b.getMonth()] + " " + b.getFullYear();
    if (a.getMonth() !== b.getMonth()) return a.getDate() + " " + AY[a.getMonth()] + " – " + b.getDate() + " " + AY[b.getMonth()];
    return a.getDate() + "–" + b.getDate() + " " + AY[a.getMonth()];
  }

  /* ---------- saat ---------- */
  function toMin(t) {
    if (typeof t !== "string" || !/^\d{1,2}:\d{2}$/.test(t)) return null;
    var p = t.split(":"), h = +p[0], m = +p[1];
    if (h > 24 || m > 59 || (h === 24 && m > 0)) return null;
    return h * 60 + m;
  }
  function fmtMin(m) { return pad(Math.floor(m / 60)) + ":" + pad(m % 60); }
  function durText(min) {
    var h = Math.floor(min / 60), m = min % 60;
    if (!h) return m + " dk";
    return m ? h + " sa " + m + " dk" : h + " sa";
  }

  /* block validation: error message or null */
  function blockError(s, e, t) {
    if (!t || !String(t).trim()) return "Başlık yaz.";
    if (s == null || e == null) return "Saatleri SS:DD biçiminde gir.";
    if (e <= s) return "Bitiş saati başlangıçtan sonra olmalı.";
    if (s < DAY_START * 60) return "Çizelge " + pad(DAY_START) + ":00'da başlıyor.";
    if (e > DAY_END * 60) return "Bitiş en geç " + pad(DAY_END) + ":00 olabilir.";
    return null;
  }

  /* ---------- timeline ---------- */
  /* Is a recurring class/block series active on this day? r = {dow:[1..7], from, until|null} */
  function recurringOn(r, k) {
    if (!r || !Array.isArray(r.dow) || r.dow.indexOf(isoDow(k)) < 0) return false;
    if (r.from && k < r.from) return false;
    if (r.until && k > r.until) return false;
    return true;
  }

  /* All blocks of a day: one-off blocks + recurring ones (minus those skipped in the day document) */
  function blocksForDay(dayDoc, recurring, k) {
    var out = [];
    var skip = (dayDoc && Array.isArray(dayDoc.skip)) ? dayDoc.skip : [];
    dedupeBlocks((dayDoc && dayDoc.blocks) || []).forEach(function (b) {
      if (typeof b.s === "number" && typeof b.e === "number") out.push(Object.assign({}, b, { rec: false }));
    });
    (recurring || []).forEach(function (r) {
      if (skip.indexOf(r.id) >= 0 || !recurringOn(r, k)) return;
      out.push({ id: r.id, s: r.s, e: r.e, t: r.t, c: r.c, loc: r.loc || "", rec: true });
    });
    return out.sort(function (a, b) { return a.s - b.s || a.e - b.e; });
  }

  /* ---------- day documents: write the change, not the whole document ----------
     A day document is {date, blocks: [{id, s, e, t, c, loc?}], note, skip: [series ids]}. Writing it whole means the
     last device to write wins: a block added on the phone offline was lost when the computer had added another one.
     dayDiff compares what was last read (raw, as stored) with the new state and returns only the change; blocks and
     skip become "remove these exact entries / add these" (Firestore arrayRemove / arrayUnion, which merge on the
     server), the note is written only when it changed (a day not known here may still have one on the
     server, so an empty note is never sent for it). GDStore.applyPatch does the same merge in plain JS (local store,
     claude.ai database, tests). A block edited on two devices at once can end up twice: dedupeBlocks keeps one. */
  function canonBlock(b) {
    var o = { id: b.id, s: b.s, e: b.e, t: b.t, c: b.c };
    if (b.loc) o.loc = b.loc;
    return o;
  }
  /* deep equality that ignores key order (Firestore compares maps by value) */
  function stableJson(v) {
    if (Array.isArray(v)) return "[" + v.map(stableJson).join(",") + "]";
    if (v && typeof v === "object") return "{" + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ":" + stableJson(v[k]); }).join(",") + "}";
    return JSON.stringify(v);
  }
  /* entries of `raw` that have no equal in `next` (each `next` entry matches one raw entry) → remove;
     entries of `next` without an equal in `raw` → add */
  function arrayDiff(raw, next) {
    var left = raw.map(stableJson), used = raw.map(function () { return false; }), add = [];
    next.forEach(function (x) {
      var j = -1, sx = stableJson(x);
      for (var i = 0; i < left.length; i++) { if (!used[i] && left[i] === sx) { j = i; break; } }
      if (j >= 0) used[j] = true; else add.push(x);
    });
    return { remove: raw.filter(function (x, i) { return !used[i]; }), add: add };
  }
  /* base: the stored document as last read (null: it does not exist). next: {blocks, note, skip}.
     → null when nothing changed, else {date, note?, arrays: {blocks?: {remove, add}, skip?: {remove, add}}} */
  function dayDiff(k, base, next) {
    var b = base || {}, out = { date: k, arrays: {} }, changed = !base || b.date !== k;
    var bl = arrayDiff(Array.isArray(b.blocks) ? b.blocks : [], (next.blocks || []).map(canonBlock));
    if (bl.remove.length || bl.add.length) { out.arrays.blocks = bl; changed = true; }
    var sk = arrayDiff(Array.isArray(b.skip) ? b.skip : [], (next.skip || []).filter(function (x, i, a) { return a.indexOf(x) === i; }));
    if (sk.remove.length || sk.add.length) { out.arrays.skip = sk; changed = true; }
    var note = next.note || "";
    if (note !== (typeof b.note === "string" ? b.note : "")) { out.note = note; changed = true; }
    return changed ? out : null;
  }
  /* one block per id: the last copy wins (an edit is appended after the old copy is removed) */
  function dedupeBlocks(blocks) {
    var seen = {}, out = [];
    for (var i = (blocks || []).length - 1; i >= 0; i--) { var b = blocks[i]; if (b && !seen[b.id]) { seen[b.id] = true; out.unshift(b); } }
    return out;
  }

  /* Spreads overlapping blocks into side-by-side lanes; adds _lane and _lanes to each block. */
  function lanes(blocks) {
    var sorted = blocks.map(function (b) { return Object.assign({}, b); })
      .sort(function (a, b) { return a.s - b.s || a.e - b.e; });
    var out = [], cluster = [], clusterEnd = -1;
    function flush() {
      if (!cluster.length) return;
      var ends = [];
      cluster.forEach(function (b) {
        var i = 0;
        while (i < ends.length && ends[i] > b.s) i++;
        if (i === ends.length) ends.push(b.e); else ends[i] = b.e;
        b._lane = i;
      });
      cluster.forEach(function (b) { b._lanes = ends.length; out.push(b); });
      cluster = []; clusterEnd = -1;
    }
    sorted.forEach(function (b) {
      if (cluster.length && b.s >= clusterEnd) flush();
      cluster.push(b); clusterEnd = Math.max(clusterEnd, b.e);
    });
    flush();
    return out;
  }

  /* Find unplanned gaps (e.g. for studying) longer than min minutes */
  function freeSlots(blocks, from, to, min) {
    var busy = blocks.map(function (b) { return [Math.max(b.s, from), Math.min(b.e, to)]; })
      .filter(function (x) { return x[1] > x[0]; })
      .sort(function (a, b) { return a[0] - b[0]; });
    var out = [], cur = from;
    busy.forEach(function (x) {
      if (x[0] - cur >= min) out.push({ s: cur, e: x[0] });
      cur = Math.max(cur, x[1]);
    });
    if (to - cur >= min) out.push({ s: cur, e: to });
    return out;
  }

  /* The longest free gap (>= min minutes) of a day, inside the chosen day range [dayStart, dayEnd] (hours).
     nowMin (minutes since midnight) is given for today: nothing earlier than now (rounded up to 15 min) counts. */
  function freeFrom(dayStart, nowMin) { var from = dayStart * 60; return nowMin != null ? Math.max(from, Math.ceil(nowMin / 15) * 15) : from; }
  function bestFreeSlot(blocks, dayStart, dayEnd, nowMin, min) {
    var from = freeFrom(dayStart, nowMin);
    var slots = freeSlots(blocks, from, dayEnd * 60, min == null ? 60 : min);
    return slots.reduce(function (best, x) { return !best || x.e - x.s > best.e - best.s ? x : best; }, null);
  }

  /* The earliest free gap that fits `len` minutes (same day range and "now" rule as bestFreeSlot) → {s, e: s + len} or null */
  function firstFreeSlot(blocks, dayStart, dayEnd, nowMin, len) {
    if (!(len > 0)) return null;
    var slot = freeSlots(blocks, freeFrom(dayStart, nowMin), dayEnd * 60, len)[0];
    return slot ? { s: slot.s, e: slot.s + len } : null;
  }
  /* Duration estimates a task can carry (minutes) */
  var EST_MINUTES = [15, 30, 45, 60, 90, 120, 180, 240];
  /* A day's load: the estimated minutes of its open tasks against the free time left in the day range.
     A task linked to one of these blocks (blk) is left out: its time is already in the plan as that block. When the
     block is gone (deleted, or on another day) the task counts again.
     → {est, count: open tasks with an estimate, free, over: est > free} */
  function dayLoad(tasks, blocks, dayStart, dayEnd, nowMin) {
    var est = 0, count = 0, ids = {};
    (blocks || []).forEach(function (b) { if (b.id) ids[b.id] = true; });
    (tasks || []).forEach(function (t) { if (!t.done && +t.est > 0 && !(t.blk && ids[t.blk])) { est += +t.est; count++; } });
    var free = freeSlots(blocks || [], freeFrom(dayStart, nowMin), dayEnd * 60, 1).reduce(function (n, x) { return n + x.e - x.s; }, 0);
    return { est: est, count: count, free: free, over: est > free };
  }

  function plannedMinutes(blocks) {
    var segs = blocks.map(function (b) { return [b.s, b.e]; }).sort(function (a, b) { return a[0] - b[0]; });
    var total = 0, cs = -1, ce = -1;
    segs.forEach(function (x) {
      if (x[0] > ce) { if (ce > cs) total += ce - cs; cs = x[0]; ce = x[1]; }
      else ce = Math.max(ce, x[1]);
    });
    if (ce > cs) total += ce - cs;
    return total;
  }

  /* ---------- tasks ---------- */
  /* Tasks visible on the selected day:
     - tasks dated that day
     - if the selected day is TODAY: past-due, unfinished tasks (overdue)
     - undated, unfinished tasks (every day) */
  function visibleTasks(tasks, sel, today) {
    var out = [];
    tasks.forEach(function (t) {
      if (t.date === sel) out.push({ t: t, late: false });
      else if (sel === today && !t.done && !t.virtual && t.date && t.date < today) out.push({ t: t, late: true });
      else if (!t.date && !t.done) out.push({ t: t, late: false });
    });
    return out;
  }
  /* Recurring tasks ("her pazartesi spor"): a series {id, title, cat, kind, dow:[1..7], from, until, doneOn:{date:true}, skip:[date]}
     is expanded into virtual tasks, one per matching day in [from, to]. They have no document of their own:
     id "r:<series>:<date>", virtual:true; completion lives in the series' doneOn. */
  function expandRecurringTasks(series, from, to) {
    var out = [];
    (series || []).forEach(function (r) {
      var skip = r.skip || [], done = r.doneOn || {};
      for (var k = from, n = 0; k <= to && n < 800; k = addDays(k, 1), n++) {
        if (skip.indexOf(k) >= 0 || !recurringOn(r, k)) continue;
        out.push({ id: "r:" + r.id + ":" + k, rid: r.id, virtual: true, title: r.title || "", cat: r.cat, kind: r.kind || "normal",
          date: k, done: !!done[k], imp: false, doneAt: null, createdAt: r.createdAt || 0, blk: null });
      }
    });
    return out;
  }
  /* "r:<series>:<date>" → {rid, date}, or null */
  function parseVirtualId(id) {
    var m = /^r:(.+):(\d{4}-\d{2}-\d{2})$/.exec(String(id));
    return m ? { rid: m[1], date: m[2] } : null;
  }
  /* sub-task progress of a task: {done, total} */
  function subProgress(t) {
    var s = (t && t.subs) || [];
    return { done: s.filter(function (x) { return x.d; }).length, total: s.length };
  }
  /* "all" | "open" | "done" */
  function statusFilter(items, status) {
    if (status === "open") return items.filter(function (x) { return !x.t.done; });
    if (status === "done") return items.filter(function (x) { return x.t.done; });
    return items;
  }
  /* search every task (any date) by title: all words must appear, ignoring case and Turkish diacritics.
     Result like visibleTasks: [{t, late}], open ones first, then by date (undated last). */
  function searchTasks(tasks, query, status, today) {
    var words = fold(query).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    var out = tasks.filter(function (t) {
      var f = fold((t.title || "") + " " + (t.note || "") + " " + ((t.subs || []).map(function (x) { return x.t; }).join(" ")));
      return words.every(function (w) { return f.indexOf(w) >= 0; });
    }).map(function (t) { return { t: t, late: !!(!t.done && t.date && today && t.date < today) }; });
    out = statusFilter(out, status);
    return out.sort(function (a, b) {
      return (a.t.done - b.t.done) || String(a.t.date || "9999").localeCompare(String(b.t.date || "9999")) || ((a.t.createdAt || 0) - (b.t.createdAt || 0));
    });
  }
  function overdue(tasks, today) {
    return tasks.filter(function (t) { return !t.done && !t.virtual && t.date && t.date < today; });
  }
  var DEFAULT_KEY = ["sinav", "teslim"];
  /* is this a highlighted task: its kind is highlighted, or the task itself is starred (imp) */
  function isKeyTask(t, kk) { return !!t.imp || (kk || DEFAULT_KEY).indexOf(t.kind) >= 0; }
  /* Highlighted tasks (exams, deadlines…) in the next N days, today included, sorted by date.
     keyKinds: ids of highlighted kinds (from settings) */
  function upcoming(tasks, today, days, keyKinds) {
    var kk = keyKinds || DEFAULT_KEY, last = addDays(today, days);
    return tasks.filter(function (t) {
      return !t.done && isKeyTask(t, kk) && t.date && t.date >= today && t.date <= last;
    }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.createdAt || 0) - (b.createdAt || 0); });
  }
  function openCountByDay(tasks, k) {
    var n = 0;
    tasks.forEach(function (t) { if (t.date === k && !t.done) n++; });
    return n;
  }
  function untilText(today, k) {
    var d = diffDays(today, k);
    if (d === 0) return "bugün";
    if (d === 1) return "yarın";
    if (d < 0) return -d + " gün geçti";
    return d + " gün kaldı";
  }

  /* Summary of a day (for the week / month views).
     dayDoc: that day's document (or null) · tasks: all tasks */
  function daySummary(dayDoc, recurring, tasks, k, keyKinds) {
    var kk = keyKinds || DEFAULT_KEY;
    var blocks = blocksForDay(dayDoc, recurring, k);
    var mine = tasks.filter(function (t) { return t.date === k; });
    var rank = function (t) { var i = kk.indexOf(t.kind); return i < 0 ? kk.length : i; };
    var key = mine.filter(function (t) { return isKeyTask(t, kk); })
      .sort(function (a, b) { return rank(a) - rank(b); });
    return {
      blocks: blocks,
      mins: plannedMinutes(blocks),
      open: mine.filter(function (t) { return !t.done; }).length,
      done: mine.filter(function (t) { return t.done; }).length,
      key: key,                                   // exams / deadlines (finished ones included)
      note: !!(dayDoc && dayDoc.note && String(dayDoc.note).trim())
    };
  }

  /* Links tasks to that day's blocks (the "badge" on a block).
     - any task can be linked manually (blk); highlighted kinds (quiz, exam…) are also matched by name
     - if the task has blk = a block id it links there; blk = "-" means never link
     - otherwise automatic: if the block's name appears in the task title ("Stat363 Quiz" ↔ "Stat363"), the longest match wins
     Returns: { byBlock: {blockId: [task]}, byTask: {taskId: block} } */
  function linkKeyTasks(blocks, tasks, k, keyKinds) {
    var kk = keyKinds || DEFAULT_KEY, byBlock = {}, byTask = {};
    var key = function (s) { return fold(s).replace(/[^a-z0-9]/g, ""); };
    var bl = (blocks || []).slice().sort(function (a, b) { return a.s - b.s; });
    (tasks || []).forEach(function (t) {
      if (t.date !== k || t.blk === "-") return;
      var isKey = isKeyTask(t, kk);
      if (!isKey && !t.blk) return;            /* normal tasks are only linked manually */
      var hit = null;
      if (t.blk) hit = bl.filter(function (b) { return b.id === t.blk; })[0] || null;
      if (!hit && isKey) {
        var tk = key(t.title), best = 0;
        bl.forEach(function (b) {
          var bk = key(b.t);
          if (bk.length >= 3 && tk.indexOf(bk) >= 0 && bk.length > best) { best = bk.length; hit = b; }
        });
      }
      if (hit) { (byBlock[hit.id] = byBlock[hit.id] || []).push(t); byTask[t.id] = hit; }
    });
    return { byBlock: byBlock, byTask: byTask };
  }

  /* ---------- rutinler ---------- */
  /* logs: {"2026-10-16": {habitId: true}} */
  function doneOn(logs, k, hid) { return !!(logs[k] && logs[k][hid]); }

  /* Daily streak: if not done on the selected day, count back from yesterday (an unfinished day doesn't break the streak) */
  function streak(logs, hid, sel) {
    var n = 0, k = sel;
    if (!doneOn(logs, sel, hid)) k = addDays(sel, -1);
    while (doneOn(logs, k, hid)) { n++; k = addDays(k, -1); if (n > 3660) break; }
    return n;
  }
  /* How many days it was done this week (Mon–Sun) */
  function weekCount(logs, hid, sel) {
    var ws = weekStart(sel), n = 0;
    for (var i = 0; i < 7; i++) if (doneOn(logs, addDays(ws, i), hid)) n++;
    return n;
  }
  /* For weekly-target habits: number of consecutive weeks the target was met (this week included if complete) */
  function weekStreak(logs, hid, sel, target) {
    var ws = weekStart(sel), n = 0;
    if (weekCount(logs, hid, ws) < target) ws = addDays(ws, -7);
    while (weekCount(logs, hid, ws) >= target) { n++; ws = addDays(ws, -7); if (n > 520) break; }
    return n;
  }
  /* habit summary text: daily → "5g", weekly target → "2/3" */
  function habitProgress(logs, h, sel) {
    var target = h.target && h.target < 7 ? h.target : 7;
    if (target === 7) return { mode: "daily", streak: streak(logs, h.id, sel) };
    return { mode: "weekly", count: weekCount(logs, h.id, sel), target: target, weeks: weekStreak(logs, h.id, sel, target) };
  }

  /* ---------- grades (ODTÜ letter system, 4.00 scale) ----------
     Points: AA 4, BA 3.5, BB 3, CB 2.5, CC 2, DC 1.5, DD 1, FD 0.5, FF 0, NA 0.
     S / U / EX / W and zero-credit courses are left out of the averages (as the METU calculators do).
     A retaken course ("old" grade): the new grade replaces the old one in the cumulative average and its credit is
     not added again (the old attempt is assumed to be in the "previous" total). */
  var GRADE_POINTS = { AA: 4, BA: 3.5, BB: 3, CB: 2.5, CC: 2, DC: 1.5, DD: 1, FD: 0.5, FF: 0, NA: 0 };
  var GRADE_LETTERS = ["AA", "BA", "BB", "CB", "CC", "DC", "DD", "FD", "FF", "NA"];
  var GRADE_OTHER = ["S", "U", "EX", "W"];
  function gradePoint(g) { return Object.prototype.hasOwnProperty.call(GRADE_POINTS, g) ? GRADE_POINTS[g] : null; }
  function round2(x) { return Math.round(x * 100) / 100; }

  /* input: {base: {cgpa, credits} | null, terms: [{courses: [{name, credit, grade, old, scn}]}]}
     scenario true: a course's `scn` grade (what-if) replaces its real grade, and also fills a course without one.
     A course with an `old` grade is a retake. If an earlier course in the list has the same name, that earlier attempt is
     taken out of the cumulative average and the new one counts in full (its own credit). Otherwise the old attempt is
     assumed to be inside `base`: the new grade replaces the old one there and no credit is added.
     A term's own GPA always counts every course taken in that term.
     → {terms: [{gpa, credits}], cgpa, credits, points, open: credits of courses without a counted grade, openCount} */
  function courseKey(name) { return fold(name || "").replace(/[^a-z0-9]/g, ""); }
  function gpaStats(input, scenario) {
    var base = input && input.base ? input.base : null;
    var baseCredits = base && +base.credits > 0 ? +base.credits : 0;
    var points = baseCredits && +base.cgpa >= 0 ? +base.cgpa * baseCredits : 0;
    var credits = baseCredits, open = 0, openCount = 0;
    var counted = [];   /* courses in the cumulative average so far: {key, cr, gp, out} */
    var terms = ((input && input.terms) || []).map(function (t) {
      var tp = 0, tc = 0;
      (t.courses || []).forEach(function (c) {
        var cr = +c.credit || 0;
        if (cr <= 0) return;
        var g = scenario && c.scn ? c.scn : c.grade;
        var gp = gradePoint(g);
        if (gp == null) { if (!GRADE_OTHER.includes(g)) { open += cr; openCount++; } return; }
        tp += cr * gp; tc += cr;
        var key = courseKey(c.name), entry = { key: key, cr: cr, gp: gp, out: false, live: true, name: c.name || "", grade: g };
        if (gradePoint(c.old) != null) {
          var prev = null;
          if (key) for (var i = counted.length - 1; i >= 0; i--) { if (!counted[i].out && counted[i].key === key) { prev = counted[i]; break; } }
          if (prev) { prev.out = true; prev.live = false; points += cr * gp - prev.cr * prev.gp; credits += cr - prev.cr; }   /* replaces the listed attempt */
          else { points += cr * (gp - gradePoint(c.old)); entry.out = true; }                               /* replaces one inside base */
        } else { points += cr * gp; credits += cr; }
        counted.push(entry);
      });
      return { gpa: tc ? tp / tc : null, credits: tc };
    });
    var live = counted.filter(function (e) { return e.live; }).map(function (e) { return { name: e.name, credit: e.cr, grade: e.grade, gp: e.gp }; });
    return { terms: terms, cgpa: credits ? points / credits : null, credits: credits, points: points, open: open, openCount: openCount, live: live };
  }
  /* "Which course should I retake?": for every listed course that counts in the CGPA now (not one already replaced by a
     later attempt) and whose grade is below `letter`, the CGPA after retaking it and getting `letter`. The new grade
     replaces the old one and no credit is added, so the gain is credit x (new - old) / total credits.
     Largest gain first (same gain: the lower grade first). Courses in the "previous total" are not known one by one.
     → [{name, credit, grade, cgpa, gain}] */
  function retakeGains(stats, letter) {
    var np = gradePoint(letter);
    if (np == null || !stats || !(stats.credits > 0)) return [];
    return (stats.live || []).filter(function (c) { return c.gp < np; }).map(function (c) {
      var gain = c.credit * (np - c.gp) / stats.credits;
      return { name: c.name, credit: c.credit, grade: c.grade, cgpa: stats.cgpa + gain, gain: gain };
    }).sort(function (a, b) { return (Math.abs(b.gain - a.gain) > 1e-9 ? b.gain - a.gain : 0) || gradePointOrZero(a.grade) - gradePointOrZero(b.grade); });
  }
  function gradePointOrZero(g) { var p = gradePoint(g); return p == null ? 0 : p; }
  /* What average the courses still without a grade must reach to end on the target CGPA.
     {needed, state: "reached" | "possible" | "impossible" | "none"}  (none: nothing left to grade) */
  function neededAverage(stats, target) {
    if (!(target > 0) || stats.cgpa == null) return { needed: null, state: "none" };
    if (!(stats.open > 0)) return { needed: null, state: "none" };
    var needed = (target * (stats.credits + stats.open) - stats.points) / stats.open;
    return { needed: needed, state: needed <= 0 ? "reached" : needed > 4 ? "impossible" : "possible" };
  }
  /* "Yüksek onur" from 3.50, "Onur" from 3.00 (semester average) */
  function honorOf(gpa) { return gpa == null ? null : gpa >= 3.5 ? "Yüksek onur" : gpa >= 3 ? "Onur" : null; }
  /* The nearest letter grade whose point is at or above an average (for "you need about a CB") */
  function letterFor(avg) {
    for (var i = GRADE_LETTERS.length - 1; i >= 0; i--) { if (GRADE_POINTS[GRADE_LETTERS[i]] >= avg - 1e-9 && GRADE_LETTERS[i] !== "NA") return GRADE_LETTERS[i]; }
    return "AA";
  }

  /* The "fit to the window" layout (the page is exactly one screen tall, the panels share the height) is for desktop
     windows: widths from 1100 and heights from 700 CSS px. It also works on tall windows (a big monitor, the browser
     zoomed out to 80 %); only beyond 2400 px tall (zoomed out to 50 % on a big monitor) the page keeps its natural
     height, because even the tallest rows would leave blank panels. */
  function fitsScreen(width, height) { return width >= 1100 && height >= 700 && height <= 2400; }
  /* Height of one hour row in the fitted day timeline: the space divided over the hours, never below `min`
     (then the timeline scrolls inside) and never above `max`. */
  function fitHourHeight(avail, hours, min, max) {
    if (!(avail > 120) || !(hours > 0)) return null;
    return Math.max(min, Math.min(max, Math.floor(avail / hours)));
  }

  /* Greeting for an hour of the day (0-23) */
  function greeting(hour) {
    return hour >= 5 && hour < 12 ? "Günaydın" : hour >= 12 && hour < 18 ? "İyi günler" : hour >= 18 && hour < 22 ? "İyi akşamlar" : "İyi geceler";
  }
  /* How far the day is: its tasks plus the habits ticked in `log` ({habitId: true}). pct is null when there is nothing to do. */
  function dayProgress(tasks, habits, log) {
    var done = (tasks || []).filter(function (t) { return t.done; }).length + (habits || []).filter(function (h) { return log && log[h.id]; }).length;
    var total = (tasks || []).length + (habits || []).length;
    return { done: done, total: total, pct: total ? Math.round(done / total * 100) : null };
  }
  /* Which icon a category gets, from its name: "book" | "dumbbell" | "bag" | "heart" | "dot" */
  function catIcon(name) {
    var n = fold(name || "");
    if (/ders|okul|sinif|kampus|class|lecture|study|calisma|odev|sinav/.test(n)) return "book";
    if (/spor|gym|egzersiz|antrenman|kosu|yuruyus/.test(n)) return "dumbbell";
    if (/kulup|is\b|toplanti|proje|staj|work|meeting|club/.test(n)) return "bag";
    if (/kisisel|ozel|hobi|aile|saglik|personal|home|ev\b/.test(n)) return "heart";
    return "dot";
  }

  /* The "Sıradaki" strip of today: the block in progress, the next one, task counts and the next highlighted task.
     o: {now: Date, today: key, blocks: [{s, e, t, loc}], tasks: [{date, done, ...}], keyKinds: [kind ids]}
     → {current, next, minsLeft, minsUntil, open, done, key: {t, days} | null} */
  function nextUp(o) {
    var nm = o.now.getHours() * 60 + o.now.getMinutes();
    var blocks = (o.blocks || []).slice().sort(function (a, b) { return a.s - b.s || a.e - b.e; });
    var current = null, next = null;
    blocks.forEach(function (b) {
      if (!current && b.s <= nm && nm < b.e) current = b;
      else if (!next && b.s > nm) next = b;
    });
    var mine = (o.tasks || []).filter(function (t) { return t.date === o.today; });
    var up = upcoming(o.tasks || [], o.today, 3, o.keyKinds)[0];
    return {
      current: current, next: next,
      minsLeft: current ? current.e - nm : null, minsUntil: next ? next.s - nm : null,
      open: mine.filter(function (t) { return !t.done; }).length, done: mine.filter(function (t) { return t.done; }).length,
      key: up ? { t: up, days: diffDays(o.today, up.date) } : null
    };
  }

  /* Reminders due right now (the app checks every ~30 s while it is open).
     o: {now: Date, today: key, blocks: [{id, t, s, loc}] of today, keyTasks: [{id, title, date, kind}] (open, dated, highlighted),
         lead: minutes before a block (0 = none, default 10), fired: {id: ts}, kindName: function(task)}
     - a block: from `lead` minutes before it starts until it starts
     - a highlighted task due today: from 08:00; due tomorrow: from 20:00 the evening before
     Each reminder has a stable id so it is shown once. */
  function dueReminders(o) {
    var now = o.now, nowMin = now.getHours() * 60 + now.getMinutes(), fired = o.fired || {}, out = [];
    var lead = o.lead == null ? 10 : o.lead;
    var add = function (id, title, body) { if (!fired[id]) out.push({ id: id, title: title, body: body }); };
    if (lead > 0) (o.blocks || []).forEach(function (b) {
      if (nowMin < b.s - lead || nowMin > b.s) return;
      var m = b.s - nowMin;
      add("b:" + o.today + ":" + b.id, b.t, (m > 0 ? m + " dk sonra" : "şimdi") + " · " + fmtMin(b.s) + (b.loc ? " · " + b.loc : ""));
    });
    var tomorrow = addDays(o.today, 1);
    (o.keyTasks || []).forEach(function (t) {
      var name = o.kindName ? o.kindName(t) + ": " : "";
      if (t.date === o.today && nowMin >= 8 * 60) add("k:" + t.id + ":m", name + t.title, "Bugün");
      else if (t.date === tomorrow && nowMin >= 20 * 60) add("k:" + t.id + ":e", name + t.title, "Yarın");
    });
    return out;
  }

  /* End of term. Weekly series still running on day k: no end date, or it ends on/after k */
  function activeSeries(recurring, k) {
    return (recurring || []).filter(function (r) { return !r.until || r.until >= k; });
  }
  /* Finished tasks whose day (its date, else the day it was ticked, else created) is before cutoff */
  function oldDoneTasks(tasks, cutoff) {
    return (tasks || []).filter(function (t) {
      if (!t.done || t.virtual) return false;
      var d = isKey(t.date) ? t.date : t.doneAt ? key(new Date(t.doneAt)) : t.createdAt ? key(new Date(t.createdAt)) : null;
      return !!d && d < cutoff;
    });
  }

  /* Numbers for the statistics window over the day keys [from, to].
     input: {tasks:[{done, doneAt}], focus:[{date, mins, cat}], logs:{date:{habitId:true}}, habits:[{id, name, target, createdAt}]} */
  function statsRange(input, from, to) {
    var days = [];
    for (var k = from; k <= to && days.length < 400; k = addDays(k, 1)) days.push(k);
    var inRange = function (d) { return d >= from && d <= to; };
    var focusByDay = {}, tasksByDay = {}, byCat = {}, focusTotal = 0, tasksTotal = 0;
    (input.focus || []).forEach(function (r) {
      var m = +r.mins || 0;
      if (!m || !isKey(r.date) || !inRange(r.date)) return;
      focusByDay[r.date] = (focusByDay[r.date] || 0) + m;
      byCat[r.cat || "_"] = (byCat[r.cat || "_"] || 0) + m;
      focusTotal += m;
    });
    (input.tasks || []).forEach(function (t) {
      if (!t.done || !t.doneAt) return;
      var d = key(new Date(t.doneAt));
      if (!inRange(d)) return;
      tasksByDay[d] = (tasksByDay[d] || 0) + 1; tasksTotal++;
    });
    var logs = input.logs || {};
    var habits = (input.habits || []).map(function (h) {
      var since = h.createdAt ? key(new Date(h.createdAt)) : from;
      var mine = days.filter(function (d) { return d >= since; });
      var target = h.target && h.target < 7 ? h.target : 7;
      var done = mine.filter(function (d) { return logs[d] && logs[d][h.id]; }).length;
      var expected = target === 7 ? mine.length : Math.round(target * mine.length / 7);
      return { id: h.id, name: h.name, done: done, expected: expected, rate: expected ? Math.min(1, done / expected) : null };
    });
    var rated = habits.filter(function (h) { return h.rate != null; });
    var activeDays = days.filter(function (d) {
      return focusByDay[d] || tasksByDay[d] || (logs[d] && Object.keys(logs[d]).some(function (x) { return logs[d][x]; }));
    }).length;
    return {
      days: days, focusByDay: focusByDay, tasksByDay: tasksByDay, byCat: byCat, focusTotal: focusTotal, tasksTotal: tasksTotal, activeDays: activeDays,
      habits: habits, habitRate: rated.length ? rated.reduce(function (a, h) { return a + h.rate; }, 0) / rated.length : null
    };
  }

  /* ---------- quick add: a task / block from one line ----------
     "yarın 14:00-15:30 Matematik #ders"      → block
     "cuma STAT quiz !sınav"                  → task (highlighted kind)
     "haftaya pzt 10:00 sunum !teslim"        → task + a block at that time
     "her pzt çar 10:40-12:30 STAT 311 #ders" → weekly block
     "her salı spor"                          → recurring task (days without a time)
     "kitap iade 3 gün sonra"                 → task
     "30 dk kitap oku"                        → task with a 30-minute estimate (a duration without a time) */
  var AY_N = ["ocak", "subat", "mart", "nisan", "mayis", "haziran", "temmuz", "agustos", "eylul", "ekim", "kasim", "aralik"];
  var GUN_N = { pazartesi: 1, pzt: 1, sali: 2, sal: 2, carsamba: 3, car: 3, persembe: 4, per: 4, cuma: 5, cum: 5, cumartesi: 6, cmt: 6, pazar: 7, paz: 7 };
  function fold(s) {
    return String(s).toLocaleLowerCase("tr")
      .replace(/ı/g, "i").replace(/ş/g, "s").replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ö/g, "o").replace(/ç/g, "c").replace(/â/g, "a").replace(/î/g, "i");
  }
  /* "cuma'ya", "14:00'te" → the Turkish suffix is dropped */
  function stem(t) { return fold(t).split(/['’]/)[0].replace(/[.,;:!?]+$/, function (m) { return /^\d/.test(t) ? m : ""; }); }
  function matchNamed(list, q) {
    q = fold(q).replace(/[^a-z0-9]/g, "");
    if (!q) return null;
    var keyOf = function (x) { return fold(x.name).replace(/[^a-z0-9]/g, ""); };
    return list.filter(function (x) { return keyOf(x) === q || x.id === q; })[0] ||
      list.filter(function (x) { return keyOf(x).indexOf(q) === 0; })[0] || null;
  }
  function validDate(y, m, d) { var x = new Date(y, m - 1, d, 12); return x.getFullYear() === y && x.getMonth() === m - 1 && x.getDate() === d; }
  /* no year given: if it's before today, use next year */
  function mkDate(y, m, d, today) {
    var yy = y || +today.slice(0, 4);
    if (!validDate(yy, m, d)) return null;
    var k = yy + "-" + pad(m) + "-" + pad(d);
    if (!y && k < today) { if (!validDate(yy + 1, m, d)) return null; k = (yy + 1) + "-" + pad(m) + "-" + pad(d); }
    return k;
  }
  function nextDow(today, dow, weekOffset) {
    if (weekOffset) return addDays(weekStart(today), 7 * weekOffset + dow - 1);
    var diff = (dow - isoDow(today) + 7) % 7;
    return addDays(today, diff);
  }
  function hm(h, m) { h = +h; m = m == null || m === "" ? 0 : +m; if (h > 24 || m > 59 || (h === 24 && m)) return null; return h * 60 + m; }

  function parseQuick(text, today, base, cats, kinds) {
    var res = { title: "", date: null, s: null, e: null, dur: null, cat: null, kind: null, loc: "", dow: [], warnings: [] };
    var raw = String(text || "").replace(/[–—]/g, "-").replace(/\s+-\s+/g, "-").trim();
    if (!raw) return { ok: false, error: "" };
    var toks = raw.split(/\s+/), used = toks.map(function () { return false; });
    var f = toks.map(stem);
    var i, m;
    function take() { for (var a = 0; a < arguments.length; a++) used[arguments[a]] = true; }
    for (i = 0; i < toks.length; i++) {
      if (used[i]) continue;
      var t = f[i], nx = f[i + 1], nx2 = f[i + 2];
      /* @place (e.g. @MM-101, @Kütüphane) */
      if (/^@./.test(toks[i])) { res.loc = (res.loc ? res.loc + " " : "") + toks[i].slice(1); take(i); continue; }
      /* #category, !kind */
      if (/^#/.test(toks[i])) {
        var c = matchNamed(cats || [], toks[i].slice(1));
        if (c) res.cat = c.id; else res.warnings.push("“" + toks[i] + "” diye bir kategori yok");
        take(i); continue;
      }
      if (/^!/.test(toks[i]) && toks[i].length > 1) {
        var k = matchNamed(kinds || [], toks[i].slice(1));
        if (k) res.kind = k.id; else res.warnings.push("“" + toks[i] + "” diye bir tür yok");
        take(i); continue;
      }
      /* every Mon Wed / every day / weekdays */
      if (t === "her") {
        var j = i + 1, got = [];
        while (j < toks.length) {
          var w = f[j];
          if (GUN_N[w]) { got.push(GUN_N[w]); j++; continue; }
          if ((w === "ve" || w === ",") && GUN_N[f[j + 1]]) { j++; continue; }
          if (w === "gun" && !got.length) { got = [1, 2, 3, 4, 5, 6, 7]; j++; break; }
          break;
        }
        if (got.length) { for (var q = i; q < j; q++) used[q] = true; res.dow = res.dow.concat(got); i = j - 1; continue; }
      }
      if (t === "hafta" && nx === "ici") { res.dow = res.dow.concat([1, 2, 3, 4, 5]); take(i, i + 1); continue; }
      /* date: today / tomorrow / day after / in N days / next week [day] / day name */
      if (t === "bugun") { res.date = today; take(i); continue; }
      if (t === "yarin") { res.date = addDays(today, 1); take(i); continue; }
      if ((t === "obur" || t === "ertesi") && nx === "gun") { res.date = addDays(today, 2); take(i, i + 1); continue; }
      if (/^\d{1,3}$/.test(t) && (nx === "gun" || nx === "hafta") && nx2 === "sonra") {
        res.date = addDays(today, +t * (nx === "hafta" ? 7 : 1)); take(i, i + 1, i + 2); continue;
      }
      if (t === "haftaya") {
        if (GUN_N[nx]) { res.date = nextDow(today, GUN_N[nx], 1); take(i, i + 1); }
        else { res.date = addDays(today, 7); take(i); }
        continue;
      }
      if (GUN_N[t]) { res.date = nextDow(today, GUN_N[t]); take(i); continue; }
      /* 16 ekim [2026] (month name or its first 3+ letters: "16 eki") */
      var mi = nx && nx.length >= 3 ? AY_N.findIndex(function (a) { return a.indexOf(nx) === 0; }) : -1;
      if (/^\d{1,2}$/.test(t) && mi >= 0) {
        var yr = /^\d{4}$/.test(nx2 || "") ? +nx2 : null;
        var dk = mkDate(yr, mi + 1, +t, today);
        if (dk) { res.date = dk; take(i, i + 1); if (yr) take(i + 2); continue; }
      }
      /* 2026-10-16 */
      if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t)) && validDate(+m[1], +m[2], +m[3])) { res.date = m[0]; take(i); continue; }
      /* time range: 14:00-15:30, 14-16 (only after "saat"), 9:30-11 */
      if ((m = /^(\d{1,2})(?::(\d{2}))?-(\d{1,2})(?::(\d{2}))?$/.exec(t)) && (/:/.test(t) || f[i - 1] === "saat")) {
        var a1 = hm(m[1], m[2]), a2 = hm(m[3], m[4]);
        if (a1 != null && a2 != null && a2 > a1) { res.s = a1; res.e = a2; take(i); if (f[i - 1] === "saat") take(i - 1); continue; }
      }
      if ((m = /^(\d{1,2})\.(\d{2})-(\d{1,2})\.(\d{2})$/.exec(t))) {
        var b1 = hm(m[1], m[2]), b2 = hm(m[3], m[4]);
        if (b1 != null && b2 != null && b2 > b1) { res.s = b1; res.e = b2; take(i); continue; }
      }
      /* 16.10 / 16/10 / 16.10.2026 → date (second number ≤ 12); 14.30 → time (second number > 12) */
      if ((m = /^(\d{1,2})[./](\d{1,2})(?:[./](\d{4}))?$/.exec(t))) {
        var mm = +m[2];
        if (mm >= 1 && mm <= 12) {
          var dk2 = mkDate(m[3] ? +m[3] : null, mm, +m[1], today);
          if (dk2) { res.date = dk2; take(i); continue; }
        } else if (t.indexOf(".") >= 0 && !m[3] && m[2].length === 2 && hm(m[1], m[2]) != null) { res.s = hm(m[1], m[2]); take(i); continue; }
      }
      /* tek saat: 14:00 / saat 14 / saat 14:30 */
      if ((m = /^(\d{1,2}):(\d{2})$/.exec(t)) && hm(m[1], m[2]) != null) { res.s = hm(m[1], m[2]); take(i); continue; }
      if (t === "saat" && nx && (m = /^(\d{1,2})(?::(\d{2}))?$/.exec(nx)) && hm(m[1], m[2]) != null && !/^(dk|dakika|saat|sa)$/.test(nx2 || "")) {
        res.s = hm(m[1], m[2]); take(i, i + 1); continue;
      }
      /* duration: 90dk, 1.5saat, 2 saat, 45 dk */
      t = t.replace(/^~(?=\d)/, "");   /* "~45dk", the way the task list writes an estimate */
      if ((m = /^(\d+(?:[.,]\d+)?)(dk|dakika|sa|saat|s)$/.exec(t))) {
        res.dur = Math.round(parseFloat(m[1].replace(",", ".")) * (m[2] === "dk" || m[2] === "dakika" ? 1 : 60)); take(i); continue;
      }
      if (/^\d+(?:[.,]\d+)?$/.test(t) && /^(dk|dakika|sa|saat)$/.test(nx || "")) {
        res.dur = Math.round(parseFloat(t.replace(",", ".")) * (nx === "dk" || nx === "dakika" ? 1 : 60)); take(i, i + 1); continue;
      }
    }
    res.title = toks.filter(function (_, x) { return !used[x]; }).join(" ").replace(/\s+/g, " ").trim();
    res.dow = res.dow.filter(function (d, x, arr) { return arr.indexOf(d) === x; }).sort();
    if (res.s != null && res.e == null) res.e = Math.min(res.s + (res.dur || 60), 24 * 60);
    if (!res.title) return { ok: false, error: "Başlık yaz.", parsed: res };
    if (res.dow.length) {
      res.type = res.s != null ? "recurring" : "rtask";
      if (res.type === "rtask") {   /* a recurring task has no place or estimate of its own: keep them in its title */
        if (res.loc) { res.title += " @" + res.loc; res.loc = ""; }
        if (res.dur) res.title += " (" + durText(res.dur) + ")";
      }
    } else if (res.s != null && res.kind && res.kind !== "normal") res.type = "both";
    else if (res.s != null) res.type = "block";
    else { res.type = "task"; res.est = res.dur || null; }
    if (!res.date && res.type !== "recurring" && res.type !== "rtask") res.date = base || today;
    res.ok = true;
    return res;
  }

  /* ---------- ayarlar ---------- */
  var COLORS = ["blue", "violet", "green", "amber", "red", "pink", "teal", "slate"];
  var ACCENTS = ["violet", "blue", "green", "pink", "orange"];
  var UPC_DAYS = [7, 14, 30];
  var DEFAULT_SETTINGS = {
    cats: [
      { id: "ders", name: "Ders", color: "blue" },
      { id: "is", name: "Kulüp / İş", color: "amber" },
      { id: "kisisel", name: "Kişisel", color: "green" }
    ],
    kinds: [
      { id: "normal", name: "Görev", color: "slate", key: false },
      { id: "teslim", name: "Teslim", color: "amber", key: true },
      { id: "sinav", name: "Sınav", color: "red", key: true }
    ],
    defaultCat: "ders",
    dayStart: 6, dayEnd: 24,
    upcomingDays: 14,
    accent: "violet",
    focusMins: 25, breakMins: 5
  };
  var FOCUS_OPTS = [15, 20, 25, 30, 45, 50, 60, 90], BREAK_OPTS = [3, 5, 10, 15, 20];
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  var ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
  function cleanName(n, fb) { n = typeof n === "string" ? n.trim().slice(0, 24) : ""; return n || fb; }
  function cleanList(arr, fbColor) {
    var seen = {}, out = [];
    (Array.isArray(arr) ? arr : []).forEach(function (x) {
      if (!x || !ID_RE.test(x.id) || seen[x.id] || out.length >= 10) return;
      seen[x.id] = 1;
      out.push({ id: x.id, name: cleanName(x.name, x.id), color: COLORS.indexOf(x.color) >= 0 ? x.color : fbColor, key: !!x.key });
    });
    return out;
  }
  /* Validates the stored settings document and fills gaps with defaults. Always returns valid settings. */
  function normalizeSettings(raw) {
    var d = clone(DEFAULT_SETTINGS);
    if (!raw || typeof raw !== "object") return d;
    var cats = cleanList(raw.cats, "slate").map(function (c) { return { id: c.id, name: c.name, color: c.color }; });
    if (cats.length) d.cats = cats;
    var kinds = cleanList(raw.kinds, "slate");
    if (kinds.length) {
      var normal = kinds.filter(function (k) { return k.id === "normal"; })[0] || { id: "normal", name: "Görev", color: "slate" };
      d.kinds = [normal].concat(kinds.filter(function (k) { return k.id !== "normal"; }));
    }
    d.defaultCat = d.cats.some(function (c) { return c.id === raw.defaultCat; }) ? raw.defaultCat : d.cats[0].id;
    var s = Math.round(+raw.dayStart), e = Math.round(+raw.dayEnd);
    if (s >= 0 && s <= 12 && e >= 14 && e <= 24 && e - s >= 6) { d.dayStart = s; d.dayEnd = e; }
    if (UPC_DAYS.indexOf(+raw.upcomingDays) >= 0) d.upcomingDays = +raw.upcomingDays;
    if (ACCENTS.indexOf(raw.accent) >= 0) d.accent = raw.accent;
    if (FOCUS_OPTS.indexOf(+raw.focusMins) >= 0) d.focusMins = +raw.focusMins;
    if (BREAK_OPTS.indexOf(+raw.breakMins) >= 0) d.breakMins = +raw.breakMins;
    return d;
  }
  function setDayRange(s, e) {
    DAY_START = s; DAY_END = e;
    GD.DAY_START = s; GD.DAY_END = e;
  }

  /* ---------- yedek ---------- */
  /* Validates and normalizes an exported JSON backup; throws an Error if it is invalid */
  function normalizeBackup(obj) {
    if (!obj || typeof obj !== "object") throw new Error("Dosya boş ya da JSON değil.");
    if (obj.app !== "planner" && obj.app !== "gun-defteri") throw new Error("Bu dosya Planner yedeği değil."); // gun-defteri: eski ad
    var out = { tasks: {}, habits: {}, habitlog: {}, days: {}, recurring: {}, settings: {}, focus: {}, grades: {} };
    Object.keys(out).forEach(function (c) {
      var src = obj.data && obj.data[c];
      if (!src) return;
      if (typeof src !== "object" || Array.isArray(src)) throw new Error(c + " bölümü bozuk.");
      Object.keys(src).forEach(function (id) {
        if (!/^[A-Za-z0-9_\-.~:@+]{1,200}$/.test(id)) return;
        if (src[id] && typeof src[id] === "object") out[c][id] = src[id];
      });
    });
    return out;
  }

  var GD = {
    GUN: GUN, GUNK: GUNK, AY: AY, ISO_KISA: ISO_KISA, CATS: CATS, CATNAME: CATNAME, KINDS: KINDS, KINDNAME: KINDNAME,
    DAY_START: DAY_START, DAY_END: DAY_END,
    pad: pad, key: key, isKey: isKey, parseKey: parseKey, addDays: addDays, isoDow: isoDow, weekStart: weekStart, diffDays: diffDays,
    weekDays: weekDays, monthStart: monthStart, addMonths: addMonths, monthGrid: monthGrid, isoWeek: isoWeek, weekLabel: weekLabel,
    daySummary: daySummary,
    toMin: toMin, fmtMin: fmtMin, durText: durText, blockError: blockError,
    recurringOn: recurringOn, blocksForDay: blocksForDay, lanes: lanes, dayDiff: dayDiff, dedupeBlocks: dedupeBlocks, canonBlock: canonBlock, freeSlots: freeSlots, bestFreeSlot: bestFreeSlot, firstFreeSlot: firstFreeSlot, dayLoad: dayLoad, EST_MINUTES: EST_MINUTES, plannedMinutes: plannedMinutes,
    visibleTasks: visibleTasks, fitsScreen: fitsScreen, fitHourHeight: fitHourHeight, gpaStats: gpaStats, retakeGains: retakeGains, neededAverage: neededAverage, honorOf: honorOf, letterFor: letterFor, round2: round2, gradePoint: gradePoint, GRADE_LETTERS: GRADE_LETTERS, GRADE_OTHER: GRADE_OTHER, greeting: greeting, dayProgress: dayProgress, catIcon: catIcon, nextUp: nextUp, dueReminders: dueReminders, activeSeries: activeSeries, oldDoneTasks: oldDoneTasks, statsRange: statsRange, subProgress: subProgress, expandRecurringTasks: expandRecurringTasks, parseVirtualId: parseVirtualId, statusFilter: statusFilter, searchTasks: searchTasks, overdue: overdue, upcoming: upcoming, openCountByDay: openCountByDay, untilText: untilText,
    doneOn: doneOn, streak: streak, weekCount: weekCount, weekStreak: weekStreak, habitProgress: habitProgress,
    normalizeBackup: normalizeBackup,
    COLORS: COLORS, ACCENTS: ACCENTS, UPC_DAYS: UPC_DAYS, DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    isKeyTask: isKeyTask, normalizeSettings: normalizeSettings, setDayRange: setDayRange,
    parseQuick: parseQuick, fold: fold, linkKeyTasks: linkKeyTasks, FOCUS_OPTS: FOCUS_OPTS, BREAK_OPTS: BREAK_OPTS
  };
  if (typeof module !== "undefined" && module.exports) module.exports = GD;
  else root.GD = GD;
})(this);
