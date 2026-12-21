/* Planner — UI: the error log window (Settings → "Hata kaydı"). The log itself is written by logError in
   app-state.js. The text to copy starts with what helps to understand a report: version, browser, screen, mode.
   Shared mutable state lives on S and shared functions on App (both created in app-state.js). */
(function () {
  "use strict";
  function entries() { try { return JSON.parse(localStorage.getItem(ERRLOG_KEY) || "[]"); } catch (e) { return []; } }
  function version() {
    const s = document.querySelector('script[src*="app-state.js"]'), m = s && /[?&]v=([0-9a-f]+)/.exec(s.src);
    return m ? m[1] : "tek dosya";
  }
  function reportText() {
    const list = entries();
    const head = "Planner hata kaydı · " + new Date().toLocaleString("tr-TR") + "\n" +
      "Sürüm: " + version() + " · Mod: " + String(S.modeHtml || "").replace(/<[^>]*>/g, "") + "\n" +
      "Ekran: " + window.innerWidth + "x" + window.innerHeight + " · " + (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches ? "ana ekrandan (uygulama)" : "tarayıcıda") + "\n" +
      "Tarayıcı: " + navigator.userAgent + "\n";
    if (!list.length) return head + "\nKayıtlı hata yok.";
    return head + "\n" + list.map((x) => new Date(x.t).toLocaleString("tr-TR") + (x.n > 1 ? " (" + x.n + " kez)" : "") + "  " + x.m + (x.w ? "  @ " + x.w : "")).join("\n");
  }
  function openErrLog() {
    const n = entries().length;
    const body = '<p class="info">' + (n ? "Bu cihazda kayıtlı <b>" + n + "</b> hata var (en fazla son 50)." : "Bu cihazda kayıtlı hata yok.") +
      " Bir sorun yaşarsan “Kopyala”ya bas ve sorunu anlatırken yapıştır. Görev ve not içeriğin bu kayda girmez.</p>" +
      '<textarea id="elText" class="errlog" rows="12" readonly aria-label="Hata kaydı">' + esc(reportText()) + "</textarea>";
    const footer = '<button type="submit" class="btn">Kopyala</button>' + (n ? '<button type="button" class="btn-ghost" id="elClear">Temizle</button>' : "") +
      '<span class="sp"></span><button type="button" class="btn-ghost" data-close>Kapat</button>';
    App.openModal("Hata kaydı", body, footer, () => {
      const txt = $("elText").value;
      const done = () => App.toast("Hata kaydı kopyalandı");
      const fallback = () => { $("elText").select(); try { document.execCommand("copy"); done(); } catch (e) { App.mErr("Kopyalanamadı; metni seçip elle kopyala."); } };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, fallback); else fallback();
    }, true);
    if ($("elClear")) App.armed($("elClear"), () => { try { localStorage.removeItem(ERRLOG_KEY); } catch (e) { /* none */ } App.closeModal(); App.toast("Hata kaydı temizlendi"); });
  }

  /* shared with the other app-*.js files */
  Object.assign(App, {
    openErrLog,
    errLogText: reportText
  });
})();
