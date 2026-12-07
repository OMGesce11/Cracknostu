/*
 * Cracknostu · Sayfa Yakınlaştırıcı ve Yazı Büyütücü
 *
 * Sayfayı %112 oranında büyütür (zoom) ve metin ölçeklemesini zorlar. Küçük
 * puntoyla yazılmış haber/blog sayfaları okunur hâle gelir. Eklenti
 * kapatıldığında hem stil hem de satır içi zoom değeri geri alınır.
 */
(function (onCleanup) {
  var ID = "cracknostu-zoom";
  var ZOOM = 1.12;

  function apply() {
    var root = document.documentElement;
    if (!root) return;

    var style = document.getElementById(ID);
    if (!style) {
      style = document.createElement("style");
      style.id = ID;
      (document.head || root).appendChild(style);
    }

    style.textContent = [
      "html { zoom: " + ZOOM + " !important; }",
      "html { -webkit-text-size-adjust: " + Math.round(ZOOM * 100) + "% !important; }",
      "body { -webkit-font-smoothing: antialiased; }"
    ].join("\n");

    // `zoom` desteklenmiyorsa yazı tabanını büyüt.
    if (!("zoom" in root.style)) {
      root.style.setProperty("font-size", Math.round(ZOOM * 100) + "%", "important");
    }
  }

  function remove() {
    var style = document.getElementById(ID);
    if (style && style.parentNode) style.parentNode.removeChild(style);
    var root = document.documentElement;
    if (root) root.style.removeProperty("font-size");
  }

  apply();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", apply);
  }

  onCleanup(function () {
    document.removeEventListener("DOMContentLoaded", apply);
    remove();
  });
})(onCleanup);
