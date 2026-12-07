/**
 * Canlı Web Sayfası Düzenleme Stüdyosu — **gerçek DOM** testi.
 *
 * `src-tauri/scripts/editor.js` gerçek sayfa betiğidir (Tauri webview'ine
 * enjekte edilen dosyanın aynısı). Burada jsdom içine yüklenir ve davranışı
 * adım adım doğrulanır:
 *
 *  - **varsayılan KAPALI**: hiçbir araç çubuğu/olay dinleyicisi kurulmaz,
 *  - `open()` ile küçük yüzen araç çubuğu gelir, `close()` kaldırır,
 *  - “Taşı” modunda sürükleme `left/top` yazar, tutamaç boyutlandırır,
 *  - “Metin” modu başlık/paragrafları `contentEditable` yapar,
 *  - renk seçiciler kök arka plan / yazı / bağlantı rengini canlı değiştirir,
 *  - “Metin ekle” ve “Adresten” yeni öğe bırakır, `export()` bunları toplar,
 *  - `apply()` kaydedilmiş belgeyi taze bir sayfaya geri uygular,
 *  - `revert()` sayfayı orijinaline döndürür,
 *  - “Kaydet” isteği `status()` ile dışarı taşınır, `ack('save')` temizler.
 */
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(root, "src-tauri", "scripts", "editor.js"), "utf8");

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

const PAGE = `<!doctype html>
<html><head><title>Deneme</title></head>
<body>
  <header><a href="https://ornek.com/git" id="link">Git</a></header>
  <main>
    <h1 id="baslik">Eski başlık</h1>
    <p id="paragraf">Bir paragraf.</p>
    <div id="kutu" style="width:120px;height:60px">Kutu</div>
  </main>
</body></html>`;

function makePage() {
  const dom = new JSDOM(PAGE, {
    url: "https://ornek.com/sayfa",
    pretendToBeVisual: true,
    runScripts: "outside-only",
  });
  dom.window.eval(source);
  return dom;
}

/** jsdom'da PointerEvent yok; aynı alanları taşıyan MouseEvent yeterli. */
function pointer(win, type, x, y, target) {
  const event = new win.MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button: 0,
  });
  (target || win.document).dispatchEvent(event);
  return event;
}

function click(win, element) {
  element.dispatchEvent(new win.MouseEvent("click", { bubbles: true, cancelable: true }));
}

/* 1) Varsayılan durum: tamamen kapalı */
{
  const dom = makePage();
  const win = dom.window;
  const editor = win.__cnEditor;

  check("betik yüklendi (window.__cnEditor)", Boolean(editor) && editor.ping() === true);
  check("başlangıçta sayfa düzenlenmiyor", !win.document.documentElement.hasAttribute("data-cn-editing"));
  check("başlangıçta araç çubuğu yok", win.document.getElementById("__cn_editor_bar") === null);
  check("başlangıçta stil enjekte edilmemiş", win.document.getElementById("__cn_editor_style") === null);

  const status = JSON.parse(editor.status());
  check("durum kapalı ve değişiklik yok", status.active === false && status.changes === 0, JSON.stringify(status));
}

/* 2) open()/close() */
{
  const dom = makePage();
  const win = dom.window;
  const editor = win.__cnEditor;

  editor.open(null);
  const bar = win.document.getElementById("__cn_editor_bar");
  check("open() araç çubuğunu kurar", Boolean(bar));
  check("open() html[data-cn-editing] işaretler", win.document.documentElement.getAttribute("data-cn-editing") === "1");
  check("araç çubuğu erişilebilir ad taşır", bar && bar.getAttribute("aria-label") === "Canlı Sayfa Düzenleyici");
  const labels = Array.from(bar.querySelectorAll("button")).map((b) => b.textContent.trim());
  check("araç çubuğunda Taşı/Metin var", labels.includes("Taşı") && labels.includes("Metin"), labels.join("|"));
  check("araç çubuğunda Kaydet/Sıfırla var", labels.includes("Kaydet") && labels.includes("Sıfırla"));
  check("araç çubuğunda Fotoğraf/Metin ekle var", labels.includes("Fotoğraf") && labels.includes("Metin ekle"));
  check("üç renk seçici var", bar.querySelectorAll('input[type="color"]').length === 3);

  check("open() sonrası durum açık", JSON.parse(editor.status()).active === true);

  editor.close();
  check("close() araç çubuğunu kaldırır", win.document.getElementById("__cn_editor_bar") === null);
  check("close() düzenleme işaretini siler", !win.document.documentElement.hasAttribute("data-cn-editing"));
  check("close() sonrası durum kapalı", JSON.parse(editor.status()).active === false);
}

/* 3) Taşı / boyutlandır / sil */
{
  const dom = makePage();
  const win = dom.window;
  const doc = win.document;
  const editor = win.__cnEditor;

  editor.open(null);

  const box = doc.getElementById("kutu");
  pointer(win, "pointerdown", 50, 50, box);
  pointer(win, "pointermove", 90, 80);
  pointer(win, "pointerup", 90, 80);

  check("sürükleme left/top yazar", box.style.left === "40px" && box.style.top === "30px", `${box.style.left}/${box.style.top}`);
  check("statik kutu relative olur", box.style.position === "relative");
  check("seçim çerçevesi görünür", doc.getElementById("__cn_editor_frame").style.display === "block");

  // Boyutlandırma tutamacı
  const handle = doc.querySelector('[data-cn-handle="resize"]');
  pointer(win, "pointerdown", 200, 200, handle);
  pointer(win, "pointermove", 260, 240);
  pointer(win, "pointerup", 260, 240);

  // jsdom düzen hesabı yapmaz (rect = 0), bu yüzden başlangıç 0 kabul edilir
  // ve sürükleme farkı (60×40) doğrudan yazılır.
  check(
    "tutamaç boyut yazar",
    box.style.width === "60px" && box.style.height === "40px" && box.style.boxSizing === "border-box",
    `${box.style.width}/${box.style.height}`,
  );

  // Çöp kutusu
  const trash = doc.querySelector('[data-cn-handle="delete"]');
  pointer(win, "pointerdown", 0, 0, trash);
  check("silme öğeyi gizler", box.style.display === "none");

  const exported = JSON.parse(editor.export());
  const kutuNode = exported.nodes.find((node) => node.sel.includes("kutu"));
  check("export() taşınan kutuyu içerir", Boolean(kutuNode), JSON.stringify(kutuNode));
  check("export() boyut/silme bilgisini saklar", Boolean(kutuNode && kutuNode.removed && kutuNode.style.width === "60px"));
  check("delete sonrası seçim temizlenir", doc.getElementById("__cn_editor_frame").style.display === "none");
}

/* 4) Metin modu */
{
  const dom = makePage();
  const win = dom.window;
  const doc = win.document;
  const editor = win.__cnEditor;

  editor.open(null);
  const textButton = Array.from(doc.querySelectorAll("#__cn_editor_bar button")).find(
    (b) => b.textContent.trim() === "Metin",
  );
  click(win, textButton);

  const heading = doc.getElementById("baslik");
  check("Metin modu başlığı düzenlenebilir yapar", heading.getAttribute("contenteditable") === "true");
  check("Metin modu modu işaretler", doc.documentElement.dataset.cnMode === "text");

  heading.innerHTML = "Yeni başlık";
  heading.dispatchEvent(new win.Event("input", { bubbles: true }));

  const exported = JSON.parse(editor.export());
  const node = exported.nodes.find((entry) => entry.sel === "#baslik");
  check("başlık metni export'a girer", Boolean(node && node.html === "Yeni başlık"), JSON.stringify(node));

  const moveButton = Array.from(doc.querySelectorAll("#__cn_editor_bar button")).find(
    (b) => b.textContent.trim() === "Taşı",
  );
  click(win, moveButton);
  check("Taşı modu contentEditable kaldırır", heading.getAttribute("contenteditable") === null);
}

/* 5) Renkler */
{
  const dom = makePage();
  const win = dom.window;
  const doc = win.document;
  const editor = win.__cnEditor;

  editor.open(null);
  const inputs = Array.from(doc.querySelectorAll('#__cn_editor_bar input[type="color"]'));
  inputs[0].value = "#102030";
  inputs[0].dispatchEvent(new win.Event("input", { bubbles: true }));
  inputs[1].value = "#445566";
  inputs[1].dispatchEvent(new win.Event("input", { bubbles: true }));
  inputs[2].value = "#778899";
  inputs[2].dispatchEvent(new win.Event("input", { bubbles: true }));

  const cssNode = doc.getElementById("__cn_editor_style_root");
  const css = cssNode ? cssNode.textContent : "";
  check("arka plan rengi sayfaya uygulanır", css.includes("background: #102030"));
  check("yazı rengi sayfaya uygulanır", css.includes("color: #445566"));
  check("bağlantı rengi sayfaya uygulanır", css.includes("a, a *"));
  check("renkler export'a girer", JSON.parse(editor.export()).root.link === "#778899");
}

/* 6) Yeni öğeler: metin + adresten görsel */
{
  const dom = makePage();
  const win = dom.window;
  const doc = win.document;
  const editor = win.__cnEditor;
  win.prompt = () => "https://ornek.com/foto.png";

  editor.open(null);
  const buttons = Array.from(doc.querySelectorAll("#__cn_editor_bar button"));
  click(win, buttons.find((b) => b.textContent.trim() === "Metin ekle"));
  click(win, buttons.find((b) => b.textContent.trim() === "Adresten"));

  const addedText = doc.querySelector('[data-cn-added="text"]');
  const addedImage = doc.querySelector('[data-cn-added="image"]');
  check("Metin ekle yeni düzenlenebilir metin bırakır", Boolean(addedText) && addedText.getAttribute("contenteditable") === "true");
  check("Adresten fotoğraf ekler", Boolean(addedImage) && addedImage.getAttribute("src") === "https://ornek.com/foto.png");

  const exported = JSON.parse(editor.export());
  check("export() eklenen öğeleri html olarak taşır", exported.inserted.length === 2);
  check(
    "eklenen öğe konumu html'de korunur",
    exported.inserted.some((item) => item.html.includes("data-cn-added") && item.html.includes("position: fixed")),
  );
}

/* 7) apply() — kaydedilmiş düzenleme taze sayfaya geri gelir */
{
  const first = makePage();
  const editor = first.window.__cnEditor;
  editor.open(null);

  const doc1 = first.window.document;
  click(
    first.window,
    Array.from(doc1.querySelectorAll("#__cn_editor_bar button")).find((b) => b.textContent.trim() === "Metin"),
  );
  const heading = doc1.getElementById("baslik");
  heading.innerHTML = "Kalıcı başlık";
  heading.dispatchEvent(new first.window.Event("input", { bubbles: true }));
  click(
    first.window,
    Array.from(doc1.querySelectorAll("#__cn_editor_bar button")).find((b) => b.textContent.trim() === "Taşı"),
  );

  const box = doc1.getElementById("kutu");
  pointer(first.window, "pointerdown", 10, 10, box);
  pointer(first.window, "pointermove", 40, 50);
  pointer(first.window, "pointerup", 40, 50);

  const document1 = JSON.parse(editor.export());

  // Yeni, temiz sayfa
  const second = makePage();
  second.window.__cnEditor.apply(document1);

  const fresh = second.window.document;
  check("apply() metni geri getirir", fresh.getElementById("baslik").innerHTML === "Kalıcı başlık");
  check(
    "apply() konumu geri getirir",
    fresh.getElementById("kutu").style.left === "30px" && fresh.getElementById("kutu").style.top === "40px",
    `${fresh.getElementById("kutu").style.left}/${fresh.getElementById("kutu").style.top}`,
  );
  check("apply() araç çubuğu AÇMAZ", fresh.getElementById("__cn_editor_bar") === null);
  check("apply() düzenleme modu açmaz", !fresh.documentElement.hasAttribute("data-cn-editing"));
  check("apply() sonrası durum hâlâ kapalı", JSON.parse(second.window.__cnEditor.status()).active === false);
}

/* 8) revert() — orijinaline dönüş */
{
  const dom = makePage();
  const win = dom.window;
  const doc = win.document;
  const editor = win.__cnEditor;

  editor.open(null);
  const heading = doc.getElementById("baslik");
  const box = doc.getElementById("kutu");

  pointer(win, "pointerdown", 10, 10, box);
  pointer(win, "pointermove", 60, 60);
  pointer(win, "pointerup", 60, 60);

  const textButton = Array.from(doc.querySelectorAll("#__cn_editor_bar button")).find(
    (b) => b.textContent.trim() === "Metin",
  );
  click(win, textButton);
  heading.innerHTML = "Değişti";
  heading.dispatchEvent(new win.Event("input", { bubbles: true }));

  click(win, Array.from(doc.querySelectorAll("#__cn_editor_bar button")).find((b) => b.textContent.trim() === "Metin ekle"));

  editor.revert();

  check("revert() metni geri alır", doc.getElementById("baslik").innerHTML === "Eski başlık");
  check("revert() stili geri alır", box.getAttribute("style") === "width:120px;height:60px", box.getAttribute("style"));
  check("revert() eklenen öğeleri kaldırır", doc.querySelectorAll("[data-cn-added]").length === 0);
  check("revert() değişiklik sayısını sıfırlar", JSON.parse(editor.status()).changes === 0);
  check("revert() kök renk stilini kaldırır", doc.getElementById("__cn_editor_style_root") === null);
}

/* 9) Kaydet isteği akışı */
{
  const dom = makePage();
  const win = dom.window;
  const doc = win.document;
  const editor = win.__cnEditor;

  editor.open(null);
  const box = doc.getElementById("kutu");
  pointer(win, "pointerdown", 8, 8, box);
  pointer(win, "pointermove", 28, 18);
  pointer(win, "pointerup", 28, 18);

  const saveButton = Array.from(doc.querySelectorAll("#__cn_editor_bar button")).find(
    (b) => b.textContent.trim() === "Kaydet",
  );
  click(win, saveButton);

  let status = JSON.parse(editor.status());
  check("Kaydet isteği status() ile taşınır", status.saveRequested === true);
  check("kaydedilmemiş değişiklik sayılır", status.changes > 0, String(status.changes));

  editor.ack("save");
  status = JSON.parse(editor.status());
  check("ack('save') isteği temizler", status.saveRequested === false);
  check("ack('save') sonucu gösterir", status.message === "Kaydedildi");

  const resetButton = Array.from(doc.querySelectorAll("#__cn_editor_bar button")).find(
    (b) => b.textContent.trim() === "Sıfırla",
  );
  click(win, resetButton);
  check("Sıfırla isteği status() ile taşınır", JSON.parse(editor.status()).resetRequested === true);
}

/* 10) Taşı modu normal gezinmeyi bozmaz (kapalıyken bağlantı çalışır) */
{
  const dom = makePage();
  const win = dom.window;
  const link = win.document.getElementById("link");

  let navigated = false;
  link.addEventListener("click", () => {
    navigated = true;
  });
  click(win, link);
  check("düzenleyici kapalıyken bağlantı tıklaması engellenmez", navigated === true);

  const editor = win.__cnEditor;
  editor.open(null);
  navigated = false;
  click(win, link);
  check("Taşı modunda sayfa gezinmesi engellenir", navigated === false);
}

/* ------------------------------- rapor ------------------------------- */

const failed = results.filter(([ok]) => !ok);
const line = "─".repeat(58);
console.log(line);
for (const [ok, name, extra] of results) {
  console.log(`${ok ? "✓" : "✗"} ${name}${extra ? `  ·  ${extra}` : ""}`);
}
console.log(line);
console.log(`${results.length - failed.length}/${results.length} kontrol geçti`);

if (failed.length > 0) {
  console.error(`\n${failed.length} kontrol başarısız:`);
  for (const [, name, extra] of failed) console.error(` - ${name}${extra ? ` (${extra})` : ""}`);
  process.exit(1);
}
