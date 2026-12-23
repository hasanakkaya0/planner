/* Planner — UI: shared basics, loaded first.
   S    = shared mutable state (tasks, selected day, view, …)
   App  = functions shared between the app-*.js files (each file adds its own with Object.assign(App, …)) */
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const CHECK = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.2 3.2L13 5"/></svg>';
const COLORNAME = { blue: "Mavi", violet: "Mor", green: "Yeşil", amber: "Turuncu", red: "Kırmızı", pink: "Pembe", teal: "Turkuaz", slate: "Gri" };
const ACCENTNAME = { violet: "Mor", blue: "Mavi", green: "Yeşil", pink: "Pembe", orange: "Turuncu" };

const App = {};
const S = {};
S.cfg = GD.normalizeSettings(null);
S.TODAY = GD.key(new Date());
S.sel = S.TODAY;
S.store = null;
S.writable = true;
S.tasks = [];
S.tasksLoaded = false;   /* the first task list has arrived from the store */
S.rtasks = [];
S.habits = [];
S.logs = {};
S.recurring = [];
S.dayDoc = { blocks: [], note: "", skip: [] };
S.dayLoaded = false;
S.dayRaw = {};   /* day key → the day document as last read from the store (null: it does not exist); saveDay writes the change against it */
S.unsubDay = null;
S.pendingNote = null;
S.noteTimer = null;
S.view = "day";
S.rangeDays = {};
S.unsubRange = null;
S.rangeKey = "";
S.pendingOpen = null;
S.dayHH = 54;
S.weekHH = 42;
S.weekDaysCache = [];
S.drag = null;
S.suppressClick = false;
S.focus = null;
S.focusTick = null;
S.audioCtx = null;
S.focusByDay = {};
S.focusByTask = {};
S.modalOnClose = null;
S.modalDirty = null;   /* a window with its own "Kaydet" sets this to () => "are there unsaved changes?" (see askClose) */
S.tlScrolledFor = "";
S.modeHtml = "bağlanıyor…";
S.canExport = false;
S.tSearch = "";
S.tFilter = "all";
S.subsOpen = {};
S.justDone = null;   /* {id, ts}: the thing ticked a moment ago (for the tick animation) */
S.focusRows = [];
S.statsDays = 30;
S.deep = false;   /* the full-screen focus view is open */
S.gradeBase = null;   /* {cgpa, credits} of the "previous total" */
S.gradeTerms = [];    /* [{id, name, courses: [{id, name, credit, grade, old, scn}]}] */

/* Error log: script errors, failed promises and store errors are kept on this device (the last 50) so they can be
   copied from Settings → "Hata kaydı" and sent along with a problem report. Installed here, in the first app file,
   to catch as much as possible. The window that shows it is js/app-errlog.js. */
const ERRLOG_KEY = "gunDefteri.errlog";
function logError(msg, where) {
  try {
    const list = JSON.parse(localStorage.getItem(ERRLOG_KEY) || "[]");
    const m = String(msg || "bilinmeyen hata").slice(0, 300), w = String(where || "").trim().replace(/^at /, "").slice(0, 200), last = list[list.length - 1];
    if (last && last.m === m && last.w === w) { last.n = (last.n || 1) + 1; last.t = new Date().toISOString(); }   /* the same error again: count it */
    else list.push({ t: new Date().toISOString(), m: m, w: w });
    localStorage.setItem(ERRLOG_KEY, JSON.stringify(list.slice(-50)));
  } catch (e) { /* storage full or blocked: nothing to do */ }
}
window.addEventListener("error", (e) => {
  if (!e || (!e.message && !e.error)) return;   /* a resource that failed to load (image, font): not a script error */
  logError(e.message || String(e.error), (e.filename ? e.filename.split("/").pop().split("?")[0] + ":" + e.lineno + ":" + e.colno : "") || (e.error && e.error.stack ? String(e.error.stack).split("\n")[1] : ""));
});
window.addEventListener("unhandledrejection", (e) => {
  const r = e && e.reason;
  logError("İşlem başarısız: " + ((r && (r.message || r.code)) || r), r && r.stack ? String(r.stack).split("\n")[1] : "");
});
App.logError = logError;
