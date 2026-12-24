/* Planner — UI: "Yenilikler" (what's new). After an update, a returning user sees the big changes once, each with a
   button that opens the feature. New users get the welcome card instead (and are marked as up to date).
   To announce something later: add an entry at the TOP of NEWS (a new id); everybody who has seen an older id sees
   just the newer entries. Settings → Yardım → "Yenilikler" shows the whole list again.
   Shared mutable state lives on S and shared functions on App (both created in app-state.js). */
(function () {
  "use strict";
  const KEY = "gunDefteri.news";

  /* newest first */
  const NEWS = [
    {
      id: "2026-12-24b", date: "24 Aralık 2026", title: "“her salı spor” yazman yeter",
      items: [
        { t: "“her salı spor” yazman yeter", d: "Hızlı eklemeye saat vermeden “her salı spor” ya da “her gün kitap oku” yazarsan tekrarlayan görev olur. Saat yazarsan eskisi gibi haftalık blok olur.", w: "Hızlı ekle" }
      ]
    },
    {
      id: "2026-12-24", date: "24 Aralık 2026", title: "Dersi sadece bu hafta kaydır",
      items: [
        { t: "Dersi sadece bu hafta kaydır", d: "Haftalık bir dersi sürükleyince “Sadece bu hafta” mı “Tüm haftalar” mı diye sorar. Hafta görünümünde başka güne de taşıyabilirsin. Telefonda derse dokunup “Sadece bu hafta”yı işaretle.", w: "Gün ve hafta görünümü" }
      ]
    },
    {
      id: "2026-12-23c", date: "23 Aralık 2026", title: "Telefonda daha az yer kaplayan üst kısım",
      items: [
        { t: "Telefonda daha az yer kaplayan üst kısım", d: "Program ve görevler ekranda daha yukarıda başlıyor. Görevler sekmesinde önce görevlerin, altında Yaklaşanlar var. Temayı Ayarlar’dan değiştirebilirsin.", w: "Telefonda" }
      ]
    },
    {
      id: "2026-12-23b", date: "23 Aralık 2026", title: "Süre yazınca tahmin olsun",
      items: [
        { t: "Süre yazınca tahmin olsun", d: "Hızlı eklemeye “30 dk kitap oku” yazarsan görev 30 dakikalık süre tahminiyle eklenir.", w: "Hızlı ekle" },
        { t: "Haftada görevler hep görünür", d: "Hafta görünümünde saatleri kaydırınca günlerin görev ve sınav satırı yukarıda sabit kalır.", w: "Bilgisayarda, hafta görünümü" }
      ]
    },
    {
      id: "2026-12-23", date: "23 Aralık 2026", title: "İnternet yokken de sağlam",
      items: [
        { t: "İnternet yokken de sağlam", d: "Bağlantı yokken bir bloğu başka güne taşımak, gecikenleri topluca taşımak ve hızlı ekleme artık yarım kalmıyor.", w: "Her yerde" },
        { t: "Ay görünümünde sınavlar", d: "Küçük ekranda da günün en önemli işi (önce sınav ve teslimler) hücrede yazıyor, yanında kaç şey daha olduğu.", w: "Ay görünümü" },
        { t: "Notlar için uyarı", d: "Kaydetmediğin not varken pencereyi yanlışlıkla kapatırsan önce uyarır.", w: "Notlar ve ortalama" }
      ]
    },
    {
      id: "2026-12-22b", date: "22 Aralık 2026", title: "Telefonda alt menü",
      items: [
        { t: "Telefonda alt menü", d: "Program, Görevler ve Rutinler sekmeleri artık ekranın altında, başparmağının yetiştiği yerde. Yazı yazarken klavyeye yer açmak için gizlenir.", w: "Telefonda, gün görünümü" }
      ]
    },
    {
      id: "2026-12-22", date: "22 Aralık 2026", title: "Hata kaydı",
      items: [
        { t: "Hata kaydı", d: "Bir şey ters giderse uygulama hatayı bu cihazda not eder. Sorunu bildirirken “Kopyala”ya basıp metni yapıştırman yeter; sürüm, tarayıcı ve ekran bilgisi de içinde olur.", w: "Ayarlar → Hata kaydı" }
      ]
    },
    {
      id: "2026-12-21b", date: "21 Aralık 2026", title: "Süre tahmini",
      items: [
        { t: "Görevlere süre tahmini", d: "Bir göreve “45 dk”, “2 sa” gibi bir süre ver. Çizelgenin üstünde günün yükü görünür: görevlerin toplam süresi ve günde kalan boş zaman. Sığmıyorsa kırmızı olur.", w: "Görevi aç → Süre tahmini" },
        { t: "Boş aralığa yerleştir", d: "Görev penceresindeki düğme, görevi süresi kadar ilk boş aralığa blok olarak koyar (süre yoksa 1 saat). “Geri al” ile kaldırırsın. Görevi çizelgeye sürüklersen de blok artık süresi kadar olur.", w: "Görevi aç → Boş aralığa yerleştir" }
      ]
    },
    {
      id: "2026-12-21", date: "21 Aralık 2026", title: "Tekrar hesabı ve gecikenler",
      items: [
        { t: "Hangi dersi tekrar alsam?", d: "Notlar penceresinde bir tablo: bir dersi tekrar alıp seçtiğin notu (ör. BB) alırsan GANO'nun kaç olacağı ve ne kadar artacağı. En çok artıran ders en üstte.", w: "Notlar → “Hangi dersi tekrar alsam?”", open: "grades", b: "Notlara git" },
        { t: "Gecikenleri yarına at", d: "Gecikmiş görev şeridinde artık “Yarına” düğmesi de var: hepsi tek dokunuşla yarına geçer, tek “Geri al” ile geri döner.", w: "Bugün → Görevler" }
      ]
    },
    {
      id: "2026-11-18", date: "18 Kasım 2026", title: "Derin odak",
      items: [
        { t: "Derin odak ekranı", d: "Odak sayacını tam ekran, sadece süre ve görevle çalıştır: büyük bir halka ve geri sayım, başka hiçbir şey yok. Esc ile küçültürsün, Boşluk ile duraklatırsın. Ekran uyumaz.", w: "Odak → “Derin odak” kutusu, ya da çalışan sayaçta ⤢ / D tuşu", open: "focus", b: "Odağı başlat" }
      ]
    },
    {
      id: "2026-11", date: "Kasım 2026", title: "Büyük güncelleme",
      items: [
        { t: "Renk paletleri ve temalar", d: "Mandalina, Sakız, Akuamarin ve gözü yormayan Sakin paleti. Hepsinin açık ve koyu hâli var; bir de tam siyah (OLED) tema. Yazı boyutunu ve yerleşimi de değiştirebilirsin.", w: "Ayarlar → Görünüm", open: "settings", b: "Paletlere bak" },
        { t: "Notlar ve ortalama (GANO)", d: "ODTÜ harf notlarıyla dönem GPA'sı ve GANO. Tekrar alınan derste yeni not geçerli. “Ya olursa” modu, hedef GANO ve arkadaşların için kaydedilmeyen bir Hızlı hesap.", w: "Üst çubuk → mezuniyet kepi", open: "grades", b: "Notlara git" },
        { t: "Tekrarlayan görevler, not ve alt görevler", d: "“Her pazartesi spor” gibi görevler; her günü ayrı tamamlarsın. Her göreve not ve küçük bir yapılacaklar listesi ekleyebilirsin.", w: "Görevler → ↻ Tekrarlayan" },
        { t: "İstatistikler", d: "Son 7, 30 ya da 90 günde odak süren, biten görevlerin, rutin oranın ve hangi derse ne kadar çalıştığın.", w: "Üst çubuk → grafik düğmesi (I)", open: "stats", b: "İstatistiklere bak" },
        { t: "Bugün ekranı", d: "Şimdi ya da Sıradaki dersi gösteren şerit, günün ilerleme halkası, selamlama ve devam eden bloğun vurgusu.", w: "Gün görünümü" },
        { t: "Telefonda kolaylıklar", d: "Görev satırını sağa kaydır: tamam, sola kaydır: yarına. Ay görünümünde güne dokununca o günün listesi altta açılır.", w: "Telefonda" },
        { t: "Hatırlatmalar", d: "Ders başlamadan ve sınav ya da teslim gününün sabahı ile bir gün önce akşamı haber verir. Uygulama açıkken çalışır.", w: "Ayarlar → Hatırlatmalar…", open: "remind", b: "Hatırlatmaları aç" },
        { t: "Hafta görünümü ve küçük iyileştirmeler", d: "Görevleri haftadan tamamla; görev arama ve filtre, dönem sonu aracı, çevrimdışı rozeti, açılış ekranı, tam yedek ve toplu geri yükleme.", w: "Hafta görünümü, Ayarlar" }
      ]
    }
  ];

  const seen = () => { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } };
  const markSeen = () => { try { localStorage.setItem(KEY, NEWS[0].id); } catch (e) { /* none */ } };
  function unseen() {
    const i = NEWS.findIndex((n) => n.id === seen());
    return i < 0 ? NEWS : NEWS.slice(0, i);
  }

  const OPENERS = {
    focus: () => App.openFocusPop(), settings: () => App.openSettings(), grades: () => App.openGrades(), stats: () => App.openStats(), remind: () => App.openReminders()
  };

  /* all = true: the whole list (from Settings); otherwise only what this device has not seen yet */
  function openNews(all) {
    const list = all ? NEWS : unseen();
    if (!list.length) return;
    const body = list.map((n) => '<h3 class="nw-h">' + esc(n.title) + '<span>' + esc(n.date) + "</span></h3><ul class=\"news\">" + n.items.map((it) =>
      "<li><b>" + esc(it.t) + "</b><p>" + esc(it.d) + '</p><div class="nw-row"><span class="nw-where">' + esc(it.w) + "</span>" +
      (it.open ? '<button type="button" class="btn-ghost" data-news-open="' + it.open + '">' + esc(it.b || "Aç") + "</button>" : "") + "</div></li>").join("") + "</ul>").join("");
    S.modalOnClose = markSeen;
    App.openModal("Planner'a neler geldi?", '<p class="info">Son güncellemelerde eklenenler. İstediğin zaman Ayarlar → Yenilikler’den tekrar bakabilirsin.</p>' + body,
      '<button type="submit" class="btn">Tamam</button>', () => App.closeModal(), true);
    $("modal").onclick = (e) => {
      const x = e.target.closest("[data-news-open]");
      if (!x) return;
      App.closeModal();
      OPENERS[x.dataset.newsOpen]();
    };
  }

  /* a returning user who has not seen the latest entry; a brand-new user gets the welcome card instead */
  function maybeNews() {
    if (!unseen().length) return;
    if (!$("modalBg").hidden) { markSeen(); return; }   /* the welcome card is open: that is the tour */
    openNews(false);
  }

  /* shared with the other app-*.js files */
  Object.assign(App, {
    openNews,
    maybeNews,
    markNewsSeen: markSeen
  });
})();
