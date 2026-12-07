/*
 * Cracknostu · Her Siteye Gece Modu
 *
 * Sayfayı koyu renklere çevirir. Yöntem: kök öğeye ters çevirme + ton döndürme
 * filtresi uygulanır; görseller, videolar ve arka plan resimleri ikinci kez ters
 * çevrilerek normal renklerine döndürülür. Böylece her sitede (özel CSS
 * gerektirmeden) okunabilir bir gece görünümü elde edilir.
 *
 * `onCleanup` ile eklenti kapatıldığında stil sayfası kaldırılır.
 */
(function (onCleanup) {
  var ID = "cracknostu-dark-mode";

  var CSS = [
    "html { background: #0d1720 !important; color-scheme: dark !important; }",
    "html { filter: invert(0.93) hue-rotate(180deg) !important; }",
    "img, picture, video, canvas, iframe, embed, object,",
    "[style*=\"background-image\" i], img[srcset] {",
    "  filter: invert(1) hue-rotate(180deg) !important;",
    "}",
    "::-webkit-scrollbar { background: #12202c !important; }",
    "::-webkit-scrollbar-thumb { background: #3c5568 !important; }"
  ].join("\n");

  function apply() {
    var root = document.documentElement;
    if (!root) return;
    if (document.getElementById(ID)) return;

    var style = document.createElement("style");
    style.id = ID;
    style.textContent = CSS;
    (document.head || root).appendChild(style);
  }

  function remove() {
    var node = document.getElementById(ID);
    if (node && node.parentNode) node.parentNode.removeChild(node);
  }

  apply();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", apply);
  }

  onCleanup(remove);
})(onCleanup);
