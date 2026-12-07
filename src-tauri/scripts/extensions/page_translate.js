/*
 * Cracknostu · Anlık Sayfa Çevirici
 *
 * Sağ altta küçük bir "Çevir" düğmesi gösterir. Basıldığında sayfadaki metin
 * blokları (paragraf, başlık, liste, tablo hücresi) sırayla çevrilir ve
 * yerlerinde değiştirilir. Düğme "Özgün" hâline döner; basınca metinler
 * olduğu gibi geri gelir.
 *
 * Çeviri, tarayıcıya gömülü ücretsiz Google `translate_a/single` uç noktasıyla
 * yapılır (`client=gtx`). İstek başarısız olursa metin bozulmaz: o blok
 * atlanır, düğme "Çeviri başarısız" gösterir.
 *
 * Çeviri yalnızca kullanıcı bastığında çalışır; sayfa kendiliğinden hiçbir
 * veri göndermez.
 */
(function (onCleanup) {
  var ENDPOINT = "https://translate.googleapis.com/translate_a/single";
  var TARGET = "tr";
  var MAX_BLOCKS = 40;
  var CHUNK = 900;
  var SELECTOR = "p, li, h1, h2, h3, h4, blockquote, td, article > div, figcaption";

  var button = null;
  var translated = false;
  var busy = false;
  var originals = [];
  var failed = false;

  function label(text) {
    if (!button) return;
    button.textContent = text;
    button.setAttribute("data-state", text);
  }

  function createButton() {
    if (!document.body || button) return;

    button = document.createElement("button");
    button.type = "button";
    button.id = "cracknostu-translate-button";
    button.setAttribute("aria-label", "Sayfayı Türkçeye çevir");
    button.textContent = "Çevir";
    button.style.cssText = [
      "position:fixed",
      "right:16px",
      "bottom:64px",
      "z-index:2147483647",
      "display:inline-flex",
      "align-items:center",
      "gap:6px",
      "padding:7px 13px",
      "border:1px solid rgba(127,190,229,0.45)",
      "border-radius:999px",
      "background:rgba(21,45,63,0.92)",
      "color:#d7ecfa",
      "font:600 12px/1 system-ui,-apple-system,'Segoe UI',sans-serif",
      "cursor:pointer",
      "box-shadow:0 8px 20px rgba(9,24,36,0.28)"
    ].join(";");

    button.addEventListener("click", function () {
      if (busy) return;
      if (translated) restore();
      else translateAll();
    });

    document.body.appendChild(button);
  }

  function blocks() {
    var list = document.querySelectorAll(SELECTOR);
    var out = [];

    for (var i = 0; i < list.length && out.length < MAX_BLOCKS; i++) {
      var element = list[i];
      if (element.closest("#cracknostu-translate-button")) continue;

      var text = (element.textContent || "").trim();
      if (text.length < 12) continue;
      // Yalnızca bağlantı/ikon içeren blokları atla.
      if (!/[a-zA-ZçğıöşüÇĞİÖŞÜ]/.test(text)) continue;
      out.push({ element: element, text: text });
    }

    return out;
  }

  function fetchTranslation(text) {
    var payload = text.slice(0, CHUNK);
    var url =
      ENDPOINT +
      "?client=gtx&sl=auto&tl=" +
      TARGET +
      "&dt=t&q=" +
      encodeURIComponent(payload);

    return fetch(url, { credentials: "omit" })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.json();
      })
      .then(function (data) {
        if (!data || !data[0]) throw new Error("boş yanıt");
        var out = "";
        for (var i = 0; i < data[0].length; i++) {
          if (data[0][i] && data[0][i][0]) out += data[0][i][0];
        }
        return out.trim();
      });
  }

  function translateAll() {
    var items = blocks();
    if (items.length === 0) {
      label("Çevrilecek metin yok");
      return;
    }

    busy = true;
    failed = false;
    originals = [];
    label("Çevriliyor… 0/" + items.length);

    var index = 0;

    function next() {
      if (index >= items.length) {
        busy = false;
        translated = originals.length > 0;
        label(failed ? "Kısmen çevrildi" : "Özgün");
        return;
      }

      var item = items[index++];
      fetchTranslation(item.text)
        .then(function (result) {
          if (result && result !== item.text) {
            originals.push({ node: item.element, html: item.element.innerHTML });
            item.element.textContent = result;
          }
        })
        .catch(function () {
          failed = true;
        })
        .then(function () {
          label("Çevriliyor… " + index + "/" + items.length);
          window.setTimeout(next, 90);
        });
    }

    next();
  }

  function restore() {
    for (var i = 0; i < originals.length; i++) {
      originals[i].node.innerHTML = originals[i].html;
    }
    originals = [];
    translated = false;
    failed = false;
    label("Çevir");
  }

  function start() {
    createButton();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }

  onCleanup(function () {
    for (var i = 0; i < originals.length; i++) {
      originals[i].node.innerHTML = originals[i].html;
    }
    originals = [];
    if (button && button.parentNode) button.parentNode.removeChild(button);
    button = null;
  });
})(onCleanup);
