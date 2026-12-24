/* Run: node tests/core.test.js */
const GD = require("../js/core.js");
const GDStore = require("../js/store.js");
let pass = 0, fail = 0;
function eq(name, got, exp) {
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  if (ok) pass++; else { fail++; console.log("✗", name, "→ expected", JSON.stringify(exp), "got", JSON.stringify(got)); }
}
function throws(name, fn, re) {
  try { fn(); fail++; console.log("✗", name, "→ expected an error"); }
  catch (e) { if (!re || re.test(e.message)) pass++; else { fail++; console.log("✗", name, "→ wrong error:", e.message); } }
}
const TODAY = "2026-10-16"; // Friday

/* 1) dates */
eq("month rollover", GD.addDays("2026-10-31", 1), "2026-11-01");
eq("year rollover", GD.addDays("2026-12-31", 1), "2027-01-01");
eq("backwards, February", GD.addDays("2028-03-01", -1), "2028-02-29");
eq("DST safe (25 Oct 2026 Europe)", GD.addDays("2026-10-24", 2), "2026-10-26");
eq("ISO day: Friday = 5", GD.isoDow(TODAY), 5);
eq("ISO day: Sunday = 7", GD.isoDow("2026-10-18"), 7);
eq("week starts Monday", GD.weekStart(TODAY), "2026-10-12");
eq("Sunday's week", GD.weekStart("2026-10-18"), "2026-10-12");
eq("day difference", GD.diffDays("2026-10-16", "2026-11-02"), 17);
eq("isKey", [GD.isKey("2026-10-16"), GD.isKey("2026-1-6"), GD.isKey(null)], [true, false, false]);

/* 2) times */
eq("toMin", GD.toMin("09:30"), 570);
eq("toMin single digit", GD.toMin("9:05"), 545);
eq("toMin 24:00", GD.toMin("24:00"), 1440);
eq("toMin invalid", [GD.toMin("25:00"), GD.toMin("10:60"), GD.toMin(""), GD.toMin("24:30")], [null, null, null, null]);
eq("fmtMin", GD.fmtMin(545), "09:05");
eq("duration text", [GD.durText(45), GD.durText(120), GD.durText(150)], ["45 dk", "2 sa", "2 sa 30 dk"]);
eq("block error: title", GD.blockError(540, 600, " "), "Başlık yaz.");
eq("block error: reversed", GD.blockError(600, 540, "x"), "Bitiş saati başlangıçtan sonra olmalı.");
eq("block error: too early", GD.blockError(300, 400, "x"), "Çizelge 06:00'da başlıyor.");
eq("valid block", GD.blockError(540, 1440, "x"), null);

/* 3) weekly recurrence */
const rec = [
  { id: "r1", t: "Matematik", c: "ders", s: 600, e: 710, dow: [1, 3], from: "2026-10-01", until: null },
  { id: "r2", t: "Kulüp toplantısı", c: "is", s: 1080, e: 1140, dow: [5], from: "2026-10-16", until: "2026-12-31" }
];
eq("Pzt'de Matematik", GD.recurringOn(rec[0], "2026-10-19"), true);
eq("not on Tuesday", GD.recurringOn(rec[0], "2026-10-20"), false);
eq("not before start", GD.recurringOn(rec[0], "2026-09-28"), false);
eq("not after end", GD.recurringOn(rec[1], "2027-01-01"), false);
eq("end day included", GD.recurringOn(rec[1], "2026-12-25"), true);
const day = { blocks: [{ id: "b1", s: 540, e: 600, t: "Kahvaltı", c: "kisisel" }], skip: [] };
eq("Friday blocks: one-off + recurring, by time", GD.blocksForDay(day, rec, TODAY).map((b) => b.id), ["b1", "r2"]);
eq("skipped recurrence hidden", GD.blocksForDay({ blocks: [], skip: ["r2"] }, rec, TODAY).length, 0);
eq("no day document: recurring only", GD.blocksForDay(null, rec, "2026-10-21").map((b) => b.id), ["r1"]);
eq("recurring flag", GD.blocksForDay(day, rec, TODAY).map((b) => b.rec), [false, true]);

/* 4) overlap lanes */
{
  const L = GD.lanes([
    { id: "a", s: 540, e: 660 }, { id: "b", s: 600, e: 720 }, { id: "c", s: 660, e: 700 }, { id: "d", s: 800, e: 860 }
  ]);
  const by = {}; L.forEach((b) => { by[b.id] = [b._lane, b._lanes]; });
  eq("a lane 0/2", by.a, [0, 2]);
  eq("b lane 1/2", by.b, [1, 2]);
  eq("c takes a's lane", by.c, [0, 2]);
  eq("d on its own", by.d, [0, 1]);
}
eq("lanes doesn't mutate input", (() => { const x = [{ s: 1, e: 2 }]; GD.lanes(x); return x[0]._lane; })(), undefined);

/* 5) free slots and planned time */
{
  const bl = [{ s: 600, e: 720 }, { s: 690, e: 780 }, { s: 900, e: 960 }];
  eq("planned time (overlap counted once)", GD.plannedMinutes(bl), 240);
  eq("free slots", GD.freeSlots(bl, 480, 1380, 60), [{ s: 480, e: 600 }, { s: 780, e: 900 }, { s: 960, e: 1380 }]);
  eq("short gap dropped", GD.freeSlots(bl, 480, 1380, 130), [{ s: 960, e: 1380 }]);
  eq("empty day", GD.freeSlots([], 480, 600, 60), [{ s: 480, e: 600 }]);
}

/* 6) task visibility */
const T = [
  { id: "t1", date: "2026-10-16", done: false, kind: "normal" },
  { id: "t2", date: "2026-10-14", done: false, kind: "normal" },  // overdue
  { id: "t3", date: "2026-10-14", done: true, kind: "normal" },   // finished, old
  { id: "t4", date: null, done: false, kind: "normal" },          // undated
  { id: "t5", date: null, done: true, kind: "normal" },           // finished, undated
  { id: "t6", date: "2026-10-20", done: false, kind: "sinav", createdAt: 2 },
  { id: "t7", date: "2026-10-18", done: false, kind: "teslim", createdAt: 1 },
  { id: "t8", date: "2026-11-15", done: false, kind: "sinav" },   // more than 14 days away
  { id: "t9", date: "2026-10-19", done: true, kind: "sinav" }     // finished exam
];
const ids = (arr) => arr.map((x) => (x.t ? x.t.id + (x.late ? "!" : "") : x.id));
eq("today: own + overdue + undated", ids(GD.visibleTasks(T, TODAY, TODAY)), ["t1", "t2!", "t4"]);
eq("tomorrow: today's task is NOT overdue (old bug)", ids(GD.visibleTasks(T, "2026-10-17", TODAY)), ["t4"]);
eq("past day: only that day's tasks + undated", ids(GD.visibleTasks(T, "2026-10-14", TODAY)), ["t2", "t3", "t4"]);
/* longest free gap follows the chosen day range */
eq("free gap: the whole 07-24 range when nothing is planned", GD.bestFreeSlot([], 7, 24, null), { s: 420, e: 1440 });
eq("free gap: the longest of several, within 07-24", GD.bestFreeSlot([{ s: 540, e: 600 }, { s: 780, e: 840 }], 7, 24, null), { s: 840, e: 1440 });
eq("free gap: today starts at the next quarter hour", GD.bestFreeSlot([], 7, 24, 9 * 60 + 7), { s: 555, e: 1440 });
eq("free gap: nothing left after the end of the day range, or when gaps are under an hour", [GD.bestFreeSlot([], 7, 22, 22 * 60 + 5), GD.bestFreeSlot([{ s: 450, e: 1390 }], 7, 24, null)], [null, null]);
eq("free gap: 06-22 counts the early hours too, and picks the longest (here the afternoon)", [GD.bestFreeSlot([{ s: 600, e: 660 }], 6, 22, null), GD.bestFreeSlot([{ s: 480, e: 1200 }], 6, 22, null)], [{ s: 660, e: 1320 }, { s: 360, e: 480 }]);
/* day documents: write the change, so two devices editing the same day keep both changes */
const K = "2026-12-22";
const B1 = { id: "b1", s: 540, e: 600, t: "MATH", c: "ders" }, B2 = { id: "b2", s: 660, e: 720, t: "STAT", c: "ders", loc: "M-13" };
const D0 = { date: K, blocks: [B1], note: "sabah", skip: [] };
eq("day diff: nothing changed → no write", GD.dayDiff(K, D0, { blocks: [Object.assign({}, B1, { loc: "" })], note: "sabah", skip: [] }), null);
eq("day diff: an added block is an add, the note is left alone", GD.dayDiff(K, D0, { blocks: [B1, B2], note: "sabah", skip: [] }), { date: K, arrays: { blocks: { remove: [], add: [B2] } } });
eq("day diff: an edited block is 'remove the old one, add the new one'", GD.dayDiff(K, D0, { blocks: [Object.assign({}, B1, { e: 630 })], note: "sabah", skip: [] }).arrays.blocks, { remove: [B1], add: [Object.assign({}, B1, { e: 630 })] });
eq("day diff: only the note changed → only the note", GD.dayDiff(K, D0, { blocks: [B1], note: "akşam", skip: [] }), { date: K, arrays: {}, note: "akşam" });
eq("day diff: a skipped series is added to skip", GD.dayDiff(K, D0, { blocks: [B1], note: "sabah", skip: ["r1", "r1"] }).arrays, { skip: { remove: [], add: ["r1"] } });
eq("day diff: a new day writes what it has; an empty note is not sent (the server may have one)", GD.dayDiff(K, null, { blocks: [B1], note: "", skip: [] }), { date: K, arrays: { blocks: { remove: [], add: [B1] } } });
eq("day diff: a new day with a note writes the note", GD.dayDiff(K, null, { blocks: [], note: "ilk", skip: [] }), { date: K, arrays: {}, note: "ilk" });
eq("day diff: an old block with extra fields (v1 _lane) is rewritten clean", GD.dayDiff(K, { date: K, blocks: [Object.assign({ _lane: 0 }, B1)], note: "", skip: [] }, { blocks: [B1], note: "" }).arrays.blocks, { remove: [Object.assign({ _lane: 0 }, B1)], add: [B1] });
/* the case that lost data: phone (offline) and computer both start from D0 */
const phone = GD.dayDiff(K, D0, { blocks: [B1, B2], note: "sabah", skip: [] });
const PC = { id: "b3", s: 900, e: 960, t: "Spor", c: "kisisel" };
const pc = GD.dayDiff(K, D0, { blocks: [B1, PC], note: "sabah", skip: [] });
const bids = (d) => d.blocks.map((b) => b.id).sort();
eq("two devices adding blocks to the same day keep both, in either order", [bids(GDStore.applyPatch(GDStore.applyPatch(D0, phone), pc)), bids(GDStore.applyPatch(GDStore.applyPatch(D0, pc), phone))], [["b1", "b2", "b3"], ["b1", "b2", "b3"]]);
const del = GD.dayDiff(K, D0, { blocks: [], note: "sabah", skip: [] });
eq("a delete on one device and an add on the other: both happen", bids(GDStore.applyPatch(GDStore.applyPatch(D0, del), pc)), ["b3"]);
const ed1 = GD.dayDiff(K, D0, { blocks: [Object.assign({}, B1, { e: 630 })], note: "sabah" }), ed2 = GD.dayDiff(K, D0, { blocks: [Object.assign({}, B1, { t: "MATH 119" })], note: "sabah" });
const both = GDStore.applyPatch(GDStore.applyPatch(D0, ed1), ed2);
eq("the same block edited on both: stored twice, read once (the later edit)", [both.blocks.length, GD.dedupeBlocks(both.blocks).map((b) => b.t), GD.blocksForDay(both, [], K).length], [2, ["MATH 119"], 1]);
const heal = GD.dayDiff(K, both, { blocks: GD.dedupeBlocks(both.blocks), note: "sabah" });
eq("the next save removes the extra copy", GDStore.applyPatch(both, heal).blocks.length, 1);
eq("apply: a missing document is created from the patch", GDStore.applyPatch(null, { date: K, note: "", arrays: { skip: { remove: ["x"], add: ["r1"] } } }), { date: K, note: "", skip: ["r1"] });
/* place a task in the first free gap that fits its estimate; a day's load */
const BUSY = [{ s: 540, e: 600 }, { s: 630, e: 720 }];   /* 09-10, 10:30-12 */
eq("first fit: a 30-minute task goes in the 10:00-10:30 gap, a 45-minute one after 12:00", [GD.firstFreeSlot(BUSY, 9, 22, null, 30), GD.firstFreeSlot(BUSY, 9, 22, null, 45)], [{ s: 600, e: 630 }, { s: 720, e: 765 }]);
eq("first fit: from now on today (rounded up to the quarter), before the day range starts it waits", [GD.firstFreeSlot(BUSY, 9, 22, 12 * 60 + 5, 60), GD.firstFreeSlot([], 9, 22, 7 * 60, 60)], [{ s: 735, e: 795 }, { s: 540, e: 600 }]);
eq("first fit: nothing when it does not fit before the end of the day range, or without a length", [GD.firstFreeSlot([], 9, 22, 21 * 60 + 10, 60), GD.firstFreeSlot(BUSY, 9, 22, null, 0)], [null, null]);
const LT = [{ est: 60 }, { est: 90, done: true }, { est: "30" }, { title: "no estimate" }, { est: 45, blk: "b1" }, { est: 0 }, { est: 15, blk: "-" }];
eq("day load: open tasks with an estimate against the free time (one placed in a block is left out)", GD.dayLoad(LT, [Object.assign({ id: "b1" }, BUSY[0]), BUSY[1]], 9, 13, null), { est: 105, count: 3, free: 90, over: true });
eq("day load: a task whose block was deleted counts again", GD.dayLoad([{ est: 45, blk: "b1" }], BUSY, 9, 13, null).est, 45);
eq("day load: on today only the time from now counts", GD.dayLoad(LT.slice(0, 4), BUSY, 9, 13, 12 * 60 + 20), { est: 90, count: 2, free: 30, over: true });
/* grades: the numbers of the metugpa.com worked example (2.65 / 62 credits, three new courses and a retake) */
const GR = { base: { cgpa: 2.65, credits: 62 }, terms: [{ courses: [
  { credit: 3, grade: "AA" }, { credit: 3, grade: "BB" }, { credit: 3, grade: "CB" }, { credit: 3, grade: "BA", old: "FF" }] }] };
const gs = GD.gpaStats(GR, false);
eq("grades: term GPA counts the retaken course at its new grade (3.25)", GD.round2(gs.terms[0].gpa), 3.25);
eq("grades: CGPA replaces the old grade and adds no credit for the retake (2.86 over 71 credits)", [GD.round2(gs.cgpa), gs.credits], [2.86, 71]);
eq("grades: excluded letters and zero-credit courses are left out", GD.round2(GD.gpaStats({ terms: [{ courses: [{ credit: 4, grade: "AA" }, { credit: 3, grade: "S" }, { credit: 3, grade: "W" }, { credit: 0, grade: "FF" }, { credit: 2, grade: "CC" }] }] }).cgpa), 3.33);
eq("grades: NA counts as zero", GD.round2(GD.gpaStats({ terms: [{ courses: [{ credit: 3, grade: "AA" }, { credit: 3, grade: "NA" }] }] }).cgpa), 2);
eq("grades: no data gives null", [GD.gpaStats({ terms: [] }).cgpa, GD.gpaStats(null).credits], [null, 0]);
/* a retake whose first attempt is in the list (same name, even with another credit): the old attempt leaves the CGPA */
const rt = { terms: [{ courses: [{ name: "Math119", credit: 5, grade: "DD" }, { name: "Eng101", credit: 4, grade: "CC" }] }, { courses: [{ name: "MATH 119", credit: 4, grade: "BB", old: "DD" }] }] };
const rs = GD.gpaStats(rt, false);
eq("grades: a listed first attempt is replaced by the retake (name match, new credit counts)", [GD.round2(rs.cgpa), rs.credits, GD.round2(rs.terms[0].gpa), GD.round2(rs.terms[1].gpa)], [2.5, 8, 1.44, 3]);
eq("grades: a third attempt replaces the second, not the first again", GD.gpaStats({ terms: [{ courses: [{ name: "X", credit: 3, grade: "FF" }] }, { courses: [{ name: "X", credit: 3, grade: "DD", old: "FF" }] }, { courses: [{ name: "x", credit: 3, grade: "AA", old: "DD" }] }] }).credits, 3);
eq("grades: same name without an old grade is not treated as a retake", GD.gpaStats({ terms: [{ courses: [{ name: "Seçmeli", credit: 3, grade: "AA" }, { name: "Seçmeli", credit: 3, grade: "CC" }] }] }).credits, 6);
const sc = { terms: [{ courses: [{ credit: 3, grade: "AA" }, { credit: 3, grade: "", scn: "BB" }, { credit: 4, grade: "CC", scn: "AA" }] }] };
eq("grades: scenario fills ungraded courses and overrides real ones", [GD.round2(GD.gpaStats(sc, false).cgpa), GD.round2(GD.gpaStats(sc, true).cgpa), GD.gpaStats(sc, false).open, GD.gpaStats(sc, true).open], [2.86, 3.7, 3, 0]);
/* retake table: what a retake with a given letter would do to the CGPA (new grade replaces the old, no extra credit) */
const rg = GD.retakeGains(GD.gpaStats({ base: { cgpa: 3, credits: 30 }, terms: [{ courses: [{ name: "A", credit: 4, grade: "DD" }, { name: "B", credit: 3, grade: "FF" }, { name: "C", credit: 3, grade: "BA" }, { name: "D", credit: 2, grade: "S" }] }] }), "BB");
eq("retake: only courses below the chosen letter, largest CGPA gain first", rg.map((r) => [r.name, r.grade, GD.round2(r.gain), GD.round2(r.cgpa)]), [["B", "FF", 0.23, 2.84], ["A", "DD", 0.2, 2.81]]);
eq("retake: same gain puts the lower grade first", GD.retakeGains(GD.gpaStats({ terms: [{ courses: [{ name: "X", credit: 2, grade: "CC" }, { name: "Y", credit: 1, grade: "FF" }] }] }), "AA").map((r) => r.name), ["Y", "X"]);
eq("retake: a course already replaced by a later attempt is not offered again", GD.retakeGains(GD.gpaStats(rt), "AA").map((r) => [r.name, r.grade]), [["Eng101", "CC"], ["MATH 119", "BB"]]);
eq("retake: nothing to show without grades or with an unknown letter", [GD.retakeGains(GD.gpaStats({ terms: [] }), "AA"), GD.retakeGains(gs, "S")], [[], []]);
const na = GD.neededAverage(GD.gpaStats({ base: { cgpa: 2.5, credits: 60 }, terms: [{ courses: [{ credit: 20, grade: "" }] }] }, false), 2.7);
eq("grades: average needed on the open credits to end on a target CGPA", [na.state, GD.round2(na.needed), GD.letterFor(na.needed)], ["possible", 3.3, "BA"]);
eq("grades: target states", [GD.neededAverage(GD.gpaStats({ base: { cgpa: 3.9, credits: 100 }, terms: [{ courses: [{ credit: 10, grade: "" }] }] }), 3.5).state, GD.neededAverage(GD.gpaStats({ base: { cgpa: 1.5, credits: 100 }, terms: [{ courses: [{ credit: 5, grade: "" }] }] }), 3.5).state, GD.neededAverage(GD.gpaStats({ base: { cgpa: 3, credits: 10 }, terms: [{ courses: [{ credit: 3, grade: "AA" }] }] }), 3.5).state], ["reached", "impossible", "none"]);
eq("grades: honour labels", [GD.honorOf(3.5), GD.honorOf(3.2), GD.honorOf(2.99), GD.honorOf(null)], ["Yüksek onur", "Onur", null, null]);
/* fit-to-window layout: desktop windows incl. tall / zoomed-out ones; not phones, not absurdly tall viewports */
eq("fitsScreen", [GD.fitsScreen(1280, 720), GD.fitsScreen(1920, 940), GD.fitsScreen(2560, 1420), GD.fitsScreen(2844, 1578), GD.fitsScreen(3200, 1775), GD.fitsScreen(390, 844), GD.fitsScreen(1024, 768), GD.fitsScreen(1280, 650), GD.fitsScreen(5200, 3000)], [true, true, true, true, true, false, false, false, false]);
eq("fitHourHeight: divided, clamped, and nothing to do for a tiny box", [GD.fitHourHeight(900, 18, 36, 130), GD.fitHourHeight(400, 18, 36, 130), GD.fitHourHeight(3000, 18, 36, 130), GD.fitHourHeight(100, 18, 36, 130), GD.fitHourHeight(900, 0, 36, 130)], [50, 36, 130, null, null]);
/* greeting, day progress, category icons */
eq("greeting by hour", [4, 5, 11, 12, 17, 18, 21, 22, 0].map(GD.greeting), ["İyi geceler", "Günaydın", "Günaydın", "İyi günler", "İyi günler", "İyi akşamlar", "İyi akşamlar", "İyi geceler", "İyi geceler"]);
eq("dayProgress counts tasks and ticked habits", [GD.dayProgress([{ done: true }, { done: false }], [{ id: "h1" }, { id: "h2" }], { h1: true }), GD.dayProgress([], [], {})], [{ done: 2, total: 4, pct: 50 }, { done: 0, total: 0, pct: null }]);
eq("catIcon from the category name", ["Ders", "Spor", "Kulüp / İş", "Kişisel", "Diğer", "Sınav çalışması"].map(GD.catIcon), ["book", "dumbbell", "bag", "heart", "dot", "book"]);
/* next up */
const NB = [{ id: "x", t: "Sonra", s: 840, e: 900 }, { id: "y", t: "Şimdi", s: 600, e: 660 }, { id: "z", t: "Çakışan", s: 630, e: 700 }];
const NT = [{ id: "a", date: "2026-10-16", done: false, kind: "normal" }, { id: "b", date: "2026-10-16", done: true, kind: "normal" }, { id: "q", title: "Quiz", date: "2026-10-17", done: false, kind: "sinav" }, { id: "far", date: "2026-10-30", done: false, kind: "sinav" }];
const nu = (h, m) => GD.nextUp({ now: new Date(2026, 9, 16, h, m), today: "2026-10-16", blocks: NB, tasks: NT, keyKinds: ["sinav", "teslim"] });
eq("nextUp: block in progress, then the next one (overlaps are skipped)", [nu(10, 30).current.id, nu(10, 30).minsLeft, nu(10, 30).next.id, nu(10, 30).minsUntil], ["y", 30, "x", 210]);
eq("nextUp: before the first block there is no current", [nu(9, 0).current, nu(9, 0).next.id, nu(9, 0).minsUntil], [null, "y", 60]);
eq("nextUp: after the last block", [nu(15, 30).current, nu(15, 30).next, nu(15, 30).minsLeft], [null, null, null]);
eq("nextUp: task counts of today and the next highlighted task", [nu(9, 0).open, nu(9, 0).done, nu(9, 0).key.t.id, nu(9, 0).key.days], [1, 1, "q", 1]);
eq("nextUp: nothing to show", GD.nextUp({ now: new Date(2026, 9, 16, 9, 0), today: "2026-10-16" }).key, null);
/* reminders */
const RB = [{ id: "b1", t: "STAT 363", s: 640, loc: "MM-101" }];
const at = (h, m) => new Date(2026, 9, 16, h, m);
const dr = (extra) => GD.dueReminders(Object.assign({ now: at(10, 31), today: "2026-10-16", blocks: RB, keyTasks: [], lead: 10, fired: {} }, extra));
eq("reminder: block 9 minutes ahead", dr({}).map((x) => [x.id, x.title, x.body]), [["b:2026-10-16:b1", "STAT 363", "9 dk sonra · 10:40 · MM-101"]]);
eq("reminder: too early / already started", [dr({ now: at(10, 29) }).length, dr({ now: at(10, 41) }).length, dr({ now: at(10, 40) })[0].body.startsWith("şimdi")], [0, 0, true]);
eq("reminder: shown once (fired) and lead 0 = off", [dr({ fired: { "b:2026-10-16:b1": 1 } }).length, dr({ lead: 0 }).length], [0, 0]);
const KT = [{ id: "e1", title: "Quiz", date: "2026-10-16", kind: "sinav" }, { id: "e2", title: "Rapor", date: "2026-10-17", kind: "teslim" }];
eq("reminder: highlighted task due today from 08:00", [dr({ now: at(7, 59), blocks: [], keyTasks: KT }).length, dr({ now: at(8, 0), blocks: [], keyTasks: KT }).map((x) => x.id)], [0, ["k:e1:m"]]);
eq("reminder: tomorrow's one comes the evening before, after 20:00", [dr({ now: at(19, 59), blocks: [], keyTasks: [KT[1]] }).length, dr({ now: at(20, 0), blocks: [], keyTasks: [KT[1]], kindName: () => "Teslim" }).map((x) => [x.id, x.title, x.body])], [0, [["k:e2:e", "Teslim: Rapor", "Yarın"]]]);
/* end of term */
const SER = [{ id: "a", from: "2026-09-01", until: null }, { id: "b", from: "2026-09-01", until: "2026-10-20" }, { id: "c", from: "2026-09-01", until: "2026-10-10" }];
eq("activeSeries: no end date or ending on/after the day", GD.activeSeries(SER, "2026-10-16").map((r) => r.id), ["a", "b"]);
eq("activeSeries: the end day itself still counts", GD.activeSeries(SER, "2026-10-20").map((r) => r.id), ["a", "b"]);
const OT = [
  { id: "1", done: true, date: "2026-07-01" }, { id: "2", done: true, date: null, doneAt: new Date("2026-06-01T12:00:00").getTime() },
  { id: "3", done: true, date: "2026-10-01" }, { id: "4", done: false, date: "2026-06-01" }, { id: "5", done: true, date: null, doneAt: null, createdAt: new Date("2026-05-01T12:00:00").getTime() },
  { id: "6", done: true, virtual: true, date: "2026-01-01" }, { id: "7", done: true, date: null }
];
eq("oldDoneTasks: finished and older than the cutoff only", GD.oldDoneTasks(OT, "2026-09-01").map((t) => t.id), ["1", "2", "5"]);
/* statistics */
const SI = {
  tasks: [{ done: true, doneAt: new Date("2026-10-14T12:00:00").getTime() }, { done: true, doneAt: new Date("2026-10-14T18:00:00").getTime() }, { done: true, doneAt: new Date("2026-10-10T12:00:00").getTime() }, { done: false, doneAt: null }, { done: true }],
  focus: [{ date: "2026-10-14", mins: 25, cat: "ders" }, { date: "2026-10-15", mins: 50, cat: "ders" }, { date: "2026-10-15", mins: 25, cat: "kisisel" }, { date: "2026-10-01", mins: 99, cat: "ders" }],
  logs: { "2026-10-13": { h1: true }, "2026-10-14": { h1: true, h2: true }, "2026-10-15": { h1: false } },
  habits: [{ id: "h1", name: "Spor", target: 7 }, { id: "h2", name: "Kitap", target: 3 }]
};
const SR = GD.statsRange(SI, "2026-10-11", "2026-10-17");
eq("stats: days in range", [SR.days.length, SR.days[0], SR.days[6]], [7, "2026-10-11", "2026-10-17"]);
eq("stats: focus per day / total / category (out-of-range ignored)", [SR.focusByDay, SR.focusTotal, SR.byCat], [{ "2026-10-14": 25, "2026-10-15": 75 }, 100, { ders: 75, kisisel: 25 }]);
eq("stats: tasks done per day (needs doneAt, in range)", [SR.tasksByDay, SR.tasksTotal], [{ "2026-10-14": 2 }, 2]);
eq("stats: active days", SR.activeDays, 3);
eq("stats: daily habit rate = done days / days", [SR.habits[0].done, SR.habits[0].expected, Math.round(SR.habits[0].rate * 100)], [2, 7, 29]);
eq("stats: weekly habit expects target per 7 days", [SR.habits[1].done, SR.habits[1].expected, Math.round(SR.habits[1].rate * 100)], [1, 3, 33]);
eq("stats: a habit is not expected before it existed", GD.statsRange({ habits: [{ id: "h1", name: "x", target: 7, createdAt: new Date("2026-10-15T09:00:00").getTime() }], logs: {} }, "2026-10-11", "2026-10-17").habits[0].expected, 3);
eq("stats: empty input", [GD.statsRange({}, "2026-10-11", "2026-10-12").focusTotal, GD.statsRange({}, "2026-10-11", "2026-10-12").habitRate], [0, null]);
/* sub-tasks and notes */
const WS = [
  { id: "n1", title: "Rapor", note: "Hocaya mail at", subs: [{ t: "Giriş yaz", d: true }, { t: "Kaynakça ekle", d: false }, { t: "Son okuma", d: false }], date: "2026-10-20", done: false, createdAt: 1 },
  { id: "n2", title: "Market", date: null, done: false, createdAt: 2 }
];
eq("subProgress counts done / total", [GD.subProgress(WS[0]), GD.subProgress(WS[1]), GD.subProgress(null)], [{ done: 1, total: 3 }, { done: 0, total: 0 }, { done: 0, total: 0 }]);
eq("search also looks in notes and sub-tasks", [ids(GD.searchTasks(WS, "kaynakca", "all", TODAY)), ids(GD.searchTasks(WS, "hocaya", "all", TODAY)), ids(GD.searchTasks(WS, "rapor kaynakca", "all", TODAY))], [["n1"], ["n1"], ["n1"]]);
/* recurring tasks */
const RT = [
  { id: "s1", title: "Spor", cat: "kisisel", kind: "normal", dow: [1, 3], from: "2026-10-12", until: null, doneOn: { "2026-10-14": true }, skip: ["2026-10-19"], createdAt: 5 },
  { id: "s2", title: "Rapor", cat: "ders", kind: "teslim", dow: [5], from: "2026-10-16", until: "2026-10-23", createdAt: 6 }
];
const occ = GD.expandRecurringTasks(RT, "2026-10-12", "2026-10-26");
eq("recurring tasks: one per matching day, skips and from/until respected", occ.map((x) => x.id),
  ["r:s1:2026-10-12", "r:s1:2026-10-14", "r:s1:2026-10-21", "r:s1:2026-10-26", "r:s2:2026-10-16", "r:s2:2026-10-23"]);
eq("recurring tasks: done comes from doneOn", occ.filter((x) => x.done).map((x) => x.id), ["r:s1:2026-10-14"]);
eq("recurring tasks: virtual fields", [occ[0].virtual, occ[0].rid, occ[0].date, occ[0].kind, occ[0].imp], [true, "s1", "2026-10-12", "normal", false]);
eq("recurring tasks: empty / bad input", [GD.expandRecurringTasks(null, "2026-10-12", "2026-10-13"), GD.expandRecurringTasks(RT, "2026-10-13", "2026-10-12")], [[], []]);
eq("parseVirtualId", [GD.parseVirtualId("r:abc:2026-10-12"), GD.parseVirtualId("t123"), GD.parseVirtualId("r:a:b:2026-10-12")], [{ rid: "abc", date: "2026-10-12" }, null, { rid: "a:b", date: "2026-10-12" }]);
const past = GD.expandRecurringTasks(RT, "2026-10-12", "2026-10-14");
eq("a missed recurring task is never overdue", [GD.overdue(past, TODAY).length, ids(GD.visibleTasks(past, TODAY, TODAY))], [0, []]);
/* task search / status filter */
const ST = [
  { id: "a", title: "Matematik ödevi", date: "2026-10-20", done: false, createdAt: 2 },
  { id: "b", title: "MATEMATİK quiz", date: "2026-10-18", done: false, createdAt: 3 },
  { id: "c", title: "Fizik ödevi", date: null, done: false, createdAt: 1 },
  { id: "d", title: "Matematik tekrar", date: "2026-10-10", done: true, createdAt: 4 },
  { id: "e", title: "Çalışma ışığı", date: "2026-10-12", done: false, createdAt: 5 }
];
eq("search: all words, case + Turkish letters ignored", ids(GD.searchTasks(ST, "matematik", "all", TODAY)), ["b", "a", "d"]);
eq("search: open ones first, then by date", ids(GD.searchTasks(ST, "odevi", "all", TODAY)), ["a", "c"]);
eq("search: two words must both match", ids(GD.searchTasks(ST, "matematik quiz", "all", TODAY)), ["b"]);
eq("search: ı/ş/ç folded", ids(GD.searchTasks(ST, "calisma isigi", "all", TODAY)), ["e!"]);
eq("search: status open", ids(GD.searchTasks(ST, "matematik", "open", TODAY)), ["b", "a"]);
eq("search: status done", ids(GD.searchTasks(ST, "matematik", "done", TODAY)), ["d"]);
eq("search: empty query gives nothing", GD.searchTasks(ST, "  ", "all", TODAY), []);
eq("status filter on day list", ids(GD.statusFilter(GD.visibleTasks(T, TODAY, TODAY), "done")), []);
eq("overdue list", GD.overdue(T, TODAY).map((t) => t.id), ["t2"]);
eq("upcoming 14 days, by date", GD.upcoming(T, TODAY, 14).map((t) => t.id), ["t7", "t6"]);
eq("open tasks on a day", GD.openCountByDay(T, "2026-10-14"), 1);
eq("days-left text", [GD.untilText(TODAY, TODAY), GD.untilText(TODAY, "2026-10-17"), GD.untilText(TODAY, "2026-10-20"), GD.untilText(TODAY, "2026-10-14")],
  ["bugün", "yarın", "4 gün kaldı", "2 gün geçti"]);

/* 7) habits */
{
  const logs = {
    "2026-10-13": { h: true, s: true },
    "2026-10-14": { h: true },
    "2026-10-15": { h: true, s: true },
    "2026-10-16": {}
  };
  eq("streak: not done today, counts 3 incl. yesterday", GD.streak(logs, "h", TODAY), 3);
  logs["2026-10-16"] = { h: true };
  eq("streak: 4 once done today", GD.streak(logs, "h", TODAY), 4);
  eq("streak breaks on a gap", GD.streak(logs, "s", TODAY), 1);
  eq("weekly count (Mon-Sun)", GD.weekCount(logs, "s", TODAY), 2);
  eq("weekly target progress", GD.habitProgress(logs, { id: "s", target: 3 }, TODAY), { mode: "weekly", count: 2, target: 3, weeks: 0 });
  eq("daily progress", GD.habitProgress(logs, { id: "h", target: 7 }, TODAY), { mode: "daily", streak: 4 });
  eq("no target = daily", GD.habitProgress(logs, { id: "h" }, TODAY).mode, "daily");
  const lw = {
    "2026-09-29": { s: true }, "2026-10-01": { s: true },  // 2 weeks ago: 2
    "2026-10-06": { s: true }, "2026-10-08": { s: true },  // last week: 2
    "2026-10-13": { s: true }                               // this week: 1 (ongoing)
  };
  eq("weekly streak: counts from last week if this week isn't done", GD.weekStreak(lw, "s", TODAY, 2), 2);
  eq("weekly streak: a missed week breaks it", GD.weekStreak(lw, "s", TODAY, 3), 0);
}

/* 7b) week / month */
eq("days of the week", GD.weekDays(TODAY), ["2026-10-12", "2026-10-13", "2026-10-14", "2026-10-15", "2026-10-16", "2026-10-17", "2026-10-18"]);
eq("start of month", GD.monthStart(TODAY), "2026-10-01");
eq("add month", GD.addMonths(TODAY, 1), "2026-11-16");
eq("add month: Jan 31 → Feb 28", GD.addMonths("2027-01-31", 1), "2027-02-28");
eq("add month: leap year", GD.addMonths("2028-01-31", 1), "2028-02-29");
eq("subtract month: previous year", GD.addMonths("2026-01-15", -1), "2025-12-15");
eq("add month: 12 months", GD.addMonths(TODAY, 12), "2027-10-16");
{
  const g = GD.monthGrid(TODAY);
  eq("month grid has 42 days", g.length, 42);
  eq("Oct 2026 grid starts Mon 28 Sep", g[0], "2026-09-28");
  eq("last day of the grid", g[41], "2026-11-08");
  eq("first cell when the 1st is a Monday", GD.monthGrid("2026-06-10")[0], "2026-06-01");
}
eq("ISO week: 16 Oct 2026 = 42", GD.isoWeek(TODAY), 42);
eq("ISO week: 1 Jan 2027 (Fri) = 53", GD.isoWeek("2027-01-01"), 53);
eq("ISO week: 4 Jan 2027 = 1", GD.isoWeek("2027-01-04"), 1);
eq("ISO week: 29 Dec 2025 = 1", GD.isoWeek("2025-12-29"), 1);
eq("week label same month", GD.weekLabel(TODAY), "12–18 Ekim");
eq("week label across months", GD.weekLabel("2026-09-30"), "28 Eylül – 4 Ekim");
eq("week label across years", GD.weekLabel("2026-12-30"), "28 Aralık 2026 – 3 Ocak 2027");
{
  const s = GD.daySummary({ blocks: [{ id: "b", s: 540, e: 600, t: "x", c: "is" }], note: " ", skip: [] }, rec, T, "2026-10-19");
  eq("day summary: one-off + weekly block", s.blocks.map((b) => b.id), ["b", "r1"]);
  eq("day summary: planned time", s.mins, 60 + 110);
  eq("day summary: blank note doesn't count", s.note, false);
  const s2 = GD.daySummary(null, [], T, "2026-10-20");
  eq("day summary: exam", [s2.key.map((t) => t.id), s2.open, s2.done], [["t6"], 1, 0]);
}

/* 7c) settings */
{
  const d = GD.normalizeSettings(null);
  eq("default categories", d.cats.map((c) => c.id), ["ders", "is", "kisisel"]);
  eq("default highlighted kinds", d.kinds.filter((k) => k.key).map((k) => k.id), ["teslim", "sinav"]);
  const s = GD.normalizeSettings({
    cats: [{ id: "okul", name: "  Okul ", color: "pink" }, { id: "okul", name: "çift" }, { id: "bad id!", name: "x" }, { id: "spor", name: "", color: "neon" }],
    kinds: [{ id: "odev", name: "Ödev", color: "teal", key: true }, { id: "normal", name: "Yapılacak", key: true }],
    defaultCat: "yok", dayStart: 8, dayEnd: 22, upcomingDays: 30, accent: "pink"
  });
  eq("kategori temizleme", s.cats, [{ id: "okul", name: "Okul", color: "pink" }, { id: "spor", name: "spor", color: "slate" }]);
  eq("normal kind goes first, can be highlighted", s.kinds.map((k) => [k.id, k.key]), [["normal", true], ["odev", true]]);
  eq("normal kind can be renamed", s.kinds[0].name, "Yapılacak");
  eq("missing default category → first one", s.defaultCat, "okul");
  eq("hour range / upcoming / color", [s.dayStart, s.dayEnd, s.upcomingDays, s.accent], [8, 22, 30, "pink"]);
  const bad = GD.normalizeSettings({ cats: [], kinds: "x", dayStart: 10, dayEnd: 14, upcomingDays: 9, accent: "neon" });
  eq("invalid values fall back to defaults", [bad.cats.length, bad.kinds.length, bad.dayStart, bad.dayEnd, bad.upcomingDays, bad.accent], [3, 3, 6, 24, 14, "violet"]);
  eq("normal kind added if missing", GD.normalizeSettings({ kinds: [{ id: "quiz", name: "Quiz", key: true }] }).kinds.map((k) => k.id), ["normal", "quiz"]);
  eq("upcoming with highlighted kinds", GD.upcoming([{ id: "a", kind: "odev", date: TODAY }, { id: "b", kind: "sinav", date: TODAY }], TODAY, 7, ["odev"]).map((t) => t.id), ["a"]);
  GD.setDayRange(8, 22);
  eq("hour range: early block rejected", GD.blockError(420, 480, "x"), "Çizelge 08:00'da başlıyor.");
  eq("hour range: late block rejected", GD.blockError(1300, 1350, "x"), "Bitiş en geç 22:00 olabilir.");
  eq("hour range in GD", [GD.DAY_START, GD.DAY_END], [8, 22]);
  GD.setDayRange(6, 24);
}

/* 7d) quick add (today: Fri 16 Oct 2026) */
{
  const S = GD.normalizeSettings({ kinds: [{ id: "normal", name: "Görev" }, { id: "teslim", name: "Teslim", key: true }, { id: "sinav", name: "Sınav", key: true }, { id: "k_q", name: "Quiz", key: true }] });
  const P = (s, base) => GD.parseQuick(s, TODAY, base || TODAY, S.cats, S.kinds);
  const pick = (r, keys) => keys.map((k) => r[k]);
  eq("tomorrow time range category → block", pick(P("yarın 14:00-15:30 Matematik #ders"), ["type", "title", "date", "s", "e", "cat"]), ["block", "Matematik", "2026-10-17", 840, 930, "ders"]);
  eq("day name + kind → task", pick(P("cuma STAT quiz !sınav"), ["type", "title", "date", "kind"]), ["task", "STAT quiz", "2026-10-16", "sinav"]);
  eq("pazartesi = gelecek pazartesi", P("pazartesi sunum").date, "2026-10-19");
  eq("next week Friday", P("haftaya cuma rapor").date, "2026-10-23");
  eq("next week alone = +7", P("haftaya toplantı").date, "2026-10-23");
  eq("short day name: çar", P("çar 9:30 kahve").date, "2026-10-21");
  eq("suffixed day name: cuma'ya", P("cuma'ya kadar ödev").date, "2026-10-16");
  eq("kind + time → task and block", pick(P("haftaya pzt 10:00 sunum !teslim"), ["type", "date", "s", "e", "kind"]), ["both", "2026-10-19", 600, 660, "teslim"]);
  eq("weekly", pick(P("her pzt çar 10:40-12:30 STAT 311 #ders"), ["type", "dow", "s", "e", "title"]), ["recurring", [1, 3], 640, 750, "STAT 311"]);
  eq("weekly with 've'", P("her salı ve perşembe 13:40-15:30 MATH 219").dow, [2, 4]);
  eq("weekdays", P("hafta içi 08:00 koşu").dow, [1, 2, 3, 4, 5]);
  eq("days without a time: a recurring task", pick(P("her salı spor #kişisel"), ["ok", "type", "dow", "title", "cat", "s", "date"]), [true, "rtask", [2], "spor", "kisisel", null, null]);
  eq("... several days, every day, weekdays", [P("her pzt ve çar yoga").dow, P("her gün kitap oku").dow.length, P("hafta içi erken kalk").dow], [[1, 3], 7, [1, 2, 3, 4, 5]]);
  eq("... a place and a duration stay in the title", pick(P("her salı spor @salon 45dk"), ["title", "loc"]), ["spor @salon (45 dk)", ""]);
  eq("... with a time it is still a weekly block", pick(P("her salı 14:00 spor"), ["type", "s", "e", "title"]), ["recurring", 840, 900, "spor"]);
  eq("... only the days: a title is asked for", P("her salı").error, "Başlık yaz.");
  eq("in N days", pick(P("kitap iade 3 gün sonra"), ["date", "title"]), ["2026-10-19", "kitap iade"]);
  eq("in 2 weeks", P("vize 2 hafta sonra !sınav").date, "2026-10-30");
  eq("day after tomorrow", P("öbür gün market").date, "2026-10-18");
  eq("'16 ekim' form", P("5 kasım teslim !teslim").date, "2026-11-05");
  eq("month abbreviation", P("12 ara final !sınav").date, "2026-12-12");
  eq("past date → next year", P("3 ocak kayıt").date, "2027-01-03");
  eq("dotted date 20.10", P("20.10 kulüp toplantısı").date, "2026-10-20");
  eq("slashed date", P("2/11 seminer").date, "2026-11-02");
  eq("dotted time 14.30 (second number > 12)", pick(P("14.30 ders"), ["s", "date"]), [870, "2026-10-16"]);
  eq("date with year", P("1.3.2027 başvuru").date, "2027-03-01");
  eq("duration: 90dk", pick(P("16:00 kodlama 90dk"), ["s", "e"]), [960, 1050]);
  eq("duration: 2 saat", pick(P("saat 9 kütüphane 2 saat"), ["s", "e", "title"]), [540, 660, "kütüphane"]);
  eq("a duration without a time is the task's estimate", ["30 dk kitap oku", "yarın 1,5 saat proje raporu", "ödev ~45dk", "ödev ~45 dk", "kitap oku"].map((q) => pick(P(q), ["type", "title", "est"])),
    [["task", "kitap oku", 30], ["task", "proje raporu", 90], ["task", "ödev", 45], ["task", "ödev", 45], ["task", "kitap oku", null]]);
  eq("with a time it is the block's length, not an estimate", pick(P("16:00 kodlama 90dk"), ["type", "est"]), ["block", undefined]);
  eq("time range 'saat 14-16'", pick(P("saat 14-16 lab"), ["s", "e", "title"]), [840, 960, "lab"]);
  eq("undated task = selected day", P("market", "2026-10-20").date, "2026-10-20");
  eq("category prefix: #kul", P("toplantı #kul").cat, "is");
  eq("category with Turkish letters: #kisisel", P("berber #kisisel").cat, "kisisel");
  eq("new kind: !quiz", P("cuma !quiz bölüm 3").kind, "k_q");
  eq("unknown category warning", P("x #yok").warnings.length, 1);
  eq("empty title error", P("yarın 14:00").error, "Başlık yaz.");
  eq("empty input", P("   ").ok, false);
  eq("numbers stay in the title", P("STAT 311 ödev 2").title, "STAT 311 ödev 2");
  eq("@yer", pick(P("her pzt çar 10:40-12:30 STAT 311 @MM-101 #ders"), ["type", "title", "loc", "cat"]), ["recurring", "STAT 311", "MM-101", "ders"]);
  eq("place carried on a weekly block", GD.blocksForDay(null, [{ id: "r", t: "x", c: "ders", s: 600, e: 660, dow: [5], loc: "U-203" }], TODAY)[0].loc, "U-203");
}
{
  const s = GD.normalizeSettings({ focusMins: 50, breakMins: 10 });
  eq("focus settings", [s.focusMins, s.breakMins], [50, 10]);
  eq("invalid focus → default", [GD.normalizeSettings({ focusMins: 7 }).focusMins, GD.normalizeSettings({ breakMins: 99 }).breakMins], [25, 5]);
}

/* 7e) highlighted task ↔ class block */
{
  const D = "2026-11-05";
  const bl = [
    { id: "r1", t: "Stat363", s: 520, e: 630 }, { id: "r2", t: "Stat365", s: 760, e: 870 },
    { id: "r3", t: "Stat363 Recit", s: 940, e: 1050 }, { id: "x", t: "Kahve", s: 700, e: 720 }
  ];
  const kk = ["sinav", "teslim", "k_q"];
  const tk = [
    { id: "a", title: "Stat363 Quiz", kind: "k_q", date: D },
    { id: "b", title: "STAT 363 recit quiz", kind: "k_q", date: D },
    { id: "c", title: "Proje teslimi", kind: "teslim", date: D, blk: "r2" },
    { id: "d", title: "Stat365 ödev", kind: "normal", date: D },
    { id: "e", title: "Stat365 vize", kind: "sinav", date: D, blk: "-" },
    { id: "f", title: "Stat365 vize", kind: "sinav", date: "2026-11-06" }
  ];
  const L = GD.linkKeyTasks(bl, tk, D, kk);
  eq("name match: Stat363 Quiz → Stat363", L.byTask.a && L.byTask.a.id, "r1");
  eq("longest match: 'stat363recit' → Recit block", L.byTask.b && L.byTask.b.id, "r3");
  eq("manual link wins", L.byTask.c && L.byTask.c.id, "r2");
  eq("normal task not linked", L.byTask.d, undefined);
  eq("'-' disables linking", L.byTask.e, undefined);
  eq("other day not linked", L.byTask.f, undefined);
  eq("list per block", Object.keys(L.byBlock).sort(), ["r1", "r2", "r3"]);
  const L2 = GD.linkKeyTasks(bl, [{ id: "n1", title: "slaytları getir", kind: "normal", date: D, blk: "r3" }, { id: "n2", title: "Stat363 notları", kind: "normal", date: D }], D, kk);
  eq("normal task linked manually", L2.byTask.n1 && L2.byTask.n1.id, "r3");
  eq("normal task not auto-linked", L2.byTask.n2, undefined);
  /* starring a single task (imp) */
  const im = { id: "i1", title: "Stat363 notları", kind: "normal", imp: true, date: D };
  eq("starred task is highlighted", GD.isKeyTask(im, kk), true);
  eq("unstarred normal task isn't highlighted", GD.isKeyTask({ kind: "normal" }, kk), false);
  eq("starred task linked by name", (GD.linkKeyTasks(bl, [im], D, kk).byTask.i1 || {}).id, "r1");
  eq("starred task in upcoming", GD.upcoming([im, { id: "i2", title: "x", kind: "normal", date: D }], D, 7, kk).map((t) => t.id), ["i1"]);
  eq("starred task in day summary", GD.daySummary(null, [], [im], D, kk).key.map((t) => t.id), ["i1"]);
  eq("highlighting the Task kind includes all", GD.upcoming([{ id: "i3", title: "x", kind: "normal", date: D }], D, 7, ["normal"]).length, 1);
}

/* 8) backup validation */
throws("wrong app", () => GD.normalizeBackup({ app: "kart-takip", data: {} }), /Planner/);
throws("empty", () => GD.normalizeBackup(null), /boş/);
throws("corrupt section", () => GD.normalizeBackup({ app: "planner", data: { tasks: [1, 2] } }), /tasks/);
{
  const n = GD.normalizeBackup({ app: "gun-defteri", data: { tasks: { ok: { title: "a" }, "bad/id": { title: "b" } }, other: { x: {} } } });
  eq("invalid ids and unknown sections dropped", [Object.keys(n.tasks), Object.keys(n).length], [["ok"], 8]);
  eq("yeni adla yedek", Object.keys(GD.normalizeBackup({ app: "planner", data: { habits: { h: { name: "x" } } } }).habits), ["h"]);
}

/* 9) local storage (with a fake localStorage) */
(async () => {
  const mem = {};
  global.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
  global.addEventListener = () => {};
  delete require.cache[require.resolve("../js/store.js")];
  const S = require("../js/store.js").localStore();
  eq("starts empty", S.isEmpty(), true);
  let seen = null;
  S.watch("tasks", (rows) => { seen = rows; });
  await S.set("tasks", "a", { title: "x", createdAt: 1 });
  await S.set("tasks", "b", { title: "y", createdAt: 2 });
  eq("watcher ordered (createdAt desc)", seen.map((r) => r.id), ["b", "a"]);
  await S.update("tasks", "a", { done: true });
  eq("update merges", seen.find((r) => r.id === "a"), { id: "a", title: "x", createdAt: 1, done: true });
  let err = null; await S.update("tasks", "zz", { done: true }).catch((e) => { err = e.code; });
  eq("update on missing document rejected", err, "invalid_argument");
  let docSeen = "unset";
  S.watchDoc("days", TODAY, (d) => { docSeen = d; });
  await S.set("days", TODAY, { date: TODAY, note: "n" });
  eq("day watcher", docSeen.note, "n");
  let range = null;
  S.watchRange("days", "date", "2026-10-12", "2026-10-18", (rows) => { range = rows; });
  await S.set("days", "2026-10-20", { date: "2026-10-20", note: "dışarıda" });
  eq("range watcher: only in-range docs", range.map((r) => r.id), [TODAY]);
  await S.del("tasks", "b");
  eq("silme", seen.map((r) => r.id), ["a"]);
  eq("persisted", JSON.parse(mem["gunDefteri.v1"]).days[TODAY].note, "n");
  const S2 = require("../js/store.js").localStore();
  const dump = await S2.dump();
  eq("data comes back after reopening", Object.keys(dump.tasks), ["a"]);
  const n = await S2.bulk({ tasks: { c: { title: "z" } }, habits: { h: { name: "Spor" } } });
  eq("bulk load count", n, 2);
  eq("after bulk load", Object.keys((await S2.dump()).tasks).sort(), ["a", "c"]);

  console.log((fail ? "✗ " : "✓ ") + pass + " tests passed" + (fail ? ", " + fail + " failed" : ""));
  process.exit(fail ? 1 : 0);
})();
