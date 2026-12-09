# Cracknostu

> Hesapsız, sakin ve hızlı masaüstü tarayıcı.
> **Electron 33 (gerçek Chromium)** + React + TypeScript + Tailwind CSS v4 +
> Lucide ikonları. Mobil kabuk Tauri v2 (Android WebView) olarak kalır.
>
> İnsan eliyle çizilmiş gibi sade bir arayüz: çerçeve yok, gölge yok, gereksiz
> açıklama yok. Her parça taşınabilir, renkler canlı değişebilir, ekran
> bölünebilir.

![Cracknostu ana sayfa](docs/screenshot-home.jpg)

---

## Neler hazır?

### ADIM 1 — iskelet ve arayüz

- [x] **Tauri v2 iskeleti** — Rust arka uç, Vite/React ön yüz, `tauri.conf.json`, capability tanımı.
- [x] **Orta tonlu gök mavisi tema** — pencere `#9EC5EC`, içerik `#B6D5F4`, yüzey `#DDF0FF`, metin `#0F2942`; saf beyaz yok.
- [x] **Açılıp kapanabilen sade kenar çubuğu** — hesap/giriş kutusu yok; etkin öğe ince bir zemin tonuyla işaretlenir, 1.5px çizgi ikonlar kullanılır.
- [x] **Sol altta sadece Ayarlar ve Gizlilik ikonları.**
- [x] **Logo** — `public/logo-ink.png` (saydam mürekkep silueti) doğrudan zeminin üzerinde durur; rozet, daire ve çerçeve yok. `src-tauri/icons/*` uygulama ikonları.
- [x] **Ana sayfa** — logo, canlı saat + tarih, akıllı URL/arama çubuğu ve kutuların içinde değil, doğrudan zeminde duran 5 gerçek site logosu.
- [x] **Çoklu sekme** — `+` ile açma, `x` ile kapatma, geri, ileri, yenile ve adres çubuğu; Tauri v2'nin gerçek çoklu webview API'si ile.

### ADIM 2 — yeni süper güçler

- [x] **Çevrimdışı Kasa** — adres çubuğunun sağındaki kasa düğmesi sayfanın HTML'ini, stillerini ve görsellerini tek pakete indirir; kenar çubuğundaki **Çevrimdışı Kasa** kitaplığından kart olarak açılır, silinebilir. Kasa sayfası açıldığında en üstte ince **⚡ Çevrimdışı Kasa Modu** şeridi görünür ve sayfa tamamen yerel diskten (`vault://`) yüklenir.
- [x] **Gizlilik Kalkanı** — Rust tarafında küratörlü reklam/izleyici/zararlı alan adı listesi (~130 kural) + sayfa bağlamına enjekte edilen hafif filtre. Kalkan simgesinin yanında canlı engelleme sayacı, tıklanınca kategori/alan adı özeti ve **bu site için tek tıkla aç/kapat** anahtarı.

### ADIM 3 — düzen, tema, bölünmüş ekran

- [x] **Ultra sade arayüz** — kalın gölgeler, yapay kart kutuları, çerçeveler ve
  alt açıklamalar kaldırıldı; tüm ikonlar 1.5px çizgi (Lucide) oldu.
- [x] **Kısayollarda gerçek logolar** — Google favicon servisi; ağ yoksa markanın
  kendi vektör logosu (simple-icons), o da yoksa sade harf. Kutu/çerçeve yok.
- [x] **Her yöne ayarlanabilir yerleşim** — sekme çubuğu üst/alt/sol/sağ, araç
  çubuğu üst/alt, yan menü sol/sağ/gizli; araç çubuğundaki **Düzen** düğmesi ve
  Ayarlar → Görünüm'den anında değişir.
- [x] **Ana sayfa öğeleri** — saat, arama ve kısayollar tek tek gizlenip
  sıralanabilir.
- [x] **Canlı tema** — arka plan, kutu ve vurgu rengi seçilir; içerik tonu,
  çizgiler, ikincil metin ve okunabilir metin rengi bu üç renkten türetilir
  (`src/lib/theme.ts`). Varsayılan orta mavi korunur.
- [x] **Sınırsız bölünmüş ekran** — sağa/sola (dikey), üste/alta (yatay) ve 4'lü
  ızgara; ayırıcı fareyle sürüklenir. Sekme sağ tık menüsünden de bölünebilir.
- [x] **Pencere ayırma ve birleştirme** — sekmeyi ayrı bir Tauri penceresine
  çıkar; "Tüm pencereleri tek pencerede birleştir" ile geri topla.

| Ana sayfa | Çevrimdışı Kasa | Kalkan özeti |
| --- | --- | --- |
| ![Ana sayfa](docs/screenshot-home.jpg) | ![Kasa](docs/screenshot-vault.jpg) | ![Kalkan](docs/screenshot-shield.jpg) |

| Bölünmüş ekran | Ayarlanabilir yerleşim | Görünüm ve canlı tema |
| --- | --- | --- |
| ![Bölünmüş ekran](docs/screenshot-split.jpg) | ![Yerleşim](docs/screenshot-layout.jpg) | ![Görünüm](docs/screenshot-appearance.jpg) |

| Çevrimdışı kasa modu | Daraltılmış kenar çubuğu |
| --- | --- |
| ![Çevrimdışı](docs/screenshot-offline.jpg) | ![Daraltılmış](docs/screenshot-collapsed.jpg) |

### ADIM 4 — Element Zapper ve Temiz PDF

- [x] **Kalıcı Element Zapper** — araç çubuğundaki 1.5px **yıldırım** simgesi
  sayfayı seçim moduna alır. Farenin altındaki kutu **ince açık mavi çerçeveyle**
  (`2px #9EC5EC` + yumuşak hâle) vurgulanır; tıklanan kutu ekrandan kaldırılır ve
  **alan adı bazında kalıcı kural** olarak yazılır. Haftalar sonra aynı siteye
  dönüldüğünde çerez bandı, abone ol katmanı veya kayan reklam kendiliğinden
  gizli gelir. `Esc` moddan çıkar; kaydedilen kurallar aynı menüden tek tek geri
  alınabilir.
- [x] **Temiz PDF olarak kaydet** — adres çubuğunun yanındaki **⋯** menüsünden
  sayfanın yalnızca ana metni çıkarılır (menü, reklam, yan sütun, yorum ve
  bülten katmanları atılır), sade tek sütunlu bir A4 belgesine dizilir ve
  bilgisayara iner. Başlık, künye, ara başlıklar, listeler, alıntılar ve
  fotoğraf altyazıları korunur; Türkçe karakterler gömülü alt küme fontla
  doğru basılır.

| Element Zapper menüsü | Sayfada seçim modu | Temiz PDF menüsü | Üretilen PDF |
| --- | --- | --- | --- |
| ![Zapper](docs/screenshot-zapper.jpg) | ![Seçim](docs/screenshot-zapper-action.jpg) | ![PDF menüsü](docs/screenshot-pdf.jpg) | ![PDF çıktısı](docs/screenshot-pdf-output.jpg) |

Örnek çıktı: [`docs/ornek-temiz-okuma.pdf`](docs/ornek-temiz-okuma.pdf)

### ADIM 5 — kurulum paketleri (Linux + Android + Windows)

- [x] **Linux paketleri** — `npm run tauri build` → `Cracknostu_1.0.0_amd64.deb`
  ve `Cracknostu_1.0.0_amd64.AppImage` (`src-tauri/tauri.linux.conf.json`).
  `.rpm` de istenirse `--bundles rpm`.
- [x] **Windows paketleri** — aynı komut Windows'ta `Cracknostu_1.0.0_x64_en-US.msi`
  (WiX) ve `Cracknostu_1.0.0_x64-setup.exe` (NSIS, Türkçe/İngilizce, yönetici
  izni istemez) üretir; Linux'tan üretmek için `.github/workflows/build.yml`.
- [x] **Android `.apk`** — `npm run android:apk`; paket adı
  `com.cracknostu.browser`, minSdk 24, imzalama adımları `BUILD.md`'de.
- [x] **Tek kaynaktan ikon seti** — `src-tauri/icons/app-icon.png` (1024×1024,
  korsan logosu) → Windows `.ico` + Mağaza boyutları, Android mipmap'leri
  (`ic_launcher`, `_round`, adaptive `_foreground`, zemin `#0B2033`), macOS `.icns`.
  Yenilemek için: `npm run icons`.
- [x] **Mobil kabuk** — telefonda sayfa içeriği arayüz katmanında çerçeve (iframe)
  ile gösterilir; araç çubuğu iki satıra iner, kenar çubuğu daraltılmış başlar,
  masaüstüne özgü düğmeler (bölme, düzen, zapper, kalkan) gizlenir.

| Telefon görünümü |
| --- |
| ![Mobil](docs/screenshot-mobile.jpg) |

### ADIM 6 — açılır katman düzeltmesi, Duck.ai paneli, eklentiler

- [x] **Açılır menüler artık sayfanın altında kalmıyor** — Tauri'nin alt
  webview'leri arayüzün üstünde çizildiği için `⋯` menüsü, kalkan, zapper, düzen,
  eklenti paneli ve sekme sağ tık menüsü sayfanın arkasında kalıyordu. Ara çözüm
  webview'leri `visible: false` ile gizlemekti; bu, sayfayı boş mavi bir yer
  tutucuya çeviriyordu. **ADIM 7'de kaydırma denendi, ADIM 20'de sadeleşti:**
  artık menü açıkken sayfa **kaydırılmaz**, alt webview yalnızca
  `visible: false` ile gizlenir; menü kapanınca aynı dikdörtgende geri gelir.
- [x] **Duck.ai yapay zekâ yan paneli** — araç çubuğunun en sağındaki 1.5px
  **kıvılcım** simgesi sağda genişliği fareyle ayarlanabilen (varsayılan 380 px,
  280–720 arası) bir panel açar. Panelin içinde `https://duck.ai` **gerçek bir alt
  webview'de** yüklenir (hesap gerekmez). Panel açılınca ortadaki sayfa panelleri
  `layoutWithAi()` ölçümüyle sola daralır, iki taraf üst üste binmez; simgeye
  tekrar basınca panel kapanır ve sayfa tam genişliğe döner. Panel başlığındaki
  tutamak sürüklenir, çift tıklama varsayılan genişliğe döndürür.
- [x] **Eklenti ve userscript yöneticisi** — araç çubuğundaki **yapboz** simgesi
  paneli açar: *Her Siteye Gece Modu*, *YouTube Reklam ve Sponsor Atlama*,
  *Otomatik Çerez Reddedici*, *Sayfa Yakınlaştırıcı ve Yazı Büyütücü* tek tıkla
  açılıp kapanır. Ayrıca internetten **URL** yapıştırarak veya **dosya seçerek**
  Tampermonkey/Violentmonkey uyumlu `.user.js` betiği eklenir; `@name` ve
  `@match` başlıkları ayrıştırılır, eşleşen sitelerde otomatik çalışır.
  Betikler Rust tarafında `app_data_dir/extensions/` altında saklanır
  (`extensions.json` + `scripts/<id>.js`) ve her sayfa yüklemesinde
  (`on_page_load`) etkin olanlar enjekte edilir. Kapatınca `__cnCleanup`
  kancalarıyla sayfa eski hâline döner.

### ADIM 7 — sayfa görünür kalırken menü, eklenti mağazası

- [x] **Menü açılınca sayfa kaybolmuyor** — ~~sayfa menünün altına kaydırılır~~
  → **ADIM 20'de sadeleşti:** herhangi bir popover açıkken alt webview
  **yalnızca gizlenir** (`visible: false`), kapandığı an aynı dikdörtgende geri
  gelir. Menü yüksekliği ölçülmez, sayfa kaydırılmaz, yükseklik kısaltılmaz;
  böylece üstte boş bir şerit kalması imkânsızdır.
- [x] **Eklenti Mağazası** — yapboz simgesinin paneli artık bir mağaza:
  - En üstte **“GreasyFork & Açık Eklenti Mağazasında Ara”** kutusu ve yanında
    **Chrome Web Store** / **GreasyFork** hızlı erişim düğmeleri (yeni sekmede
    açılır).
  - Düz metin yazılınca GreasyFork'ta aranır (`extensions_search` komutu
    `/scripts?q=…&sort=total_installs` sayfasını ayrıştırır; ağ erişimi Rust
    tarafında, CORS engeli yok). Sonuçlar ad + yazar + kurulum sayısıyla
    listelenir, **“Kur”** tek tıkla indirir, ayrıştırır ve **etkinleştirir**.
  - **Adres yapıştırınca** adres algılanır: `…/x.user.js`, GreasyFork script
    sayfası (`/tr/scripts/1234-ad` → `/scripts/1234.user.js`), OpenUserJS
    (`/install/<kullanıcı>/<ad>.user.js`) ve GitHub `blob` (→ `raw…`) adresleri
    düğme “Kur”a dönüşür. Mağaza kapalıysa/erişilemezse “GreasyFork'ta elle
    ara” bağlantısı gösterilir.
  - Hazır raf **yedi** eklentiye çıktı, hepsi tek tıkla açılıp kapanır:
    *uBlock Tarzı Reklam & İzleyici Engelleyici*, *Dark Reader (Her Siteye
    Akıllı Gece Modu)*, *SponsorBlock (YouTube Sponsor Atlama)*, *Anlık Sayfa
    Çevirici*, *HTML5 Video Hızlandırıcı*, *Otomatik Çerez Reddedici*, *Sayfa
    Yakınlaştırıcı ve Yazı Büyütücü*.
  - Sınır panelin altında yazılı: Tauri motoru `.crx` çalıştıramaz; Chrome Web
    Store bağlantısı keşif içindir, aynı işi yapan userscript'ler kurulur.

### ADIM 8 — canlı ana sayfa, 53 görünüm ayarı, sayfa düzenleme stüdyosu

- [x] **Canlı yeni sekme arka planı** — kendi diskinden **video** (`.mp4`,
  `.webm`), **animasyonlu GIF** veya **fotoğraf** (`jpg/png/webp/avif`) ya da bir
  **adres** seçilir. Video `autoPlay loop muted playsInline` ile sessiz ve
  döngüde oynar; **bulanıklık 0–30 px** ve **karartma %0–85** kaydırıcıları
  canlı çalışır. **Medya asla base64/DataURL olarak saklanmaz.** Masaüstünde
  dosya seçici Tauri `dialog` eklentisiyle açılır ve yalnızca **dosya yolu**
  saklanır; video `convertFileSrc` (`asset://`) ile doğrudan diskten okunur
  (`src/lib/desktopMedia.ts`, `src-tauri/src/background.rs`). Tarayıcı
  önizlemesinde dosya **IndexedDB'ye ham blob** olarak yazılır ve
  `URL.createObjectURL` ile oynar (`src/lib/mediaStore.ts`). Açılışta arka plan
  kaydı `try-catch` + boyut kontrolünden geçer: **2 MB üstü** ya da `data:`
  içeren eski kayıt otomatik **silinir** (`src/lib/backgroundMedia.ts`), böylece
  bozuk kayıttan donan kullanıcı uygulamayı yine de açar. Video katmanı
  `fixed inset-0 h-full w-full object-cover -z-10` ile ekranı kaplar.
- [x] **Sürükle-bırak yerleşim** — beş öğenin (Korsan Logosu, Dijital Saat,
  Arama Çubuğu, Kısayollar, Konsol Yazısı) her biri sahne üzerinde **fareyle
  taşınır**. Konum sahne yüzdesi (`x`, `y`) olarak saklandığı için pencere
  boyutu değişse de öğe aynı oranda durur; değerler `localStorage`da kalıcıdır.
  Tek tıkla **“Varsayılan Konuma Sıfırla”** vardır. Düzenleme modu kapalıyken
  arama kutusu, kısayollar ve bağlantılar normal davranır.
- [x] **53 arayüz kişiselleştirme seçeneği** (Ayarlar → Görünüm → stüdyo),
  hepsi **anında** uygulanır ve `localStorage`da saklanır:
  - **20 tema paketi** — Orta Gökyüzü (varsayılan), Okyanus Derinliği, Gece
    Yarısı, Orman Yeşili, Gün Batımı, Lavanta, Retro Terminal, Minimal Gri,
    Altın Kum, Kiraz Çiçeği, Nane, Bakır, Çivit, Bordo, Buzul, Kor, Zeytin,
    Porselen, Neon Gece, Eski Kâğıt.
  - **10 ayrı renk seçici** — pencere arka planı, içerik alanı, aktif sekme,
    pasif sekme, adres çubuğu, ana metin, ikincil metin, vurgu, kenarlık,
    kaydırma çubuğu.
  - **9 tipografi ayarı** — yazı tipi (Inter, JetBrains Mono, Silkscreen
    piksel, Georgia, Grotesk, System UI), yazı boyutu **12–18 px**, kalınlık,
    harf aralığı, satır yüksekliği, adres çubuğu hizası (sol/orta), başlık
    ölçeği, harf dönüşümü, ikon çizgi kalınlığı.
  - **14 şekil/boyut/efekt** — köşe yuvarlaklığı **0–24 px**, kenar çubuğu
    genişliği 180–320 px, sekme yüksekliği 26–46 px, adres çubuğu yüksekliği
    32–48 px, buzlu cam bulanıklığı 0–30 px, arka plan saydamlığı %45–100,
    animasyon hızı 0,4–2×, kenarlık kalınlığı, gölge şiddeti, ana sayfa
    genişliği, araç çubuğu ikon boyu, odak halkası, kaydırma çubuğu genişliği,
    yerleşim yoğunluğu (ferah/sıkı).
  - Uygulama **görünüm türetmez**: `appearanceVars()` sayısal CSS değişkenleri
    üretir (`--cn-text`, `--cn-tab-h`, `--radius-2xl` …); sekme, adres çubuğu,
    kenar çubuğu ve cam katmanları bu değişkenleri okur. Eski 3 renkli tema
    kaydı ilk açılışta otomatik olarak yeni modele taşınır.
- [x] **Canlı Web Sayfası Düzenleme Stüdyosu** — **varsayılan olarak tamamen
  KAPALI**. Üst araç çubuğundaki 1,5 px çizgili **boya fırçası** düğmesi
  basılmadıkça hiçbir sayfaya araç çubuğu kurulmaz, olay dinleyicisi eklenmez;
  normal gezinme hiç etkilenmez. Açıkken sayfanın üstünde küçük yüzen bir
  araç çubuğu belirir (tekrar basınca kapanır):
  - **Taşı** modu: kutuyu seç, fareyle taşı, sağ alt tutamaçtan boyutlandır,
    çöp kutusu (veya Delete) ile sil.
  - **Metin** modu: başlık, paragraf, liste, alıntı ve tablo hücreleri
    `contentEditable` olur; yazılan metin belgeye işler.
  - Üç renk seçici: **arka plan**, **yazı**, **bağlantı** rengi canlı değişir.
  - **Fotoğraf** (dosyadan `FileReader` → dataURL) ve **Adresten** (URL) yeni
    görsel; **Metin ekle** yeni taşınabilir metin kutusu bırakır.
  - **Kaydet**: belge alan adı bazında `app_data_dir/editor.json` dosyasına
    yazılır; sayfa yenilense de uygulama yeniden açılsa da `apply_for` aynı
    düzeni geri getirir (araç çubuğu açmadan).
  - **Sıfırla**: tüm düzenlemeleri geri alır, eklenen öğeleri kaldırır ve
    kayıtlı belgeyi siler.
  - Sayfada Tauri IPC'si olmadığı için “Kaydet/Sıfırla” istekleri `status()`
    yoklamasıyla Rust'a taşınır; sonuç sayfadaki notta gösterilir.

### ADIM 9 — araç çubuğu garantisi, video hazırlanıyor katmanı, Chrome köprüsü

- [x] **Üst araç çubuğu artık hiçbir koşulda örtülmez** — alt webview'ler pencere
  üzerinde ayrı bir yerel katman olarak çizildiği için (arayüzün *üstünde*)
  yanlış/eski bir `y` değeri çubuğu kapatabiliyordu. Yerleşim üç kuralla
  garantilendi:
  1. **Taze ölçüm:** `tab_sync` çağrısından hemen önce içerik alanı doğrudan
     DOM'dan okunur (`readContentRect`) — React state'i bir kare geç kalsa bile
     konum doğrudur.
  2. **Geometrik kırpma:** her panel `clampPaneRect()` ile içerik alanına
     kırpılır; `y` asla içerik alanının üst kenarının (araç çubuğu + sekme
     şeridi + durum şeritlerinin altı) üstüne çıkamaz.
  3. **Rust tarafında ikinci savunma:** `tab_sync` artık `topInset`/`bottomInset`
     alır ve `clamp_pane_area()` ile `y ≥ top_inset` kuralını uygular; panel
     önce boyutlanır, sonra konumlanır, en son gösterilir.
  Yerleşim **anında** (gecikmesiz) gönderilir, 140 ms sonra bir kez tazelenir;
  aynı geometri 400 ms içinde tekrar yazılmaz. Konum değişimleri de izlendiği
  için (`ResizeObserver` + `scroll`) şerit açılıp kapandığında içerik ve alt
  webview birlikte kayar.
- [x] **Video arka planı “hazırlanıyor” katmanı** — `.mp4`/`.webm` seçildiği an
  ekranın ortasında cam efektli (`backdrop-blur`) bir katman açılır: **🎬 Video
  arka planı hazırlanıyor…** + dosya adı + ilerleme çubuğu. Video `asset://`
  (`convertFileSrc`) ya da güvenli Blob üzerinden yüklenir; **ilk kare
  çözülünce** (`onLoadedData`) katman kendiliğinden kapanır ve video
  `object-cover` ile tam ekran oynar. Biçim `canPlayType` ile seçim anında
  denetlenir; desteklenmiyorsa dosya hiç kaydedilmez ve net bir uyarı çıkar.
  Zaman aşımı (12 s), kod çözme hatası ve eksik dosya ayrı mesajlarla bildirilir
  — katman sonsuza kadar dönmez, arayüz donmaz.
- [x] **Chrome Web Store uyumluluğu + Eklenti Köprüsü** — ~~her sekme
  webview'ine `window.chrome` uyumluluk betiği enjekte edilir~~ → **ADIM 20'de
  kaldırıldı**: sayfaya sahte API nesnesi enjekte edilmez. Mağaza sayfası
  yerine aşağıdaki **Eklenti Köprüsü** şeridi kullanılır.
  Ayrıca bir Chrome Web Store eklenti sayfası açıldığında araç çubuğunun
  altında ince bir şerit görünür: **⚡ Cracknostu Eklenti Köprüsü** —
  “*… eklentisinin açık kaynak sürümünü tek tıkla kur*”. Düğme, eklentinin adını
  algılayıp GreasyFork'ta eşdeğerini arar (`pickBestHit`), bulduğunu indirir,
  ayrıştırır ve etkinleştirir. Şerit sayfayı engellemez, her an kapatılabilir ve
  kapatıldığı hedef için bir daha açılmaz.

### ADIM 10 — katman garantisi, sunucusuz kimlik, ortak tarayıcı, uçtan uca ses

- [x] **Katman hatası kesin çözüldü** — fotoğraf/GIF/`.mp4` yeni sekme arka planı
  seçildiğinde ya da sekme değiştirildiğinde üstteki adres çubuğu ve sağ üst
  düğmeler kayboluyordu. Artık kural tek: arka plan katmanı `z-index: 0` +
  `pointer-events: none`, yeni sekme sahnesi `z-10`, araçlar `z-20`, **araç
  çubuğu ve sekme şeridi `z-index: 40` / `position: relative`**. `<main>`
  `relative isolate` olduğu için hiçbir gölge/efekt katmanı bu ikisinin üstüne
  çıkamaz. `scripts/test-home.mjs` bu sözleşmeyi her medya türü için doğrular.
- [x] **Sunucusuz kimlik (`CRK-XXXX-XXXX`)** — e-posta yok, sunucu yok, veritabanı
  yok. Cihazda Web Crypto **ECDSA P-256** anahtar çifti üretilir; kısa kimlik
  kodu yalnızca **açık anahtardan** türetilir (deterministik). Özel anahtar
  cihazdan çıkmaz. Dışa aktarım tek satırlık kurtarma anahtarı
  (`CRK1.<gövde>.<sağlama>`) ya da `.crk` dosyasıdır; aynı anahtar uygulamada
  **ve** `cracknostu.pages.dev` üzerinde çalışır (site istemcisi
  `site/cobrowse.js`, biçim birebir test edilir). El sıkışmada kimlik, kodun
  **ECDSA imzasıyla** doğrulanır — doğrulanamayan imza “misafir” sayılır.
- [x] **Çok kişili ortak tarayıcı (WebRTC, katılımcı sınırı yok)** — araç
  çubuğundaki **1.5 px çizgili Kullanıcılar** düğmesi *Ortak Oturum* panelini
  açar. Sahip “Ortak Tarayıcı Başlat” der, tek tıkla kopyalanan **Oda Kodu**
  (`CRK-XXXX-XX`) üretilir. **Yıldız topoloji**: konuklar yalnızca sahibe
  bağlanır, sahip imleç/modu dağıtır → N kişi için N-1 bağlantı açılmaz.
  Her katılımcının faresi `x, y` **oranı** olarak `RTCDataChannel` üzerinden
  gönderilir (40 ms kısıtlama, 6 s bayat temizliği) ve kendi rengi + adıyla
  canlı imleç olarak çizilir. Kabukta `CoBrowseCursors`, açık sayfalarda ise
  **sayfanın içinde** (`src-tauri/scripts/cursors.js`, `co_cursor_push`) —
  çünkü alt webview arayüzün üstünde boyanır.
- [x] **Sadece İzle ↔ Ortak Kullanım** — sahip üst denetimden modu çevirir.
  `watch` modunda yalnızca imleç gösterilir; `control` modunda konukların
  tıklama/kaydırma olayları sayfaya uygulanır (`co_page_action`; yalnızca
  `click|scroll|move`, koordinatlar kırpılır, sayı olarak gömülür). Yetkisiz
  mesajlar hem istemcide hem Rust tarafında reddedilir.
- [x] **Uçtan uca şifreli ses** — mikrofon `getUserMedia` ile alınır, PeerJS
  `call` ile **doğrudan cihazlar arasında** (DTLS-SRTP) akar; hiçbir sunucuda
  kaydedilmez, sinyal dışında sunucu yoktur. Ses hem odada hem **kimlik
  koduyla birebir** (`crk-id-…`) kullanılabilir.
- [x] **Site (`cracknostu.pages.dev`)** — üst menüdeki **Hesap** paneli
  (`site/cobrowse.js`, sıfır bağımlılık) sunucusuz kimliği oluşturur, içe/dışa
  aktarır ve kurtarma anahtarını indirir. Oda kodu, katılımcı listesi ve ses
  düğmeleri **siteden kaldırıldı**: çoklu imleçli ortak tarayıcı ve uçtan uca
  şifreli ses yalnızca uygulamanın içinde çalışır; panel bunu bir bilgi
  kutusuyla açıklar. Ayrıntılar: **ADIM 11**.

### ADIM 11 — gece teması, üç piksel sahne, yalnızca kimlik

- [x] **Tam koyu tema** — zemin `#090C12`, kartlar `#111827` /
  `rgba(17,24,39,0.78)` + `backdrop-blur`, kenarlıklar `#1F2D45`, metin
  `#F1F5F9` / `#94A3B8`, vurgular `#60A5FA` + `#F59E0B`. Eski açık palet
  (`--sky`, `--ink`, `--cream` ve `#cfe6fa`/`#eaf5ff`/`#eef8ff` gibi sabit
  renkler) tamamen kaldırıldı; tokenlar tek yerde tanımlı.
  `scripts/test-site-theme.mjs` paleti ve cam yüzeyleri doğrular.
- [x] **Hesap paneli gece camı** — `rgba(17,24,39,0.94)` zemin, `#2A3C58`
  kenarlık, okunabilirlik için `#C3CFDD` gövde metni, mavi odak halkası;
  panel içindeki kartlar hover'da mavi kenar + `translateY(-4px)` alır.
- [x] **Kapsam daraltması** — panelde yalnızca CRK kimliği var: oluştur, kod
  kopyala, kurtarma anahtarını kopyala/indir, `CRK1.…` içe aktar. “Odaya Katıl”,
  “Oda (Katılımcılar)” ve “Sesli Sohbete Katıl” bölümleri kaldırıldı; yerine
  uygulamaya özel özellikleri anlatan bilgi kutusu geldi.
- [x] **Üç piksel sahne (`site/scenes.js`)** — `Gün Batımı`, `Yağmurlu Çardak`
  (fırtına bulutları, çardak, ekran ışığı yüze vuran figür, animasyonlu yağmur)
  ve `Karlı Oda` (karlı pencere, gece şehri, sıcak lamba, masada silüet).
  Sahneler 480×270 çözünürlükte çizilir, `image-rendering: pixelated` ile
  büyütülür; statik katman bir kez çizilip her karede offscreen tuvalden
  kopyalanır. Sağ alt köşedeki üç düğme tek tıkla geçiş yapar.
  Aynı kod Node'da PNG üretir: `node scripts/render-site-scenes.mjs` →
  `docs/site-scene-{sunset,rain,snow}.png`.

<p align="center">
  <img src="docs/site-scene-sunset.png" width="31%" alt="Gün Batımı sahnesi" />
  <img src="docs/site-scene-rain.png" width="31%" alt="Yağmurlu Çardak sahnesi" />
  <img src="docs/site-scene-snow.png" width="31%" alt="Karlı Oda sahnesi" />
</p>
- [x] **Hareket** — başlık/kart/video pencereleri kaydırmada **100 ms**
  adımlarla yukarıdan aşağıya süzülür (en çok 400 ms gecikme), hover'da mavi
  kenar + `translateY(-4px)`, hero logosu `float` ile yüzer, arka planda
  süzülen piksel yıldızlar (`canvas#site-stars`) parıldar. `prefers-reduced-motion`
  hepsini kapatır.
- [x] **Metin** — başlık **“Cracknostu — Gizli olmalısın.”**, açıklama “Bulut
  takibi yok, merkezi sunucu yok; gizli kalman ve özgürce gezmen için
  tasarlandı.”, footer “Cracknostu — Gizli, sakin ve sınır tanımayan gezinme
  deneyimi.” “Hesapsız” sözcüğü siteden tamamen çıkarıldı. Kapanış CTA'sı
  piksel fontla yaz-sil döngüsü yapar: *Senin özgürlüğün çok önemli.* →
  *Senin mutlu olman çok değerli.* → *Sınırlarla uğraşma; sınır istemiyorsan
  burası senin evin gibi hisset.* ve yanıp sönen kalın `|` imleci taşır.
- [x] **Gerçek `.mp4` pencereleri** — dört zikzak vitrin penceresi
  `videos/demo1.mp4`…`demo4.mp4` dosyalarını `autoplay loop muted playsinline
  preload="metadata"` ile tam çerçeve oynatır; dosya yoksa (bugün olduğu gibi)
  canlı animasyonlu simülasyon devreye girer.
- [x] **Doğrulama** — `scripts/test-site-theme.mjs` (15 kontrol) kaynak
  sözleşmesini, `scripts/test-site-dom.mjs` (9 kontrol) `jsdom` içinde gerçek
  davranışı denetler: sahne geçişi, çizim çağrıları, CTA daktilosu, panel
  açma/kapama, CRK kimliği üretimi ve hesaplanan gece renkleri.

### ADIM 12 — Akıllı Hızlandırma ve Bağlantı Kurtarma Motoru

- [x] **Turbo hızlandırma (istek aşamasında).** `src-tauri/scripts/turbo.js`
  her sekme webview'ine başlangıç betiği olarak enjekte edilir ve sayfanın
  kendi betiklerinden **önce** çalışır. `fetch`, `XMLHttpRequest` ve
  `navigator.sendBeacon` sarmalanır: 56 reklam/izleyici alan adı, reklam yolu
  desenleri ve **1,5 MB üstü** tek kaynaklar daha yola çıkmadan kesilir.
  Statik bileşenler (CSS/JS/font/görsel) `cracknostu-turbo-v1` Cache
  Storage'ında **7 gün** tutulur; bir sonraki açılışta ağa çıkılmaz.
- [x] **Akıllı kurtarma ekranı.** Sayfa **10 saniye** içinde açılmazsa
  (`ERR_CONNECTION_TIMED_OUT`), DNS çözümlenemezse ya da sunucu
  **502/503/504** dönerse tarayıcının ham hata sayfası yerine
  **Cracknostu Akıllı Kurtarma Ekranı** gelir. Üç seçenek sabit sırayla:
  **1. Çevrimdışı Kasadan Aç**, **2. Web Arşivinden (Wayback Machine) Getir**,
  **3. Akıllı Otomatik Yeniden Deneme** (her **3 saniyede** bir hafif TCP
  kontrolü, sunucu gelince sayfa kendiliğinden yüklenir).
  Rust tarafı `turbo.rs`: sekme başına iptal edilebilir gözcü ipliği
  (`is_watching(label, token)`), `Finished` sonrası hata belgesi doğrulaması
  (`window.__cnTurbo` çalışmadıysa kurtarma açılır) ve aynı adrese birebir
  uyan kasa kaydını bulan `vault::id_for_url`.
- [x] ~~**Akıllı yükleme şeridi.**~~ → **ADIM 21'de kaldırıldı:** adres
  çubuğunun hemen altındaki “⚡ Hızlı Okuma Moduna Geç” şeridi (`LoadMeter`)
  üstte boş alan bırakıyordu. Hızlı okuma işlevi **Ayarlar → Performans**
  panelindeki düğmede duruyor; sayfa artık doğrudan adres çubuğunun bittiği
  çizgiden başlıyor.
- [x] **Ayarlar → Performans ve Ağ.** **Turbo Hızlandırma Modu** ve
  **Otomatik Kurtarma** anahtarları; ağır kaynak engeli ve yerel önbellek alt
  anahtarları; zaman aşımı (5/10/15/20 sn) ve deneme aralığı (2/3/5/10 sn)
  seçicileri; etkin sekmenin canlı sayaçları (engellenen istek, önbellek
  isabeti, kazanılan veri), “Bağlantıyı sına” ve “Önbelleği temizle”.
  Ayarlar `app_data_dir/turbo.json` dosyasına yazılır ve açık sekmelere
  `__cnTurbo.configure()` ile anında itilir.
- [x] **Doğrulama.** `src/lib/turbo.test.ts` (22 `node:test` vakası: eşikler,
  hata sınıflandırma, seçenek sırası, engelleme, önbellek, ilerleme) ve
  `npm run test:turbo` (120 kontrol: Rust komut sözleşmesi, init betiği
  sırası, sayfa betiklerinin metinleri, panel/kurtarma ekranı/şeridin gerçek
  render'ı). `npm run build` ve `tsc --noEmit` temiz.

### ADIM 13 — dinamik siteler iskelette takılmıyor, tarih çakışması bitti

Bildirilen iki hata: **YouTube'un video listesi gri iskelet kutularında
kalıyordu** (başlık ve simge geliyor, içerik gelmiyor) ve **üst ortadaki tarih
`Cracknostu` pencere başlığının üzerine biniyordu**.

- [x] **Ağ katmanı artık siteleri kıramaz (`turbo.js`).** Üç ayrı hata
  birleşiyordu: (1) 1,5 MB üstü yanıtların **reddedilmesi**, YouTube'un
  `youtubei.googleapis.com` JSON yanıtını ve `googlevideo` medya parçalarını
  düşürüyordu; (2) önbelleğe **JavaScript** yazılıp sonraki açılışta
  `Application/octet-stream` MIME'ıyla geri verilmesi Polymer tabanlı
  çalışmayı kırıyordu; (3) `response.clone().arrayBuffer()` zincirindeki
  yakalanmayan söz reddi isteği sessizce askıda bırakıyordu. Düzeltmeler:
  `PROTECTED_HOSTS` (`youtube.com`, `youtube-nocookie.com`, `youtu.be`,
  `ytimg.com`, `ggpht.com`, `googlevideo.com`, `googleapis.com`,
  `gstatic.com`, `googleusercontent.com`) engel kararından **önce** denetlenir;
  yanıt boyutu nedeniyle istek **reddedilmez**, yalnızca önbelleğe yazılmaz;
  `CACHEABLE_RE` JavaScript'i dışlar; `mimeOf()` gerçek `Response` üretir;
  önbellek okuma/yazma `arrayBuffer` ile ikili güvenli ve asla reddetmez;
  yol desenleri yalnızca **üçüncü taraf** isteklerde uygulanır (sitenin kendi
  `/ads/` benzeri yolları kesilmez); `fetch`/`XHR` çağrıları `safeFetch`
  üzerinden geçer ve tüm gövde `try/catch` ile korunur.
- [x] **Kurtarma ekranı yanlış alarm vermez.** `recovery.js` artık
  `hasContent()` ile içerik denetimi yapar: video/`main`/`article`/`form`/
  tablo ya da 160+ karakter metin varsa **iskelet hâlinde çalışan** sayfaya
  10 saniye sonra kurtarma ekranı basılmaz; 5xx algılaması yalnızca kısa
  (<900 karakter) hata sayfalarında geçerlidir. Rust gözcüsü de kurtarma
  açmadan önce `page_alive()` ile `document.readyState` ve metin uzunluğunu
  ölçer; yavaş ama canlı sayfa kesilmez.
- [x] **Şifreli DNS varsayılanı kapalı.** `DEFAULT_DOH = { id: "system" }`,
  arayüzde **“Sistem Varsayılanı (Kapalı)”** olarak görünür; hiçbir seçim
  WebKit/WebView komut satırı bayrağı veya ortam değişkeni üretmez (sözleşme
  testiyle kilitli), bu yüzden DoH seçimi ağ yığınını kilitleyemez.
- [x] **Tarih artık araç çubuğunda.** Yüzen saat yalnızca saati/dakikayı/
  saniyeyi gösterir; tarih `ToolbarDate` bileşeniyle araç çubuğunun sağında,
  diğer düğmelerle aynı hizada tek satırlık sessiz bir etikettir
  (`data-toolbar-date`), dar pencerede gizlenir ve dakikada bir tazelenir.
  Böylece sistem pencere başlığıyla çakışma geometrik olarak imkânsızdır.
- [x] **Doğrulama.** Yeni `npm run test:sites` (53 kontrol: korunan alan
  adları, boyut reddinin **yokluğu**, JS önbelleğe alınmama, MIME, kurtarma
  içerik denetimi, Rust `page_alive`, kalkan korunan listesi, WebKit bayrağı
  yokluğu, DoH varsayılanı ve tarih bileşeninin gerçek render'ı).
  `npm test` (toplam 15 betik), `tsc --noEmit` ve `npm run build` temiz;
  Rust tarafı bu ortamda derlenemediği için yalnızca kaynak sözleşmesiyle
  doğrulandı.

### ADIM 14 — sıfır gecikmeli arka plan motorları

Tüm özellikler açık kalır, ama hiçbiri sayfa açılışını bekletmez ve hiçbiri
video oynatmayı bozmaz.

- [x] **Bellek içi kural tablosu.** Kalkan artık her istek/yönlendirmede dizi
  taraması yapmıyor: `PROTECTED_HOSTS` bir `HashSet`, engel listesi bir
  `HashMap` olarak `OnceLock` ile **bir kez** kurulur ve alan adının
  etiket sonekleri (`a.b.example.com` → `b.example.com` → `example.com`)
  üzerinden karma aramasıyla yanıtlanır — mikrosaniyeler. Kilit, dosya
  okuma veya ağ beklemesi yok.
- [x] **Sondalar yürütücüyü bekletmez.** DNS/TCP sondası (`probe`) artık
  `spawn_blocking` ile ayrı iş parçacığında koşar; ağ gözcüsü ve `Finished`
  doğrulaması bir DNS cevabını beklemez.
- [x] **Eklenti listesi ve betik gövdeleri bellekte.** `extensions::inject`
  her gezinmede `extensions.json` ve `.js` dosyalarını diskten okumuyor;
  `STORE_CACHE` / `SCRIPT_CACHE` ile bellekten servis ediliyor, her
  yazma/silme `invalidate()` çağırıyor.
- [x] **Medya asla engellenmez.** Korunan listeye medya CDN'leri eklendi
  (`cloudfront.net`, `akamaihd.net`, `akamaized.net`, `akamai.net`,
  `fastly.net`, `b-cdn.net`, `mux.com`, `vimeocdn.com`, `jwplatform.com`,
  `brightcove.net`, `ttvnw.net`, `scdn.co`, …). Ayrıca **uzantı** kuralı:
  `.m3u8` (HLS), `.mpd` (DASH), `.m4s`/`.ts` (parça), `.mp4`, `.webm`, `.ogv`,
  ses dosyaları ve altyazılar sorgu dizesi yok sayılarak korunur — hem Rust
  (`is_media_url`) hem sayfa betiklerinde (`MEDIA_EXT_RE`).
- [x] **Şifreli DNS.** Varsayılan **“Sistem Varsayılanı (Kapalı)”**; uygulama
  hiçbir proxy döngüsü, WebKit/WebView2 komut satırı bayrağı veya ortam
  değişkeniyle DNS yığınına müdahale etmez. DoH yalnızca **sonda** olarak
  çalışır (kullanıcı “Bağlantıyı sına” dediğinde tek HTTPS sorgusu).
- [x] **Hatasız başlangıç betikleri.** Dokuz sayfa betiğinin (`turbo`,
  `recovery`, `shield_guard`, `zapper`, `editor`, `find`, `reader`, `cursors`,
  `vault_capture`) tamamı tek IIFE + `try/catch` içinde: tek bir betik hatası
  sitenin kendi JavaScript'ini durdurmaz, konsola hata basmaz. Eklentiler
  zaten `onCleanup` sarmalayıcısıyla yakalanıyor.
- [x] **Ertelenmiş çalışma.** DOM'a dokunan işler (`cleanDom`,
  `observeResources`, imleç katmanı, zapper kuralları) `requestIdleCallback`
  ile, desteklenmezse `DOMContentLoaded`/`setTimeout(0)` ile **ilk çizimden
  sonra** çalışır. Ağ sarmalayıcıları yalnızca `document-start`'ta kurulur
  (birkaç yüz bayt); ağır iş yoktur.
- [x] **Oynatıcıya dokunulmaz.** Hiçbir betik `HTMLVideoElement`,
  `HTMLMediaElement` veya `MediaSource` prototipini yamalamaz (testle
  kilitli); video yalnızca standart element API'leriyle (kullanıcı açıkça
  istediğinde hız/atlama) kullanılır.
- [x] **Donanım hızlandırma açık.** `tune_graphics()` webview oluşmadan önce
  compositing/DMA-BUF yolunu kapatan ortam değişkenlerini
  (`WEBKIT_DISABLE_COMPOSITING_MODE`, `WEBKIT_DISABLE_DMABUF_RENDERER`,
  `LIBGL_ALWAYS_SOFTWARE`, yazılım `GALLIUM_DRIVER`, `GST_VIDEO_SINK=fake`)
  kaldırır. Windows'ta `additionalBrowserArgs` ile GPU rasterizasyonu, sıfır
  kopya ve donanımsal video kod çözme açıktır; `--disable-gpu` hiçbir yerde
  yoktur.
- [x] **Doğrulama.** Yeni `npm run test:perf` (65 kontrol: bellek içi kural
  tablosu, medya allowlist'i + uzantı kuralı, betik sarmalayıcıları,
  `requestIdleCallback`, prototip yamalanmaması, GPU bayrakları, eklenti
  önbelleği). Rust birim testleri (`shield.rs`: 7 test) `cargo test` ile
  koşulmalı; bu ortamda Rust derleyicisi yok.

### ADIM 15 — video “kutudan çıktığı gibi”: gömülü kodekler (+ ADIM 21'de doğal kimlik)

Hiçbir kullanıcı terminalden kodek paketi kurmaz; **Arch Linux dâhil** her
dağıtımda YouTube videoları doğrudan oynar.

- [x] ~~**Safari WebKit kimliği (User-Agent).**~~ → **ADIM 21'de kaldırıldı:**
  sahte `Macintosh … Safari/605.1.15` kimliği YouTube'da `?themeRefresh=1`
  döngüsüne ve Shorts donmasına yol açıyordu. Alt webview'ler artık motorun
  **doğal sistem User-Agent**'ını kullanır; H.264/MP4 tercihi GStreamer kodek
  sıralamasıyla yapılır. **Tek istisna `google.com`** (ve alt alan adları):
  orada Chrome kimliği kullanılır, böylece “Chrome İndir” uyarısı ve Chrome
  Web Store kısıtı çıkmaz (`ua::user_agent_override`, `ua::is_google_host`).
- [x] **Kodekler `.AppImage` içinde.** `tauri.conf.json →
  bundle.linux.appimage.bundleMediaFramework: true` ile linuxdeploy'un
  GStreamer eklentisi paketlenir; `.github/workflows/build.yml` Linux işi
  `gstreamer1.0-plugins-base/good/bad/ugly`, `gstreamer1.0-libav`,
  `gstreamer1.0-gl` ve `gstreamer1.0-tools` paketlerini kurar,
  `gst-inspect-1.0` ile H.264/AAC/HLS/DASH eklentilerini doğrular, derleme
  öncesi `bundleMediaFramework` ayarını denetler ve **derleme sonrası
  AppImage'ı açıp** içinde `usr/lib/gstreamer-1.0/*` (libav, isomp4, playback)
  dosyalarının gerçekten bulunduğunu doğrular — yoksa iş başarısız olur.
- [x] **Doğrulama.** `npm run test:media` (38 kontrol: sahte Safari kimliğinin
  **yokluğu**, doğal kimlik + google.com istisnası, GPU/önbellek ayarları,
  H.264 kodek tercihi, `bundleMediaFramework`, iş akışındaki kodek kurulumu ve
  paket içi denetim). `cargo test` (ua.rs: 5 test) yerelde koşulmalı.

### ADIM 16 — bulut derlemesini durduran iki hata

GitHub Actions derlemesi (Windows + Android + Linux) iki yerde kırılıyordu;
ikisi de düzeltildi.

- [x] **Rust `E0597` — `shield.rs`.** `category_for_host` içinde geçici
  iterator doğrudan döndürülüyordu
  (`suffixes(&host).find_map(...)`), bu yüzden `host` ödüncü blok sonuna kadar
  yaşayamıyordu (*“`host` does not live long enough”*). İfade rustc'nin
  önerdiği gibi bir yerel değişkene alındı:
  `let found = suffixes(&host).find_map(|candidate| map.get(candidate).copied()); found`
  (`#[allow(clippy::let_and_return)]` gerekçesiyle birlikte belgelendi).
- [x] **Linux `apt-get` — `build.yml`.** GStreamer adımı `libgstreamer1.0-dev`
  ve `libgstreamer-plugins-base1.0-dev` kurmaya çalışıyordu; Ubuntu 22.04'te
  bunlar `libunwind-dev` ile çakışıp
  *“unmet dependencies … Unable to correct problems, you have held broken
  packages”* hatası veriyordu. Uygulama GStreamer başlıklarına **derleme
  zamanında ihtiyaç duymaz**; adım artık yalnızca çalışma zamanı kodek
  paketlerini kurar (`gstreamer1.0-plugins-base/good/bad/ugly`,
  `gstreamer1.0-libav`, `gstreamer1.0-gl`, `gstreamer1.0-tools`).
  `npm run test:media` bu iki hatayı regresyon olarak kilitler.

### ADIM 17 — kodek denetiminde doğru HLS eklentisi adı

Actions'daki `GStreamer medya kodekleri` adımı `avdec_h264` ve `avdec_aac`
bulunduğu hâlde **`hlsdl bulunamadı`** diyerek `exit 1` veriyordu: Ubuntu
22.04 / GStreamer 1.20'de HLS eklentisinin adı **`hlsdemux`**'tur ve
`gstreamer1.0-plugins-bad` içinde yerleşik gelir; `hlsdl` ise ayrı bir üçüncü
parti kütüphanedir ve gerekmez.

- [x] Denetim listesi `avdec_h264 avdec_aac hlsdemux dashdemux` olarak
  düzeltildi; `hlsdl` hiçbir yerde aranmıyor (`build.yml`, `BUILD.md`).
- [x] Hata mesajı hangi paketlerin eksik olabileceğini söylüyor
  (`gstreamer1.0-plugins-{good,bad,libav}`).
- [x] `npm run test:media` bu adı regresyon olarak kilitler
  (`hlsdemux` var, `hlsdl` aranmıyor) — 31 kontrol.

### ADIM 18 — adres çubuğu ve ← / → artık gerçek tarayıcı gibi

İki ayrı hata vardı:

1. **Adres çubuğu reklam iframe'lerini gösteriyordu.** `on_navigation` geri
   çağrımı her gezinmeyi arayüze "navigate" olarak bildiriyordu; bu geri çağrım
   çerçeve bilgisi taşımadığı için gizli `<iframe>` çerçevelerinin
   (`googlesyndication.com`, `doubleclick.net`, `sodar`…) yüklemeleri bile
   adres çubuğunu ve sekme geçmişini değiştiriyordu.
2. **SPA gezinmeleri görünmüyordu.** YouTube'da yorum → video, `/shorts/…`,
   Reddit/GitHub bölüm geçişleri `history.pushState` kullandığı için belge
   yenilenmiyor, adres çubuğu eski adreste kalıyordu. Geri/İleri düğmeleri de
   geçmişte gezinmek yerine adresi **yeniden yüklüyordu**.

Çözüm üç katmanlı:

> **ADIM 20'de sadeleşti.** Sayfaya enjekte edilen `location.js` betiği,
> `window.chrome` taklidi ve 200 ms'lik `tab_location` yoklaması **tamamen
> kaldırıldı**. Adres çubuğu yalnızca Rust'ın yerleşik olaylarından beslenir.

- [x] **Adres yalnızca yerleşik olaylardan.** `on_navigation` (gezinme) ve
  `on_page_load` (belge yüklemesi). Adres şu üç kuralı geçerse yazılır:
  `http`/`https`, reklam/izleme alan adı **değil** (`googlesyndication.com`,
  `doubleclick.net`, `sodar`, `googleadservices.com`, `2mdn.net`…), mevcut
  belgeyle **aynı köken**. Böylece reklam `<iframe>`'leri adres çubuğuna
  yazılamaz; asıl belge geçişleri `on_page_load` ile gelir.
- [x] **Gerçek geçmiş.** ← / → (ve Alt+← / Alt+→) `tab_history` ile
  `history.back()` / `history.forward()` çağırır: aynı sekmenin kendi
  geçmişinde gezinir; adres yeniden yüklenmez. Sunucu yönlendirmeleri
  (`http://` → `https://`) yeni girdi açmaz, mevcut girdiyi günceller.
- [x] **SPA sınırı (bilinçli).** Sayfa betiği enjekte edilmediği için
  `pushState` ile değişen adres, belge yenilenene kadar adres çubuğuna
  yansımaz. Bu, Shorts/oynatıcı donmalarını önleyen sıfır-enjeksiyon
  kararının bilinçli bedelidir.

`npm run test:location` (42 kontrol) bu sözleşmeyi kilitler: enjeksiyonun
yokluğu, süzgeç kuralları, geri/ileri komutu ve arayüz kablolaması.

### ADIM 19 — Shorts kesintisiz, RAM kontrollü

Üç ayrı belirti, üç ayrı kök neden:

1. **YouTube Shorts'ta 3. video açılmıyordu.** Motor varsayılan olarak
   “kullanıcı etkileşimi olmadan oynatma”yı engelliyordu; ayrıca adres
   sarmalayıcısı `pushState` çağrısının dönüş değerini ve zamanlamasını
   etkiliyordu.
2. **Uzun kullanımda RAM büyüyordu.** Ekran dışında kalan onlarca eski
   `<video>` öğesinin çözücüleri ve tamponları serbest bırakılmıyordu.
   (Bu maddeye yönelik sayfa betiği **geri alındı** — aşağıdaki nota bakın.)
3. **Arka plan sekmeleri bellekte kalıyordu.** Açık her sekme, sayfasıyla
   birlikte yaşıyordu.

Yapılanlar:

> **Hepsi tüm siteler için geçerlidir.** YouTube yalnızca belirtinin görüldüğü
> yerdi; kodda hiçbir alan adı listesi yok. Sekmelerin her biri aynı yoldan
> (`create_tab_webview`) oluştuğu için medya ayarları **her** adrese uygulanır,
> iki betik **her** sayfaya enjekte edilir ve uyku kuralı adresin şemasına
> bakar (`http`/`https`) — hangi site olduğu önemli değil. `pushState` /
> `replaceState` / `popstate` / `hashchange` standart API'lerdir; YouTube'a özgü
> `yt-navigate-finish` yalnızca **ek** dinleyicidir. Bilinçli tek istisna:
> çevrimdışı kasa sayfaları (`vault://`) uyutulmaz.

- [x] **Otomatik oynatma açık** (`src-tauri/src/media.rs`): alt webview
  oluşturulur oluşturulmaz `media-playback-requires-user-gesture = false`,
  `enable-mediasource = true`, `enable-media-stream = true` uygulanır
  (WebKitGTK; Windows'ta eşdeğeri `--autoplay-policy=no-user-gesture-required`
  bayrağıdır). **ADIM 21**'de buna `enable-page-cache`,
  `hardware-acceleration-policy = ALWAYS` ve `CacheModel::WebBrowser`
  eklendi; sayfaya yine hiçbir medya betiği enjekte edilmez.
- [x] ~~**Adres bildirimi tamamen asenkron** (`location.js`)~~ → **ADIM 20'de
  kaldırıldı**: sayfaya enjekte edilen geçmiş sarmalayıcısı yok. Adres Rust
  tarafındaki yerleşik olaylardan geliyor.
- [x] ~~**Video tamponu temizliği** (`src-tauri/scripts/media.js`)~~ →
  **tamamen kaldırıldı.** Ekran dışı eski videoların `src` özniteliğini silip
  `load()` çağıran bu betik, YouTube Shorts oynatıcısının kendi yönettiği
  `MediaSource` akışını bozuyordu: kaydırdıkça sonraki videolar açılmıyordu.
  Artık **hiçbir** betik `<video>` öğesine, `MediaSource`/`SourceBuffer`
  nesnesine, `preload` değerine ya da oynatma durumuna dokunmaz. Bellek
  yönetimi yalnızca iki güvenli yolla yapılır: otomatik oynatma ayarları ve
  arka plan sekmelerini uyutma. `src-tauri/scripts/media.js` dosyası silindi,
  `media.rs` yalnızca `apply_webview_settings` içerir.
- [x] **Akıllı RAM Tasarrufu** (`tab_hibernate`): 5 dakikadan uzun süre arka
  planda kalan sekmenin webview'i kapatılır — RAM ve donanım çözücüleri
  serbest kalır. Sekmenin **başlığı, simgesi ve adresi korunur**; kaydırma
  konumu Rust tarafında saklanır, sekmeye dönüldüğü an sayfa **kaldığı
  yerden** açılır. Ses/video oynatan sekmeler uyutulmaz. Sekme şeridinde ay
  simgesi görünür.
- [x] **Etkin sekme asla uyumaz.** Uyku kararı hem arayüzde (`shouldHibernate`
  → `active`/`visible`), hem durum makinesinde (`sleep` eylemi etkin sekmeyi
  reddeder), hem de sahne eşitlemesinde korunur: görünür bir sekme uykuya
  düşmüşse anında uyandırılır ve alt webview yeniden kurulur (`wakeNonce`).
  Böylece uyku isteği ile sekme değişimi aynı ana denk gelse bile ekranda
  boş/kart kaplı bir alan kalmaz.
- [x] **Yer tutucu kart yalnızca önizlemede.** Masaüstünde sayfa yüklüyken
  içerik alanında `WebStage` (simge + alan adı + “Ana sayfa”) **hiç render
  edilmez** (`null`); alanın tamamı alt webview'e aittir ve webview araç
  çubuğunun hemen altından başlar. Bileşen yalnızca tarayıcı önizlemesinde
  (gerçek webview yokken) kullanılır.
- [x] **Ayarlar → Performans**: “Akıllı RAM Tasarrufu (Arka Plan Sekmelerini
  Uyut)” anahtarı, varsayılan **açık** (5 dakika; `sleepAfterMs` ile
  ayarlanabilir, 1–30 dakika aralığında).

`npm run test:memory` (60 kontrol) bu sözleşmeyi kilitler: medya ayarları,
**hiçbir enjeksiyonun olmaması**, **video/MediaSource müdahalesinin yokluğu**
(`media.js` silindi, geri gelmemesi test edilir), uyku kararı,
etkin sekmenin uyutulmaması, kaydırma geri yüklemesi, ayar anahtarı ve **site
bağımsızlığı** (medya ayarları hiçbir alan adına koşullanmaz; adres çubuğundaki
alan adı listesi yalnızca reklam/izleme çerçevelerini **dışlamak** içindir).

### ADIM 20 — sıfırlama: saf webview, sıfır enjeksiyon, sıfır ofset

Bu adım **yeni özellik eklemez**; önceki adımlarda biriken yama kodunu siler.
Üç belirti, tek karar: *sayfa motoru saf kalsın, geometri tek ölçümden gelsin.*

- [x] **Üstteki boş mavi şerit (≈220 px) yok edildi.** Kaynağı netti:
  `overlayInset()` açık bir katman ölçülmediğinde **220 px** varsayılan kaydırma
  uyguluyordu ve popover'lar açık olmasa da kendini katman olarak kaydedebiliyordu.
  Silinenler: `overlayInset`, `insetPaneRects`, `OVERLAY_DEFAULT_SHIFT`,
  `OVERLAY_EDGE_GAP`, `OVERLAY_MIN_VISIBLE`, `setOverlayBottom`,
  `useOverlayPanel` (panel alt kenarı ölçümü) ve `bottomGapOf`.
  Artık:
  - içerik alanı `getBoundingClientRect()` ile **olduğu gibi** ölçülür ve
    `tab_sync`'e hiçbir pay eklenmeden/çıkarılmadan gönderilir,
  - `tab_sync` isteğinde `bottomInset` alanı **yoktur** (Rust tarafında da
    kaldırıldı),
  - tek panelde dikdörtgen tam olarak ölçülen alandır: sayfa araç çubuğunun
    bittiği çizgiden başlar, pencerenin en altına kadar uzanır,
  - geçerli bir `http(s)` adresi varken masaüstünde yer tutucu bileşen
    **`null`** döner — mavi kart hiç render edilmez.
- [x] **Menü açıkken kaydırma yok, yalnızca gizleme.** Herhangi bir
  menü/popover açıkken `visible: false`, kapandığı an `visible: true`. Sayfa
  aşağı itilmez, yüksekliği kısaltılmaz; menü kapanınca aynı dikdörtgende
  anında geri gelir.
- [x] **Sayfa içi JavaScript müdahaleleri tamamen kaldırıldı.**
  - `src-tauri/scripts/location.js` (pushState/replaceState/popstate
    sarmalayıcıları, `window.__cnLocation`) **silindi**,
  - `src-tauri/src/location.rs` ve `src-tauri/src/chrome.rs` (`window.chrome`
    taklidi) **silindi**; `lib.rs`/`browser.rs` enjeksiyonları kaldırıldı,
  - arayüzdeki 200 ms'lik `tab_location` yoklaması ve `readLocation` köprüsü
    kaldırıldı; `lib/location.ts` yalnızca saf yardımcıları tutar,
  - `src-tauri/scripts/media.js` (video/MediaSource tampon temizliği) daha önce
    kaldırılmıştı; geri gelmemesi test edilir.
- [x] **Adres çubuğu yalnızca Rust'ın yerleşik olaylarından.** `on_navigation`
  ve `on_page_load`. `address_for()` süzgeci: `http`/`https`, reklam/izleme
  alan adı değil (`AD_HOSTS`: googlesyndication, doubleclick, sodar,
  googleadservices, googletagmanager, 2mdn, …), mevcut belgeyle aynı köken.
  Böylece reklam `<iframe>`'leri adres çubuğuna yazılamaz.
- [x] **Medya ayarları üç temel ayara indi.** `media.rs` (ADIM 21'de
  `apply_webview_settings` olarak genişledi) üç oynatma ayarını uygular:
  `set_media_playback_requires_user_gesture(false)`,
  `set_enable_mediasource(true)`, `set_enable_media_stream(true)`.
  `media-playback-allows-inline` kaldırıldı; sayfaya hiçbir medya betiği
  enjekte edilmez. YouTube Shorts motorun kendi oynatıcısıyla çalışır.
- [x] **Geri/ileri korunur.** `tab_history` (`history.back()` / `forward()`)
  ayrı bir `history.rs` modülüne taşındı; davranış aynı.

`npm run test:location` (42) + `npm run test:layout` (45) + `npm run test:memory`
(60) bu sözleşmeyi kilitler: enjeksiyonun yokluğu, ölçümün olduğu gibi
gönderilmesi, ofset matematiğinin silinmesi, reklam süzgeci ve üç medya ayarı.

### ADIM 21 — hız ve Shorts akıcılığı: doğal kimlik, GPU, disk önbelleği

Hiçbir özellik silinmedi (Canlı Web Stüdyosu, Ortak İmleçler, Gizli Dil
Şifrelemesi, Çevrimdışı Kasa, Eklentiler, Bölünmüş Ekran aynen duruyor).
Yalnızca açılış hızı ve video akıcılığı iyileştirildi.

- [x] **Sahte Safari kimliği kaldırıldı (`ua.rs`).** Eski varsayılan
  `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) … Version/17.6
  Safari/605.1.15` dizesi tamamen silindi; YouTube bu kimlikle uyumsuz masaüstü
  akışı gönderiyor, sayfa kendini `?themeRefresh=1` adresine yönlendiriyor ve
  Shorts donuyordu. Artık alt webview'ler **motorun kendi doğal sistem
  User-Agent**'ıyla açılır (`WebviewBuilder::user_agent` çağrılmaz).
  Tek istisna `https://google.com` ve alt alan adları: orada Chrome kimliği
  (`ua::chrome_user_agent`) kullanılır — “Chrome İndir” uyarısı ve Chrome Web
  Store kısıtı için.
- [x] **H.264/MP4 tercihi (Linux).** `lib.rs → tune_codecs()` GStreamer
  sıralamasını ayarlar: `GST_PLUGIN_FEATURE_RANK=avdec_h264:MAX,…` ve
  `vp9dec`, `vavp9dec`, `av1dec`, `dav1ddec`, `vaav1dec`, `vp9alphadecodebin`,
  `av1alphadecodebin` → **0** (yok sayılır). Böylece
  `MediaSource.isTypeSupported(...)` VP9/AV1 için `false` döner, siteler
  **hafif H.264/MP4** akışına düşer: videolar anında başlar, Shorts'ta
  kaydırırken 2./3. video donmaz. Kullanıcı kendi
  `GST_PLUGIN_FEATURE_RANK` değerini verdiyse **dokunulmaz**.
- [x] **WebKitGTK ayarları (`media.rs → apply_webview_settings`).** Her alt
  webview oluşturulduğunda (Linux):
  `set_media_playback_requires_user_gesture(false)`,
  `set_enable_mediasource(true)`, `set_enable_media_stream(true)`,
  `set_enable_page_cache(true)` (geri/ileri anında),
  `set_hardware_acceleration_policy(HardwareAccelerationPolicy::Always)`
  (GPU birleştirme zorunlu).
- [x] **Disk önbelleği (`WebContext`).** Aynı çağrıda
  `context.set_cache_model(CacheModel::WebBrowser)` uygulanır: sık girilen
  sitelerin görselleri, yazı tipleri ve betikleri yerel disk önbelleğinden
  milisaniyeler içinde gelir.
- [x] **“Hızlı Okuma Moduna Geç” şeridi kaldırıldı.** `LoadMeter` bileşeni ve
  `Toolbar` bağlantısı silindi; adres çubuğu ile sayfa arasında hiçbir şerit
  yok. Hızlı okuma işlevi **Ayarlar → Performans** panelindeki düğmede durur.
- [x] **Doğrulama.** `npm run test:media` (38) doğal kimliği, google.com
  istisnasını, beş WebKit ayarını, `CacheModel::WebBrowser`'ı ve kodek
  sıralamasını kilitler; `npm test` tüm süitler yeşil, `npm run build` temiz.
  `cargo check` bu ortamda derleyici olmadığı için CI'da koşar.

### ADIM 22 — gerçek Chromium motoru (Electron) + RAM modu

Arka plan web motoru Linux WebKitGTK'dan **gerçek Chromium'a** (Electron 33)
taşındı. Arayüz (`src/`) ve **tüm özellikler** aynen duruyor: Canlı Web
Stüdyosu, Ortak İmleçler, Gizli Dil Şifrelemesi, Çevrimdışı Kasa, Eklentiler,
Bölünmüş Ekran, Yeni Sekme Video Arka Planı.

- [x] **Mimari.** `electron/main.cjs` ana süreç; her sekme ayrı bir
  **`WebContentsView`** (iframe değil). Böylece YouTube, YouTube Shorts
  (sınırsız kaydırma), Chrome Web Store ve tüm siteler kutudan çıktığı gibi
  açılır: X-Frame-Options/CSP engeli yok, çerezler paylaşılır, kodek sorunu
  yok (H.264/AAC Chromium'un içinde).
- [x] **Sıfır boşluk.** Panel geometrisi `clampPaneArea` ile güvenli alana
  kırpılır: sayfa **tam olarak adres çubuğunun bittiği çizgiden** başlar,
  sağdan/alttan taşmaz, pencereyi boşluksuz doldurur. Aynı kural Rust
  tarafında da vardı; artık tek yerde ve testle kilitli.
- [x] **Arayüz hiç değişmedi.** `electron/preload.cjs`, Tauri v2'nin
  `__TAURI_INTERNALS__` sözleşmesini (`invoke`, `transformCallback`,
  `convertFileSrc`, `plugin:event|listen/unlisten`) birebir uygular. Bu yüzden
  `src/` içindeki **tüm `invoke(...)` çağrıları** aynı adlarla çalışır ve 73
  Tauri komutunun tamamı Electron tarafında karşılanır (test bunu zorunlu
  kılar: eksik komut → test hatası).
- [x] **Belge başı enjeksiyonu.** Kalkan, zapper, düzenleyici, bul, temiz
  okuma, imleçler, turbo ve kurtarma betikleri `src-tauri/scripts/*.js`
  dosyalarının **kendisidir**; `electron/tab-preload.cjs` bunları
  `webFrame.executeJavaScript` ile sayfanın kendi betiklerinden önce çalıştırır
  (CSP'den bağımsız). Uzak sayfalara IPC yetkisi verilmez.
- [x] **Düşük RAM.** Chromium bayrakları (`ram.cjs`): `--process-per-site`
  (aynı site = tek süreç), `--enable-gpu-rasterization`, arka plan
  telemetrisi/servisleri kapalı (`--disable-background-networking`,
  `--disable-component-update`, `--disable-domain-reliability`,
  `--disable-client-side-phishing-detection`, `--disable-sync`,
  `--disable-breakpad`, `--no-pings`), moda göre JS yığın sınırı ve işleyici
  sayısı.
- [x] **RAM Modu (Ayarlar → Performans).** Üç mod: **Tasarruf** (2 dk uyku,
  512 MB JS, 4 işleyici), **Dengeli** (5 dk, 1 GB, 6), **Maksimum Hız**
  (15 dk, 2 GB, 10). Arka planda bekleyen sekmeler eşik dolunca **otomatik
  uyur** (sayfa boşaltılır, RAM ve donanım çözücüleri serbest kalır; başlık,
  simge, adres ve kaydırma konumu korunur). Oynatma süren sekme uyutulmaz.
- [x] **Yerel şifreleme korundu.** `electron/lib/seal.cjs` — **AES-256-GCM**,
  tek kullanımlık 12 baytlık nonce, AAD olarak koleksiyon adı, 120 000 turlu
  ana parola sarmalı, 64+ karakterlik base32 kod, kilitliyken okuma reddi.
  Anahtar işletim sistemi anahtarlığına (Electron `safeStorage`: DPAPI /
  Keychain / libsecret) mühürlenir; mümkün değilse `0600` izinli dosya.
- [x] **Özellikler.** Çevrimdışı kasa (`vault://` protokolü + sıkı CSP),
  Turbo + kurtarma, eklentiler (7 hazır + userscript + GreasyFork arama),
  zapper, Canlı Web Stüdyosu, ortak imleçler (sayfa içi katman), PDF kaydı,
  DoH sondası, çoklu pencere/birleştirme — hepsi Chromium üzerinde.
- [x] **Paketleme.** `electron-builder`: Linux `.AppImage` + `.deb`, Windows
  `.msi` + `-setup.exe`; enjeksiyon betikleri pakete `resources/app-scripts`
  olarak girer ve CI paketi açıp varlığını doğrular. Android `.apk` işi
  (Tauri) korunur; `main` dalına push → otomatik derleme → **Releases/latest**.
- [x] **Doğrulama.** `npm run test:electron` (265 kontrol: gerçek AES-GCM
  gidiş-dönüşü, kurcalama reddi, kilit, kasa protokolü + yol kaçışı, RAM
  bayrakları, GreasyFork ayrıştırma, kalkan listesinin **Rust ile aynı**
  olması, komut yüzeyinin tamlığı, `node --check`); ayrıca **sahte Electron
  ile ana süreç gerçekten yüklenip** IPC komutları çağrılır (kasa kaydı diske
  yazılıyor mu, `WebContentsView` doğru dikdörtgende mi, RAM modu kalıcı mı);
  `tsc --noEmit` temiz;
  `npm run build` temiz; `npm test` tüm süitler yeşil.

---

### ADIM 23 — paket içi logo ve güncel indirme bağlantıları

- [x] **Kırık logo düzeltildi.** Electron üretim paketi arayüzü `file://` ile
  yüklediği için `<img src="/logo-ink.png">` dosya sistemi köküne gidiyor ve
  görsel kırılıyordu (`.AppImage` / `.exe` içinde boş `alt="Cracknostu"`).
  Logo artık **modül olarak, `?inline` ile** içe aktarılıyor
  (`src/lib/brand.ts`): Vite dosyayı `data:image/png;base64,…` olarak gömer.
  Böylece geliştirme, `.AppImage`, `.exe` ve `asar` içinde birebir aynı görünür —
  ağ isteği ya da yol çözümlemesi yok. Favicon da göreli (`./logo-mark.png`).
- [x] **Sitedeki indirme bağlantıları güncellendi.** `site/index.html` (10 düğme)
  ve `site/app.js` (tek kaynak: `RELEASE_FILES`) artık yalnızca beş tireli
  dosyayı gösteriyor: `Cracknostu-1.0.0-setup.exe`, `Cracknostu-1.0.0.msi`,
  `Cracknostu-1.0.0-x86_64.AppImage`, `Cracknostu-1.0.0-amd64.deb`,
  `Cracknostu-1.0.0-universal.apk`. Eski alt çizgili Tauri adları
  (`Cracknostu_1.0.0_amd64.AppImage` vb.) tamamen kaldırıldı.
- [x] **CI yalnızca bu beşini yayınlıyor.** `release` işi beklenmeyen paketleri
  uyarıyla ayıklar, beş dosya tam değilse ya da fazlası varsa yayını iptal eder;
  yükleme kalıpları `*-setup.exe`, `*.msi`, `*-x86_64.AppImage`, `*-amd64.deb`,
  `*-universal.apk` ile sınırlı. `electron-builder.yml` dosya adları sabitlendi.
- [x] **Doğrulama.** `npm run test:assets` (22) ve `npm run test:downloads` (33)
  bu sözleşmeyi kilitler: kaynakta mutlak görsel yolu yok, derlemede logo
  base64 gömülü, site/`app.js`/CI/builder dosya adları birebir aynı.

---

### ADIM 24 — video tam ekranı ve pencere odağı

- [x] **HTML5 tam ekran gerçekten tam ekran.** Bir sitede (YouTube vb.) video
  tam ekrana alındığında Chromium `enter-html-full-screen` yayar; ana süreç
  pencereyi çerçevesiz tam ekrana alır (`win.setFullScreen(true)`) ve arayüze
  `html-fullscreen-change` gönderir. Arayüz bu sırada **kenar çubuğunu, sekme
  şeridini ve araç çubuğunu tamamen kaldırır** (koşullu render — CSS ile
  gizlemek yerine DOM'dan çıkar), dolgu/boşluk ve köşe yuvarlaması sıfırlanır,
  video Chrome'daki gibi kenarlıksız ve `%100` açılır. `ESC` veya sayfanın
  kendisi çıkınca `leave-html-full-screen` gelir ve tüm çubuklar **anında**
  geri gelir. Sekme kapanır veya pencere F11 ile tam ekrandan çıkarsa durum
  sıfırlanır (çubuklar asılı kalmaz).
- [x] **Pencere kendiliğinden öne atlamaz.** `BrowserWindow` açıkça
  `alwaysOnTop: false` ile kurulur. Arka plan döngülerinde `show()`,
  `focus()`, `moveTop()`, `setAlwaysOnTop(true)` **yok**; pencereyi öne alan
  tek çağrı ilk açılıştaki `ready-to-show → show()`. Sekme senkronizasyonu
  alt webview'e odak verirken artık `win.isFocused()` kontrolü var: pencere
  aktif değilken (başka bir uygulamadayken) odak çalınmaz.
- [x] **Doğrulama.** `npm run test:fullscreen` (34 statik sözleşme) ve
  `test:electron` çalışma süiti (67): sahte Electron ile `enter-html-full-screen`
  gerçekten tetiklenir — pencere tam ekrana geçiyor mu, arayüze tam bir olay
  gidiyor mu (yinelenen olay yok), `leave` ile geri dönüyor mu, pencere pasifken
  `webContents.focus()` çağrılmıyor mu.

### ADIM 25 — gerçek `.crx` kurulumu, uzantı paneli ve 157 kişiselleştirme

- [x] **Chrome Web Store'da "⚡ Cracknostu'ya İndir".** Mağaza sayfalarına
  (`chromewebstore.google.com`, `chrome.google.com`) sekme ön yüklemesinden
  `electron/pages/store_install.js` enjekte edilir. Betik mevcut yükle
  düğmesinin **hemen altına** aynı genişlikte bir düğme yerleştirir (bulamazsa
  sağ üstte yüzer). Tıklama, adresten 32 karakterlik kimliği çıkarır ve dar
  köprüyü çağırır: `window.__cnCrxInstall(id) → ipcRenderer.send("cn:crx-install")`.
  Sayfaya genel IPC yetkisi **verilmez**; köprü yalnız `^[a-p]{32}$` desenini
  kabul eder, ana süreç kimliği yeniden doğrular.
- [x] **Gerçek kurulum yolu.** `electron/lib/crx.cjs` paketi Google'ın
  `clients2.google.com/service/update2/crx?response=redirect&prodversion=…&x=id%3D…%26uc`
  ucundan indirir, **CRX3** (`Cr24` + u32 sürüm + u32 başlık boyu) ve **CRX2**
  başlığını atar, düz ZIP'i de kabul eder, ZIP'i `userData/extensions/<ID>`
  klasörüne açar (zip-slip koruması, 4000 dosya sınırı, manifest doğrulaması)
  ve `session.extensions.loadExtension()` (Electron 33'te
  `session.loadExtension()`) ile **anında** yükler. Kayıt defteri
  `extensions/registry.json` (`version: 1`). Uygulama her açılışta
  `crxStore.autoLoad()` ile etkin uzantıları yeniden yükler.
- [x] **Modern "Uzantılar" paneli.** Yapboz düğmesi artık **Uzantılar**
  başlıklı paneli açar: kurulu uzantılar **Tam erişim** ve **Erişim isteği**
  gruplarında listelenir; her satırda simge, ad, sürüm, **raptiye** düğmesi ve
  `⋮` menüsü (**Seçenekler**, **Site erişimi**, **Devre dışı bırak**,
  **Kaldır**) vardır. Altta **"⚙ Uzantıları yönet"** düğmesi yönetim görünümünü
  açar: mağaza bağlantısı/kimlik ile kurulum, `.crx` dosyası, klasör, aç/kapat,
  erişim değiştirme, kaldırma. Raptiyelenen uzantılar araç çubuğunda **adres
  çubuğunun hemen sağında, yapbozun solunda** görünür ve tıklanınca uzantının
  kendi açılır penceresi (`chrome-extension://<ID>/popup.html`) ayrı küçük
  pencerede açılır.
- [x] **157 kişiselleştirme seçeneği, dört kategori.** Görünüm Stüdyosu artık
  sekmeli: **Hazır Temalar** (36: 26 paket — Gökyüzü, Gece Yarısı, Gün Batımı,
  Orman, Siberpunk, Pastel, Minimalist Beyaz, Kahve, Lavanta, Okyanus… + 10
  renk), **Tipografi ve Yazı Düzeni** (36: 20 font ailesi, boyut, kalınlık,
  harf aralığı, satır yüksekliği, başlık ölçeği, harf dönüşümü, metin
  gölgesi/parlama), **Arka Plan ve Doku** (41: `.mp4`/`.webm` video, 12 hazır
  degrade, 6 desen, 6 doku, karartma/bulanıklık/parlaklık/doygunluk),
  **Arayüz, İmleç ve Animasyon** (44: sekme konumu üst/alt/sol/sağ, sekme
  biçimi, 12 sayfa geçişi, 8 imleç, özel imleç, köşe yuvarlaklığı, kenarlık,
  gölge, özel CSS). Sekme konumu gerçek yerleşimi (`layout.tabBar`) sürer;
  geçişler `main[data-page-anim]` üzerinde CSS ana kareleriyle çalışır; video
  arka plan `#cn-bg-video` katmanında oynar.
- [x] **Doğrulama.** `npm run test:crx` (82): sahte CRX3/CRX2/ZIP paketleri
  gerçekten açılır, zip-slip reddedilir, kayıt defteri yeniden açılışta korunur,
  `autoLoad` listesi doğrudur ve mağaza düğmesi sahte DOM'da **birebir etiketiyle**
  yükle düğmesinin altına eklenip tıklamada kimliği köprüye verir.
  `npm run test:appearance` (121): 157 seçenek, dört sekme ve alt sınırları
  (25/20/25/30), 26 paket, 20 font, degrade/desen/doku katalogları,
  normalizasyon kırpmaları ve üretilen CSS. (Bu adımdan sonra tam süit:
  **1645 kontrol** — ADIM 26.)

### ADIM 26 — tam sayfa `cracknostu://` sayfaları, gerçek uzantı popup'ları, iki odaklı kısayollar

- [x] **Tek kısayol tablosu, iki odak durumu.** `src/lib/shortcuts.ts` (arayüz) ve
  `electron/lib/shortcuts.cjs` (ana süreç) **aynı** eylem kimliklerini taşır:
  `Ctrl+T`, `Ctrl+W`, `Ctrl+Shift+T`, `Ctrl+Tab`/`Ctrl+Shift+Tab`, `Ctrl+1…8`,
  `Ctrl+9`, `Ctrl+L`/`Alt+D`, `Ctrl+R`/`F5`, `Ctrl+Shift+R`, `Alt+←`/`Alt+→`,
  `Ctrl+F`, `Ctrl+H`, `Ctrl+J`, `Ctrl+D`, `Ctrl+±/0`, `F11`. Arayüz odaktayken
  React `keydown` tabloyu yürütür; sayfa (`<webview>`) odaktayken tuş olayı
  sayfada doğar, `before-input-event` yakalar ve arayüze `shortcut` olayı olarak
  (`emit("shortcut", { action, label })`) yollar. `Ctrl+Shift+T` en çok 25
  kapatılmış sekmeyi geri açar; `Ctrl+W` kapatan sekme bu yığına düşer.
  Varsayılan dışı (`Ctrl+Shift+X/P/D/E/Delete`, `Ctrl+B/N/Shift+N`) kısayollar
  ayrı tabloda (`customShortcut`) korunur.
- [x] **`cracknostu://` ve `chrome://` dahili adresleri.** `src/lib/internal.ts`
  yedi sayfayı çözer: `settings, extensions, history, downloads, vault, newtab,
  version`. `chrome://`, `cracknostu:` ve `about:` önekleri **aynı** sayfaya
  gider; büyük/küçük harf, sonda eğik çizgi ve alt yol yok sayılır. Adres çubuğu
  `cracknostu://`/`chrome://` yazılmaya başlandığında eşleşen sayfaları
  **öneri listesi** olarak gösterir (`data-internal-suggestions`); `Enter`
  kanonik adrese gider. Dahili adresler arama motoruna **gönderilmez**, yükleme
  göstergesi açılmaz ve o sekmeler için native `WebContentsView` **oluşturulmaz**
  — içerik React ile tam sayfa çizilir.
- [x] **Tam sayfa modern Ayarlar.** `src/components/InternalPages.tsx`: solda
  logo + **Ayarlar** ve 11 simgeli kategori (_Başlayın, Görünüm &
  Kişiselleştirme, Kalkanlar, Gizlilik & Gizli Dil, Arama Motoru, Uzantılar,
  Şifreler & Çevrimdışı Kasa, İndirilenler, Sistem & Performans (RAM Modu),
  Ayarları Sıfırla, Cracknostu Hakkında_); üst-ortada **canlı** “Ayarlarda
  arayın” alanı (31 ayar kaydı üzerinde VE mantığıyla süzer, eşleşen metni
  vurgular, sonuç sayısı ve boş durum gösterir); sağda yuvarlatılmış kartlar,
  satır sonunda hizalı anahtarlar/seçiciler/kaydırıcılar. Görünüm kategorisi
  157 seçenekli Görünüm Stüdyosu'nu, sistem kategorisi RAM modunu, gizlilik
  kategorisi kalkan/DoH/ana parola panellerini **sayfa içinde** gömer.
  `cracknostu://settings#privacy` gibi çapalar doğru kategoriyi açar; menü ve
  kenar çubuğu artık küçük açılır kutu yerine bu sayfayı açar.
- [x] **Gerçek uzantı popup'ları.** `electron/lib/crx.cjs` her uzantının
  `action.default_popup` (yoksa `browser_action.default_popup`) ve `icons`
  alanını okur; liste öğeleri `popup`, `iconPath` ve gömülü `icon` (data URL)
  döndürür. Raptiyelenen ikona tıklama, ikonun
  `getBoundingClientRect()` ölçüsünü `crx_popup` komutuna **çapa** olarak
  yollar; ana süreç pencere içerik sınırlarını ekran koordinatına çevirir,
  popup'ı (400×560, sınırlar içinde kırpılır) ikonun **hemen altına** sağ
  kenarı hizalı açar (`frame: false`, `resizable: false`, `skipTaskbar: true`).
  Popup odak kaybında (`blur`), pencere taşınınca/boyut değişince veya ikona
  yeniden tıklanınca kapanır. Mağaza sayfasındaki “⚡ Cracknostu'ya İndir”
  düğmesi `.crx`'i arka planda indirip **anında** listeye ve araç çubuğuna
  ekler (`cn:crx-install` → `crx-changed`).
- [x] **Tam ekran ve odak korunur.** HTML5 video tam ekranı (`enter/leave-html-full-screen`
  → `html-fullscreen-change`) yan çubuğu/üst çubukları gizlemeye devam eder;
  pencere kendiliğinden öne atılmaz (`alwaysOnTop: false`, `focus()` yalnız
  `win.isFocused()` iken). Dahili sayfalar bu davranışı değiştirmez.
- [x] **Doğrulama.** `npm run test:internal` (79): adres çözümleme tablosu,
  `chrome://`/`about:` eşleşmeleri, öneri süzme, 11 kategori/31 arama kaydı,
  arama VE mantığı ve vurgulama, kısayol tablosunun **ana süreçle aynı eylem
  kümesi**, tuş→eylem eşlemeleri, `APP_VERSION` ↔ `package.json` eşitliği ve
  `react-dom/server` ile **gerçek SSR** çıktısı (kenar çubuğu, arama alanı,
  ayar kartları, çapa ile açılan kategori, uzantılar/geçmiş/indirilenler/
  kasa/sürüm ekranları, yeni sekme). `npm run test:electron` (210) popup çapası,
  `default_popup` okuma ve mağaza köprüsünü kilitler. Tam süit: **1645 kontrol**.
  Not: bu ortamda Electron ikilisi ve ekran yok; Electron davranışı node
  koşumları ve SSR ile doğrulanır, pencere gerçekten açılmaz.

### ADIM 27 — menü açılınca sayfa kaybolmuyor, uzantılar gerçekten çalışıyor

- [x] **Boş mavi ekran bitti: donmuş sayfa görüntüsü.** Uzantılar/Ayarlar gibi
  bir panel açıldığında native `WebContentsView` katmanı (HTML'in üstüne
  çizildiği için) gizlenmek zorunda; eskiden geriye **boş mavi içerik alanı**
  kalıyordu. Artık `electron/lib/tabs.cjs`:
  - her sayfa yüklendiğinde (`did-finish-load`) ve görünürken 2 sn'de bir
    `webContents.capturePage()` ile **son kareyi** önbelleğe alır (≤1280 px
    genişlik, JPEG kalite 72 → tipik 60–150 KB),
  - `tab_sync` isteğinde `snapshot: true` geldiğinde hazır kareyi **beklemeden**
    `tab-snapshot` olayıyla arayüze yollar, **sonra** panelleri gizler,
  - hazır kare yoksa önce yakalar (en çok 600 ms bekler), sonra gizler —
    böylece menü açılırken ekranda tek bir boş kare bile oluşmaz,
  - sayfa yeniden görünür olunca `rects: []` yollar ve arayüz katmanı kaldırılır.
  Arayüzdeki `data-tab-snapshot` katmanı kareyi panelin arkasına yerleştirir
  (`pointer-events-none`, ekran görüntüsü çıktısındaki gibi sayfa görünür kalır).
- [x] **`__MSG_extName__` yer tutucuları çözüldü.** Chrome mağaza paketleri adı
  `__MSG_extName__` olarak taşır; gerçek ad `_locales/<dil>/messages.json`
  içindedir. `electron/lib/crx.cjs` artık:
  - `default_locale` → `tr` → `en` sırasıyla sözlükleri okur (dosya + `mtime`
    anahtarlı önbellek, yeniden kurulumda bayat ad göstermez),
  - `__MSG_<anahtar>__` yer tutucularını (anahtar büyük/küçük harf duyarsız)
    gerçek metne çevirir,
  - kurulumda adı **klasör taşınmadan önce** çözer, `crx_list` çıktısında da
    çözer — bu yüzden eski kayıtlarda kalmış `__MSG_extName__` bile düzelir,
  - hiç sözlük yoksa yer tutucuyu kullanıcıya göstermez, okunur bir ada düşer.
- [x] **Uzantılar sekmelerle aynı oturumda.** `loadExtension()` yalnız
  `session.defaultSession`'a yapıldığı için sekmeler (`persist:cracknostu`)
  uzantıyı hiç görmüyordu: content script'ler çalışmıyor, sabitlenen ikonun
  popup'ı `chrome-extension://` kaynağını bulamıyordu. Artık tek kaynak
  `TAB_PARTITION = "persist:cracknostu"` ve `sharedTabSession()`:
  `loadChromeExtension`/`unloadChromeExtension` varsayılanı, kurulum yolları,
  `autoLoad` ve **popup penceresinin `webPreferences.session`'ı** bu oturumu
  kullanır. Özel (gizli) pencereler kendi geçici bölümünde kalır — Chrome'daki
  gibi uzantılar gizli pencerede çalışmaz.
- [x] **Eski uyarı notu kaldırıldı.** “Chrome eklentileri (.crx) motor tarafından
  çalıştırılamaz” metni silindi; yerine uzantıların gerçek Chromium motorunda,
  sayfaların oturumunda çalıştığı ve kurulumdan sonra `Ctrl+R` gerektiği yazıyor.
- [x] **Doğrulama.** `npm run test:crx` (**95**) gerçek `_locales` klasörleriyle
  `default_locale`/`tr`/`en` çözümünü, sözlüksüz durumu, kurulum + liste +
  eski kayıt onarımını ve oturum kablolamasını doğrular;
  `npm run test:webview-layout` (**55**) donmuş kare akışını;
  `npm run test:electron` (210) + `test-electron-runtime` (**72**) sahte
  Electron'da `capturePage()` → `tab-snapshot` olayını, JPEG data URL'ini ve
  “kapanınca katman temizlenir” davranışını gerçekten çalıştırır. Tam süit:
  **1673 kontrol**. Not: bu ortamda Electron ikilisi/ekran yok; davranış sahte
  Electron ve node koşumlarıyla doğrulanır.

### ADIM 28 — ortak oda mikrofon olmadan da çalışıyor (doğrudan bağlantı)

İki cihaz/sanal makine arasında denenen ortak odada **katılımcı görünmüyor,
imleç ve ses gelmiyordu**. Neden tek bir noktaya bağlıydı: el sıkışma halka açık
PeerJS sinyal sunucusuna emanetti; sunucuya ulaşılamayan ağda oda hiç
kurulmuyor, dolayısıyla mikrofon/ekran/kare yolları da hiç çalışmıyordu.

- [x] **Mikrofon odanın şartı değil.** Katılım kritik yolu artık yalnız
  `RTCDataChannel`: `hello`/`welcome` → katılımcı listesi → imleçler. Ses
  **yalnızca “Mikrofonu Aç”** düğmesine basıldığında eklenir
  (`RTCRtpSender.addTrack` / ayrı çağrı) ve `getUserMedia` reddedilse bile
  veri kanalı, sayaç (`👤 2 Kişi`) ve imleçler çalışmaya devam eder. Mikrofonu
  olmayan sanal makinelerde oda tam işlevlidir.
- [x] **Yedek doğrudan bağlantı (sinyal sunucusu yok).** Yeni
  `src/lib/coBrowseDirect.ts` sunucusuz el sıkışma sağlar: oda sahibi
  **teklif kodu** üretir (`CRK-DIRECT-1.<base64url>`), konuk bunu yapıştırıp
  **yanıt kodu** alır, oda sahibi yanıtı yapıştırınca veri kanalı doğrudan
  açılır. Tek tıkla kopyalama panelde:
  `data-cobrowse-direct-host` / `data-cobrowse-offer-code` /
  `data-cobrowse-answer-code`. Kodlar SDP + ICE adaylarını taşır; sunucu,
  hesap veya port yönlendirme gerekmez.
- [x] **Google STUN + hazır göstergesi.** `RTCPeerConnection` yapılandırması
  `stun:stun1.l.google.com:19302` (yedek `stun2`/`stun3`, Twilio) içerir ve
  `iceCandidatePoolSize: 4` ile buz toplamayı önden başlatır. Oda açılınca
  sinyal eki doğrulanır ve panelde yeşil **“Bağlantıya Hazır ✓”** rozeti
  (`data-cobrowse-ready`) görünür. Not: `stun:https://google.com` geçerli bir
  ICE adresi değildir (STUN UDP’dir); doğru biçim `stun:<sunucu>:19302`.
- [x] **Canlı sekme görüntüsü + çoklu imleç.** Oda sahibinin **aktif sekmesi**
  `capturePage()` ile 400 ms’de bir kare olarak alınır (`tab_frame` IPC,
  `toJPEG`, ≤960 px / kalite 55) ve **aynı veri kanalından** JPEG olarak
  konuklara gider; konuk bunu sağ altta yüzen `data-cobrowse-stage`
  penceresinde canlı izler. Ekran izni (`getDisplayMedia`) veya sanal ekran
  **gerekmez** — ekransız VM’de de çalışır. Kareler protokolün 4 KB sınırından
  bağımsızdır (`CRKFRAME1:` öneki, `decodeMessage`’dan önce ayrılır). Her iki
  tarafın imleçleri normalize `x, y` oranıyla, kendi rengi ve kullanıcı adıyla
  anında çizilir.
- [x] **Doğrulama.** `src/lib/coBrowseDirect.test.ts` (**9** test) sahte
  `RTCPeerConnection` çiftiyle gerçek kod/mesaj akışını çalıştırır: mikrofon
  olmadan el sıkışma, iki yönlü imleç, JPEG kare gidiş-dönüşü, `addTrack`
  yalnız istendiğinde, bozuk kod reddi. `coBrowseClient.test.ts` (+3 test)
  oda modunda `signalReady`, kare iletimi ve **4 KB sınırını aşan 120 KB
  karenin** geçtiğini doğrular. `test-cobrowse-panel` (**39**) yeni panel
  bölümlerini gerçekten render eder (hazır rozeti, teklif/yanıt kodları,
  `👤 2 Kişi`, canlı kare, mikrofon/ekran izni istememe notu). Tam süit:
  **1701 kontrol**, `tsc` ve `npm run build` temiz. Not: bu ortamda Electron
  ikilisi/ekran yok; iki pencere gerçekten açılmaz, akış node koşumları ve SSR
  ile doğrulanır.

### ADIM 29 — Android/mobil arayüz: güvenli alan, alt gezinti, 4 sütunlu kısayollar

Telefonda arayüz masaüstü düzeniyle açılıyordu: sol kenar çubuğu ve sekme
şeridi ekranı sıkıştırıyor, üstteki adres alanı Android durum çubuğunun altına
giriyor, alttaki gezinti tuşları terminal şeridiyle çakışıyordu.

- [x] **Güvenli alan (safe area).** `<meta viewport>` artık
  `viewport-fit=cover` taşıyor; kök katman telefonda
  `padding-top: max(env(safe-area-inset-top), 28px)` ve
  `padding-bottom: max(env(safe-area-inset-bottom), 20px)` alıyor. Android
  durum çubuğu (saat/pil) ve gezinme tuşları (□ ○ ◁) hiçbir düğmeyi örtmüyor.
  Arayüz iki eşikle daralır: Android kabuğu (`isMobileShell`) **veya**
  genişlik `< 768 px` (`useCompactLayout`, `matchMedia`).
- [x] **Tek sütun.** Sol kenar çubuğu (`hidden md:flex`) ve sekme şeridi
  kompakt düzende **hiç render edilmez**; ana içerik ekranın %100'ünü kullanır,
  kart köşeleri kalkar. Kök katmanda `data-mobile-layout` işareti vardır.
- [x] **Mobil alt gezinti çubuğu** (`src/components/MobileNav.tsx`): modern
  mobil tarayıcılardaki gibi tek satır — **Geri · İleri · Ana Sayfa ·
  Sekmeler [n] · Menü**. Sekmeler düğmesi alt sayfa (bottom sheet) açar:
  başlık + alan adı, etkin sekme işareti, sekme kapatma ve “Yeni sekme”.
  Menü düğmesi masaüstündeki `MainMenu`'yü tam genişlik alt sayfa olarak açar
  (`sheet` kipi); mobilde kenar çubuğu ayarı gizlenir. Dokunma hedefleri
  ≥ 44 px, `Esc` ve arka plana dokunma kapatır.
- [x] **Üst alan sadeleşti.** Telefonda araç çubuğu **tek satır**: yalnız
  kompakt adres çubuğu (44 px, `[data-address-bar]`). Geri/ileri, yenile,
  sayfa menüsü ve tarih üstte çizilmez — gezinme alttadır. Sekme yönetimi
  `[n]` düğmesinden yapılır.
- [x] **Kısayol ızgarası.** Yeni Sekme ekranındaki kısayollar telefonda
  `grid grid-cols-4` ile **4 sütunlu** kompakt ızgara olur (`gap-x-3 gap-y-4`,
  düğme başına ≥ 58 px yükseklik); masaüstünde `md:flex` serbest sıralaması
  korunur. `pirate@cracknostu:~$` terminal şeridi mobilde gizlenir
  (`hidden md:flex`).
- [x] **Doğrulama.** Yeni `npm run test:mobile` (`scripts/test-mobile-layout.mjs`,
  **39 kontrol**): `MobileNav` jsdom'da React 19 ile gerçekten bağlanır —
  beş düğme, `[3]` sayacı, sekmeler sayfasının açılması, sekme seçimi/kapatma,
  “Yeni sekme”, menü sayfası ve `Esc`. Ayrıca kaynak denetimleri: güvenli alan
  boşlukları, `hidden md:flex` kenar çubuğu, gizlenen sekme şeridi/araç
  çubuğu, `grid-cols-4`, `viewport-fit=cover`, 768 px eşiği. `test:fullscreen`
  ve `test:privacy-ui` yeni koşullara göre güncellendi. Tam süit:
  **1742 kontrol**, `tsc` + `npm run build` temiz. Masaüstü önizlemesinde
  `?mobile=1` aynı düzeni açar.

---

## Hızlı başlangıç


### Gereksinimler

| Araç | Sürüm |
| --- | --- |
| Node.js | 20+ |
| Rust | yalnız Android derlemesi için (1.92+, `rustup`) |
| Electron | devDependency olarak gelir (`electron@33`) |
| electron-builder | devDependency olarak gelir |

Platform bağımlılıkları:

- **Windows:** WebView2 (Windows 10/11'de hazır) + MSVC Build Tools.
- **macOS:** `xcode-select --install`.
- **Linux:** `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `build-essential`, `curl`, `wget`, `file`.

### Kurulum ve çalıştırma

```bash
npm install
npm run tauri dev      # masaüstü uygulaması (Rust + arayüz)
npm run tauri build    # Linux: .deb + .AppImage   (Windows'da: .msi + -setup.exe)
npm run android:apk    # Android: .apk
```

> **Linux, Windows ve Android kurulum paketlerinin tamamı** (ön koşullar, adım
> adım komutlar, imzalama, telefona kurma, sık hatalar) → [`BUILD.md`](BUILD.md).
> Windows paketleri Linux'ta derlenemez; `.github/workflows/build.yml` (Actions →
> Paketler → Run workflow) Linux `.deb`/`.AppImage`, Windows `.msi`/`.exe` ve
> Android `.apk` dosyalarını tek seferde üretir, ardından **GitHub Releases**
> sayfasına (`releases/tag/latest`) otomatik yayınlar.

Yalnızca arayüzü tarayıcıda görmek için:

```bash
npm run dev            # http://localhost:1420
```

> Tarayıcı önizlemesinde gerçek sayfa motoru, kasa dosyaları, kalkan sayaçları,
> element zapper ve PDF indirme yoktur; arayüzü göstermek için örnek kasa kartları
> listelenir. Gerçek özellikler `npm run tauri dev` ile çalışır.

### Testler

```bash
npm run test:logic     # geometri, tema, görünüm 53 ayar, ana sayfa, userscript, katman, kimlik + ortak oturum protokolü (121)
npm run test:pdf       # PDF üreteci, font alt kümesi, dosya adı (6 doğrulama)
npm run test:ext       # hazır eklenti betikleri gerçek DOM'da (jsdom, 37 doğrulama)
npm run test:panel     # Eklenti Mağazası paneli gerçek render (17 doğrulama)
npm run test:appearance # Görünüm Stüdyosu gerçek render — 53 ayarın arayüzde olduğu (44 doğrulama)
npm run test:home      # Yeni sekme sahnesi + canlı arka plan + katman sözleşmesi (55 doğrulama)
npm run test:editor    # Sayfa düzenleyici stüdyosu gerçek DOM'da (jsdom, 53 doğrulama)
npm run test:bridge    # CWS ↔ GreasyFork köprüsü + Eklenti Köprüsü şeridi (84 doğrulama)
npm run test:layout    # araç çubuğu garantisi: kırpma + Rust init betiği (38 doğrulama)
npm run test:turbo     # Turbo + kurtarma motoru: Rust sözleşmesi, betikler, panel render (120 doğrulama)
npm run test:sites     # dinamik siteler + tarih: korunan alan adları, DoH varsayılanı (54 doğrulama)
npm run test:perf      # sıfır gecikme + medya güvenliği + GPU bayrakları (65 doğrulama)
npm run test:media     # doğal kimlik + Chromium paket içeriği + kodek ayarları (33 doğrulama)
npm run test:electron  # Electron köprüsü + ana süreç (sahte Electron): AES-GCM kasa, kasa protokolü, WebContentsView, RAM modu, komut yüzeyi (265)
npm run test:session   # WebRTC istemcisi (sahte ağ) + site kimlik uyumu + panel render (45 doğrulama)
npm test               # hepsi birlikte
npx tsc -p tsconfig.json --noEmit
```

---

## Çevrimdışı Kasa

### Akış

1. **Kasaya Kaydet** (adres çubuğunun sağındaki kasa simgesi) yalnızca `http/https` sayfalarında etkindir.
2. Rust, sekmenin webview'ünde `src-tauri/scripts/vault_capture.js` betiğini çalıştırır (`eval_with_callback`).
3. Betik:
   - DOM'un derin kopyasını alır, `<script>`, `<iframe src>`, `preload/prefetch`, `base` ve `meta CSP` etiketlerini ayıklar (arşiv statik ve güvenli kalır),
   - **tüm** `<style>` ve `<link rel=stylesheet>` kurallarını tek bloğa toplar (CSSOM okunamazsa dosya `fetch` ile indirilir),
   - CSS içindeki `url(...)` görsellerini, `<img>`/`currentSrc`/`srcset`/`<picture>`/`poster` ve satır içi `style="…url()"` görsellerini `data:` URI'ye çevirir,
   - açık gölge köklerini (`shadowRoot`) `<template shadowrootmode="open">` olarak gömer.
4. Erişilemeyen görseller `__CN_ASSET_n__` işaretçisi olarak bırakılır; Rust bunları kendi HTTP istemcisiyle (`reqwest`, rustls) indirip yerine koyar, okunamayan stil dosyalarını `<head>` sonuna ekler.
5. Belge, sayfadan **base64 parçalar hâlinde 256 KB'lık dilimlerle** alınır — böylece IPC/betik sonucu boyut sınırlarına takılmaz.
6. `app_data_dir/vault/<id>/index.html` + `meta.json` yazılır; arayüz ilerlemeyi `vault-progress` olayıyla gösterir.

### Disk düzeni

| Platform | Yol |
| --- | --- |
| Windows | `%APPDATA%\com.cracknostu.browser\vault\<id>\` |
| macOS | `~/Library/Application Support/com.cracknostu.browser/vault/<id>/` |
| Linux | `~/.local/share/com.cracknostu.browser/vault/<id>/` |

`meta.json` → `{ id, url, title, host, savedAt, bytes, images, styles }`.

### Sunum ve güvenlik

Kasa sayfaları `register_uri_scheme_protocol("vault")` ile **kendi özel protokolümüzden** sunulur
(Windows/Android'de Tauri bu protokolleri `http://vault.localhost/...` biçiminde çalıştırır):

- Yol doğrulaması: kimlik ve dosya adı yalnızca `[A-Za-z0-9._-]`, ardından `canonicalize` + kök klasör kontrolü.
- Her yanıt `Content-Security-Policy: script-src 'none'; connect-src 'none'; …` başlığıyla gelir —
  arşivdeki satır içi betikler, `onclick` öznitelikleri ve dışa istekler çalışamaz.
- Yanıtlar `Access-Control-Allow-Origin: *` ve `Cache-Control: no-store` ile döner; diskten okunur, ağa çıkılmaz.

### Arayüz

- **Kasa kitaplığı** (`src/components/VaultPage.tsx`): kart ızgarası, kayıt tarihi/boyutu/görsel sayısı, iki adımlı silme onayı, boş durum ve "yenile".
- **Çevrimdışı şerit** (`src/components/OfflineStrip.tsx`): içerik alanının üstünde ince şerit + "Canlı site" düğmesi (orijinal adresi yeni sekmede açar).
- Sekme şeridinde kasa sekmeleri ⚡ işaretiyle görünür; adres çubuğu kasa adresini olduğu gibi gösterir.

---

## Gizlilik Kalkanı

İki katman birlikte çalışır:

| Katman | Yer | Ne yapar |
| --- | --- | --- |
| Gezinme | `src-tauri/src/browser.rs` (`on_navigation`) | Üst düzey gezinmede **zararlı** olarak işaretlenen alan adına gidişi engeller, arayüze `shield` olayı gönderir (bildirim gösterilir). |
| Sayfa | `src-tauri/scripts/shield_guard.js` | Her sekme webview'ine **doküman başında** enjekte edilir; `fetch`, `XMLHttpRequest`, `sendBeacon`, `WebSocket`, `EventSource` çağrılarını ve `script/img/iframe/link/object/embed` kaynaklarını engeller, sayaç tutar. |

- Kural listesi `src-tauri/src/shield.rs` içinde üç kategoride tutulur: `reklam`, `izleyici`, `zararli`. Bir alan adı tüm alt alan adlarını kapsar.
- Sayaçlar sayfada tutulur: `window.__cnShield.snapshot()` → `{ total, paused, site, byCategory, hosts }`.
- Arayüz `shield_status` komutunu ~2,6 s'de bir yoklar (`src/hooks/useShieldStats.ts`); adres çubuğunun sağındaki kalkan simgesi engellenen istek sayısını gösterir.
- Popover (`src/components/ShieldPopover.tsx`): kategori çubukları, en çok engellenen alan adları, kural sayısı ve **bu site için kalkan** anahtarı.
- Anahtar, tercihi sitenin kendi `localStorage`'ında (`__cn_shield_paused__`) saklar; `shield_toggle` komutu sayfadaki `setPaused()` fonksiyonunu çağırır. Böylece tercih **site bazlı** ve yenilemeler arasında kalıcıdır.

---

## Element Zapper

Rahatsız eden kutuyu bir kez gizle; bir daha karşına çıkmasın.

```
araç çubuğu ⚡ ─► zapper_arm ─► scripts/zapper.js seçim moduna girer
                                    │
        fare bir kutunun üzerinde ──┴─► ince açık mavi çerçeve (outline)
                                    │
                       tıklama ─────┴─► kutu DOM'dan kaldırılır
                                    │      seçici kuyruğa eklenir
                    zapper_poll (750 ms) ─► app_data_dir/zapper.json
                                    │
             sayfa yüklenir ────────┴─► apply_for() kuralları uygular
```

- **Kutu seçimi:** fare altındaki öğe satır içi ise (`<strong>`, `<span>`, `<a>`…)
  görsel kapsayıcısına taşınır; böylece çerez bandının içindeki metne tıklamak
  bandın tamamını gizler. Metin paragrafı içindeki bağlantılarda ise bağlantının
  kendisi seçilir.
- **Seçici üretimi:** `#id` → `.sınıf` → `:nth-of-type()` sırasıyla en kısa
  benzersiz CSS yolu üretilir (en fazla 6 seviye).
- **Kalıcılık:** kurallar `app_data_dir/zapper.json` içinde alan adı → kural
  listesi olarak tutulur; site bazlıdır ve uygulama yeniden başlasa da kalır.
- **Her gezinmede:** `browser.rs` sayfa yüklendiğinde (`PageLoadEvent::Finished`)
  o alan adının kurallarını yeniden uygular; SPA gezinmelerinde betik `load`
  olayında kendini tazeler.
- **Geri alma:** zapper menüsü kayıtlı kuralları listeler; tek tek geri alınır ya
  da tamamı silinir. Kurallar silindikten sonra kutu bir sonraki yenilemede geri
  gelir.

## Temiz okuma çıktısı (PDF)

```
reader_extract ─► scripts/reader.js: aday kutuları puanla → en iyi kökü seç
                     │  (metin uzunluğu × (1 − bağlantı yoğunluğu), <article> ek puanı)
                     ▼
              blok listesi: h1–h3 · p · li · quote · code · caption
                     ▼
   src/lib/pdf.ts ─► pdf-lib + gömülü DejaVu alt kümesi
                     ▼
              A4, tek sütun, 64 pt kenar boşluğu, alt bilgi: site + 1 / N
                     ▼
        pdf_save ─► ~/İndirilenler/<başlık> (temiz okuma <tarih>).pdf
```

- **Atlananlar:** `nav`, `header`, `footer`, `aside`, `form`, gizli öğeler ve
  sınıf/kimlik adı reklam–menü–pop-up–çerez–bülten–yorum–ilgili içerik ile
  eşleşen her şey (`JUNK_RE`).
- **Korunanlar:** başlık, künye, ara başlıklar, paragraflar, listeler,
  alıntılar (sol ince çizgi), kod blokları (yumuşak zemin) ve fotoğraf
  altyazıları. Belge başlığı ile aynı olan ilk başlık ve künye tekrarı
  bastırılır.
- **Türkçe:** `public/fonts/reader-*.ttf` DejaVu Sans'tan üretilmiş alt
  kümelerdir (Latin-1 + Latin Extended-A + tipografik işaretler, ~44 KB).
  Font alt kümesinde olmayan karakterler (emoji, CJK) düşürülür; `“ ” – — …`
  gibi işaretler ASCII karşılığına eşlenir.
- **Tema uyumu:** PDF mürekkebi `#0F2942`, ikincil metin `#5C7793`, çizgiler
  `#C9DEF2`, vurgu `#1F5EA8`; arayüzdeki paletin kâğıt karşılığıdır.
- **Bağımsızlık:** PDF üretimi `src/lib/pdf.ts` içinde saf fonksiyondur; DOM'a
  dokunmaz, bu yüzden düğümde test edilir (`npm run test:pdf`).

---

## Mimari

### Neden alt webview (multiwebview)?

Tarayıcı arayüzü, pencerenin **kendi webview'ünde** (`main` etiketi) çizilir.
Her sekmenin sayfası ise Rust tarafında `Window::add_child` ile oluşturulan
**ayrı bir alt webview** içinde açılır ve içerik alanının tam üstüne yerleştirilir.

```
┌──────────────────────────────────────────────────────────┐
│ pencere (Tauri)                                           │
│ ┌──────────────────────────────────────────────────────┐ │
│ │ webview "main"  → React arayüzü                       │ │
│ │  kenar çubuğu · sekmeler · adres çubuğu               │ │
│ │  ┌──────────────────────┐ ┌──────────────────────┐    │ │
│ │  │ webview "tab-…-3"    │ │ webview "tab-…-5"    │    │ │
│ │  │ → https://…          │ │ → vault://localhost… │    │ │
│ │  └──────────────────────┘ └──────────────────────┘    │ │
│ │        ↑ bölünmüş ekran: aynı anda iki/dört panel     │ │
│ └──────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────┘
```

Ayrı pencereler aynı yapıyı tekrarlar: `w1`, `w2` … pencerelerinin kendi
arayüz webview'ü ve kendi alt webview'leri olur. Sekme etiketleri oturum başına
rastgele bir ön ek taşıdığı için uygulama genelinde benzersizdir.

- `X-Frame-Options` / `frame-ancestors` engelleri yok — iframe ile gezilemeyen siteler açılır.
- Her sekme kendi oturum/çerez bağlamında çalışır.
- Adres çubuğu gerçek gezinme durumunu gösterir.
- Arayüz ile motor arasındaki tek bağ, Tauri komutları ve olaylarıdır.

### Rust komutları

| Komut | Parametreler | Görev |
| --- | --- | --- |
| `tab_sync` | `request: { panes[], visible, focus }` | Görünen **panelleri** (bölünmüş ekran + Duck.ai paneli) oluşturur, konumlandırır, gösterir; bu pencerenin diğer sekmelerini gizler. `visible=false` iken (açılır menü/ayar/kasa açık) tümü gizlenir. `panes[]` her biri için `label, url, navigate, x, y, width, height` taşır. |
| `tab_close` | `label` | Sekmenin alt webview'ünü kapatır. |
| `tab_reload` | `label` | Sekmeyi yeniler (yalnızca çağıran pencerenin sekmesi). |
| `tabs_close_all` | — | Çağıran pencerenin tüm sekme webview'lerini kapatır. |
| `window_boot` | — | Bu pencerenin etiketi ve (ayrı pencereyse) açılış adresi. |
| `window_report_tabs` | `urls` | Penceredeki açık sekmeleri birleştirme için kaydeder. |
| `window_detach` | `url, title` | Sekmeyi yeni bir Tauri penceresinde (`w1`, `w2` …) açar. |
| `window_merge_all` | — | Ayrı pencereleri kapatır, sekmelerini ana pencereye taşır. |
| `window_list` | — | Açık ayrı pencerelerin etiketleri. |
| `vault_save` | `label` | Sayfayı yakalar, arşivi diske yazar, `VaultEntry` döndürür. |
| `vault_list` | — | Kayıtları yeniden eskiye listeler. |
| `vault_delete` | `id` | Kayıt klasörünü siler. |
| `vault_page_url` | `id` | Kaydın platforma uygun açılabilir adresini verir. |
| `shield_status` | `label` | Sekmenin kalkan sayaçlarını okur. |
| `shield_toggle` | `label, enabled` | Kalkanı bu site için açar/kapatır, güncel özeti döndürür. |
| `zapper_arm` | `label` | Sekmeyi seçim moduna alır, o alan adının kayıtlı kurallarını uygular ve listesini döndürür. |
| `zapper_poll` | `label` | Sayfadaki seçimleri yoklar; yeni seçicileri `app_data_dir/zapper.json` dosyasına ekler. |
| `zapper_disarm` | `label` | Seçim modundan çıkar. |
| `zapper_rules` / `zapper_forget` / `zapper_clear` | `site[, selector]` | Bir alan adının kurallarını listeler, tek kuralı veya tümünü siler. |
| `reader_extract` | `label` | Sayfadan ana içeriği çıkarır: başlık, künye, blok listesi, okuma süresi. |
| `pdf_save` | `filename, data` (base64) | Üretilen PDF'i İndirilenler klasörüne yazar, tam yolu döndürür. |
| `extensions_list` | — | Hazır + özel eklentileri ve açık/kapalı durumlarını listeler. |
| `extensions_toggle` | `id, enabled` | Eklentiyi açar/kapatır, güncel listeyi döndürür. |
| `extensions_add` | `name, matches[], code, origin` | Özel `.user.js` betiğini `extensions/scripts/` altına yazar. |
| `extensions_remove` | `id` | Özel betiği ve dosyasını siler. |
| `extensions_apply` | `label, url` | Açık sayfada geri alma kancalarını çalıştırıp etkin eklentileri yeniden enjekte eder. |
| `extensions_fetch` | `url` | Uzaktaki `.user.js` dosyasını indirir (CORS engeli yok). |
| `extensions_search` | `query, limit?` | GreasyFork'ta userscript arar; ad, yazar, kurulum sayısı ve **kurulabilir** `.user.js` adresi döner. |
| `editor_open` / `editor_close` | `label` | Canlı sayfa düzenleme stüdyosunu açar/kapatır (varsayılan kapalı; açılınca kayıtlı belge uygulanır). |
| `editor_status` | `label` | Sayfadaki düzenleme durumunu yoklar: değişiklik sayısı, kaydet/sıfırla isteği. |
| `editor_save` | `label` | Sayfadan alınan belgeyi alan adı bazında `app_data_dir/editor.json` dosyasına yazar. |
| `editor_reset` | `label` | Sayfayı orijinaline döndürür ve kayıtlı belgeyi siler. |
| `editor_sites` / `editor_forget` | `[site]` | Kayıtlı düzenlemeleri listeler / bir alan adının kaydını siler. |
| `turbo_settings` / `turbo_save_settings` | `[settings]` | Turbo ve otomatik kurtarma ayarlarını okur/yazar (`app_data_dir/turbo.json`); kayıt açık sekmelere anında uygulanır. |
| `turbo_apply` | — | Bellekteki ayarları tüm sekme webview'lerine `__cnTurbo.configure()` ile iter. |
| `turbo_stats` | `label` | Sekmenin sayaçlarını okur: engellenen istek, ağır engel, önbellek isabeti, kazanılan bayt, metin modu. |
| `turbo_clear_cache` | `label` | Sekmenin yerel önbelleğini siler, silinen kayıt sayısını döndürür. |
| `turbo_text_mode` | `label` | Sayfayı metin moduna geçirir (ağır görseller/betikler durur). |
| `turbo_recover` | `url` | Kurtarma teklifi: hata kodu, kasa eşleşmesi (`{id,title,savedAt}`), arşiv adresi, hafif TCP kontrolü. |
| `turbo_probe` | `url` | Yalnızca TCP el sıkışması yapan bağlantı kontrolü (1,5 sn). |
| `turbo_recover_open` | `label, url, option` | `vault` / `archive` seçeneğini açar, hedef adresi döndürür. |
| `turbo_retry_start` / `turbo_retry_stop` | `label[, url]` | Arka plan akıllı yeniden denemesini başlatır/durdurur (3 sn aralık, jetonlu iptal). |

`tab_sync`, `vault_save`, `shield_status` ve `shield_toggle` **async** komutlardır: webview
yanıtını beklerken ana iş parçacığını ve async çalışma zamanını kilitlememek için
`eval_with_callback` + `spawn_blocking` birlikte kullanılır.

### Olaylar

Alt webview'lerden arayüze giden `tab-event` kanalı:

| `kind` | Anlamı |
| --- | --- |
| `navigate` | Sayfa (link, form, yönlendirme) yeni bir adrese gitti. |
| `loading` / `loaded` | Yükleme başladı / bitti. |
| `title` | Gerçek sayfa başlığı alındı. |
| `blocked` | `http/https/vault` dışı bir şema engellendi. |
| `shield` | Kalkan zararlı bir üst düzey yönlendirmeyi engelledi. |
| `new-window` | `target="_blank"` bağlantısı — arayüz yeni sekme açar. |

Akıllı hızlandırma motoru kendi kanalını kullanır — `turbo-event`
(`{ label, kind, url, code, message, attempt, latencyMs, at }`):

| `kind` | Anlamı |
| --- | --- |
| `failed` | Yükleme 10 sn'de bitmedi, hata belgesi görüldü ya da 5xx döndü; kurtarma ekranı açılır. |
| `recovering` | Akıllı yeniden deneme `n` sırada; sunucu hâlâ yanıt vermiyor. |
| `recovered` | Sunucu geri geldi, sayfa yeniden yükleniyor. |

Kasaya kaydetme ilerlemesi ayrı bir `vault-progress` olayıyla bildirilir
(`{ label, running }`). Pencere birleştirmede ana pencereye `merge-tabs`
olayı gider (`{ urls: string[] }`) ve gelen adresler yeni sekmeler olarak açılır.

Komutlarda `Webview` parametresi enjekte edilir: böylece her komut **hangi
pencereden** çağrıldığını bilir ve yalnızca o pencerenin sekmelerine dokunur.
Alt webview olayları da `emit_to(<arayüz etiketi>)` ile doğru pencereye gönderilir.

### Sekme geçmişi

Geri/ileri düğmeleri arayüzde tutulan bir yığın (`history[] + index`) ile
yönetilir. Rust'a her zaman hedef URL gönderilir; böylece düğmeler doğru şekilde
etkin/devre dışı olur, adres çubuğu gezinmeyle tutarlı kalır ve sayfa içi link
tıklamaları da yığına eklenir.

### Yerleşim senkronizasyonu

Panel dörtgenleri `src/lib/split.ts` içindeki `computePaneRects()` ile
hesaplanır ve **hem DOM hem de alt webview'ler için tek kaynak** olur; böylece
sürüklenen ayırıcı ile gerçek sayfa birbirinden kopmaz. Kenar çubuğu
daraltıldığında, sekme çubuğu yer değiştirdiğinde, pencere
yeniden boyutlandırıldığında veya bir şerit (çevrimdışı kasa, zapper, eklenti
köprüsü, bildirim) göründüğünde paneller yeni konuma taşınır/gizlenir.

Yerleşim üç katmanlı bir güvenceyle gönderilir:

1. `ResizeObserver` + `getBoundingClientRect()` içerik alanını izler; ayrıca
   `tab_sync` çağrısından **hemen önce** kutu doğrudan DOM'dan yeniden okunur
   (`readContentRect`) — React state'i bir kare geç kalsa bile konum doğrudur.
2. Her panel `clampPaneRect()` ile içerik alanına kırpılır: `y` asla araç
   çubuğu + sekme şeridi + şeritlerin alt kenarının üstüne çıkamaz. Yerleşim
   gecikmesiz gönderilir, 140 ms sonra bir kez tazelenir; aynı geometri
   400 ms içinde tekrarlanmaz.
3. Rust tarafında `tab_sync`, arayüzün gönderdiği `topInset`/`bottomInset` ile
   `clamp_pane_area()` uygular: panel önce boyutlanır, sonra konumlanır, en son
   gösterilir. Böylece **araç çubuğu hiçbir koşulda örtülmez**.

Duck.ai paneli açıkken ana içerik genişliği `layoutWithAi()` ile hesaplanır ve
**hem DOM yerleşimi hem de alt webview dikdörtgeni** aynı sayıyı kullanır; yan
panel ile sekmeler hiçbir zaman üst üste binmez. Açılır bir katman (menü,
popover, sekme sağ tık menüsü) açıldığında sayfa gizlenmez: her popover kendi
alt kenarını bildirir, panellerin üstü `insetPaneRects()` ile kırpılır ve
menünün altından başlar. Yalnızca tam ekran ayarlar modalı `visible: false`
gönderir.

---

## Klasör yapısı

```
.
├── BUILD.md                  # Linux + Android + Windows paketleme kılavuzu
├── .github/workflows/
│   └── build.yml             # CI: 3 platform derle + GitHub Releases'e yayınla
├── scripts/
│   ├── android-icon-bg.mjs   # Android adaptive ikon zeminini sabitler
│   ├── test-extensions.mjs   # hazır eklenti betiklerini jsdom'da dener
│   ├── test-store-panel.mjs  # Eklenti Mağazası panelinin render testi
│   ├── test-appearance.mjs   # Görünüm Stüdyosu: 53 ayarın arayüzde olduğu
│   ├── test-home.mjs         # Yeni sekme sahnesi + canlı arka plan + video katmanı
│   ├── test-webview-layout.mjs # Araç çubuğu garantisi (kırpma) + Rust init betiği
│   ├── test-bridge.mjs       # CWS ↔ GreasyFork köprüsü + Eklenti Köprüsü şeridi
│   ├── test-editor.mjs       # Sayfa düzenleyici stüdyosu (jsdom, gerçek DOM)
│   ├── test-cobrowse-site.mjs# site istemcisi ↔ uygulama kimlik uyumu
│   ├── test-site-theme.mjs   # gece paleti, sahneler, metinler, .mp4 pencereleri
│   ├── test-site-dom.mjs     # jsdom: sahne geçişi, CTA, panel, kimlik üretimi
│   ├── test-turbo.mjs        # Turbo + kurtarma motoru sözleşme ve render testi
│   ├── render-site-scenes.mjs# sahneleri PNG'ye render eder (docs/)
│   ├── test-cobrowse-panel.mjs# Ortak Oturum paneli render + araç çubuğu denetimi
│   └── test-internal.mjs     # cracknostu:// adresleri, ayar araması, kısayol tablosu (SSR)
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig.json
├── public/
│   ├── logo.png              # orijinal korsan logo
│   ├── logo-ink.png          # saydam mürekkep silueti (ana sayfa rozeti)
│   ├── logo-mark.png         # kare işaret (kenar çubuğu, sekme simgesi)
│   └── fonts/
│       ├── reader-regular.ttf# temiz PDF için alt küme font (~44 KB)
│       └── reader-bold.ttf
├── site/                     # cracknostu.pages.dev (saf HTML/CSS/JS)
│   ├── index.html            # tanıtım + Hesap (yalnız kimlik) paneli
│   ├── style.css             # gece paleti, cam yüzeyler, sahne seçici
│   ├── scenes.js             # 3 piksel sahne (canvas, DOM'suz, PNG render edilebilir)
│   ├── cobrowse.js           # kimlik istemcisi: CRK oluştur/içe-dışa aktar (bağımsız)
│   ├── app.js                # sahne motoru, yıldızlar, daktilolar, indirme sayacı
│   └── videos/               # demo1…demo4.mp4 (yoksa canlı simülasyon)
├── docs/                     # README görselleri
├── src/
│   ├── App.tsx               # yerleşim + köprü + kasa/kalkan eylemleri + kısayollar
│   ├── index.css             # Tailwind v4 teması (renk paleti, animasyonlar)
│   ├── components/
│   │   ├── Sidebar.tsx       # daraltılabilir yan menü (sol/sağ)
│   │   ├── TabStrip.tsx      # yatay/dikey sekmeler + sağ tık menüsü
│   │   ├── TabContextMenu.tsx# bölme / pencereye taşıma menüsü
│   │   ├── Toolbar.tsx       # gezinme, adres, ⋯ menüsü, bölme, kalkan, zapper, Düzen
│   │   ├── SplitStage.tsx    # bölünmüş ekran panelleri + sürüklenen ayırıcı
│   │   ├── LayoutPopover.tsx # hızlı yerleşim paneli
│   │   ├── AppearancePanel.tsx# Ayarlar → Görünüm (yerleşim + renkler)
│   │   ├── Favicon.tsx       # gerçek favicon + marka yedeği
│   │   ├── Segmented.tsx     # küçük segment düğmeleri
│   │   ├── ShieldPopover.tsx # kalkan özeti + site bazlı anahtar
│   │   ├── ZapperPopover.tsx # zapper menüsü + kural listesi
│   │   ├── VaultPage.tsx     # çevrimdışı kasa listesi
│   │   ├── OfflineStrip.tsx  # ⚡ Çevrimdışı Kasa Modu şeridi
│   │   ├── ExtensionBridgeStrip.tsx # ⚡ Eklenti Köprüsü (mağaza → açık kaynak)
│   │   ├── VideoBackgroundLoader.tsx # 🎬 Video arka planı hazırlanıyor katmanı
│   │   ├── CoBrowsePanel.tsx # Ortak Oturum: kimlik, oda kodu, katılımcılar, ses
│   │   ├── CoBrowseCursors.tsx# canlı çoklu imleç + uzak ekran/ses katmanı
│   │   ├── IdentityCard.tsx  # CRK kimliği: oluştur / içe aktar / kurtarma
│   │   ├── HomePage.tsx      # canlı arka plan + sürükle-bırak sahne
│   │   ├── AppearanceStudio.tsx# Ayarlar → Görünüm: 53 kişiselleştirme ayarı
│   │   ├── WebStage.tsx      # sayfa katmanı / önizleme
│   │   ├── AiSidebar.tsx     # Duck.ai yan paneli (sürüklenebilir genişlik)
│   │   ├── ExtensionsPanel.tsx# eklenti yöneticisi (hazır + .user.js)
│   │   ├── InternalPages.tsx  # tam sayfa cracknostu:// (ayarlar, geçmiş, uzantılar…)
│   │   ├── PreferencesDialog.tsx · Clock.tsx · IconButton.tsx
│   ├── hooks/
│   │   ├── useBrowser.ts     # sekme + panel (bölme) durumu
│   │   ├── useContentRect.ts # içerik alanı ölçümü
│   │   ├── useShieldStats.ts # kalkan sayaç yoklaması
│   │   └── useCoBrowse.ts    # ortak oturum köprüsü (imleç, ses, ekran, kontrol)
│   ├── lib/
│   │   ├── bridge.ts         # Tauri komut/olay köprüsü (tarayıcıda sessiz)
│   │   ├── layout.ts         # yerleşim tipleri ve doğrulama
│   │   ├── theme.ts          # eski 3 renkli tema (göç için korunur)
│   │   ├── appearance.ts     # 53 ayar: 20 tema paketi + renk/tipografi/şekil
│   │   ├── homeLayout.ts     # sahne konumları + arka plan doğrulama
│   │   ├── backgroundMedia.ts # 2 MB/base64 kurtarma koruması + oynatma kaynağı
│   │   ├── desktopMedia.ts   # Tauri dialog + convertFileSrc (asset://)
│   │   ├── mediaStore.ts     # arka plan blob'u (IndexedDB, test edilebilir)
│   │   ├── videoBackground.ts # video biçim desteği + yükleme/hata metinleri
│   │   ├── split.ts          # panel geometrisi + güvenli alan kırpması (DOM + webview)
│   │   ├── vault.ts          # kasa köprüsü + URL/biçim yardımcıları
│   │   ├── shield.ts         # kalkan köprüsü ve kategori etiketleri
│   │   ├── smartUrl.ts       # akıllı adres/arama çözümleyici
│   │   ├── platform.ts       # masaüstü/mobil kabuk algılama
│   │   ├── overlay.ts        # açılır katman kaydı (menü açıkken webview gizle)
│   │   ├── extensions.ts     # eklenti köprüsü (liste/aç-kapat/ekle/sil)
│   │   ├── userscript.ts     # .user.js başlık çözümleyici + alan adı eşleşmesi
│   │   ├── identity.ts       # sunucusuz ECDSA kimlik + CRK kodu + kurtarma anahtarı
│   │   ├── identityStore.ts  # kimliğin cihazda saklanması ve içe aktarma
│   │   ├── coBrowse.ts       # ortak oturum protokolü: oda kodu, katılımcı, imleç
│   │   ├── coBrowseClient.ts # WebRTC istemcisi (host/konuk, ses, ekran, kontrol)
│   │   ├── coBrowsePeerJs.ts # PeerJS sinyal köprüsü (lazy import, ICE/STUN)
│   │   ├── clipboard.ts      # panoya kopyalama + kurtarma dosyası indirme
│   │   ├── reader.ts         # temiz okuma akışı (font + PDF + kayıt)
│   │   ├── pdf.ts            # sade A4 PDF üreteci (pdf-lib + gömülü fontlar)
│   │   ├── preferences.ts    # kalıcı tercihler (+ tema/yerleşim)
│   │   ├── internal.ts       # cracknostu:// & chrome:// adres çözümleyici + öneriler
│   │   ├── settingsSearch.ts # 11 kategori / 31 ayar kaydı / arama + vurgulama
│   │   ├── shortcuts.ts      # standart kısayol tablosu (arayüz tarafı)
│   │   ├── version.ts        # sürüm bilgisi (Hakkında ekranı)
│   │   ├── *.test.ts         # saf mantık + PDF testleri (node --test)
│   │   └── utils.ts
│   └── data/
│       ├── shortcuts.ts      # kısayol listesi (alan adı tabanlı)
│       └── brandIcons.ts     # çevrimdışı marka logo yolları
└── src-tauri/
    ├── Cargo.toml            # tauri = { features = ["unstable","protocol-asset"] }, dialog, reqwest, base64
    ├── build.rs
    ├── tauri.conf.json
    ├── tauri.linux.conf.json # Linux paket hedefleri (deb + appimage)
    ├── capabilities/default.json
    ├── scripts/
    │   ├── vault_capture.js  # sayfa yakalama (DOM → tek dosya)
    │   ├── shield_guard.js   # sayfa bağlamındaki kalkan
    │   ├── zapper.js         # kutu seçimi, vurgulama, kalıcı kurallar
    │   ├── reader.js         # menü/reklam atlayan içerik çıkarıcı
    │   ├── cursors.js        # sayfa içi canlı imleç katmanı (ortak oturum)
    │   └── extensions/       # hazır eklentiler: dark_mode, youtube_clean,
    │                          cookie_decline, zoom_boost (.js)
    ├── icons/                # app-icon.png (1024) + .ico + .icns + android/ + ios/
    └── src/
        ├── main.rs
        ├── lib.rs            # Builder, durum, protokol kaydı, komut listesi
        ├── background.rs     # arka plan dosyasını asset:// kapsamına ekler
        ├── browser.rs        # panel/sekme motoru + pencereye bağlı webview'ler
        ├── history.rs        # geri / ileri (webview'in kendi geçmişi)
        ├── cursors.rs        # co_cursor_push / co_cursor_clear / co_page_action
        ├── windows.rs        # pencere ayırma, birleştirme, başlangıç bilgisi
        ├── state.rs          # pencere → sekmeler / webview'ler eşlemesi
        ├── jsbridge.rs       # eval_with_callback yardımcıları
        ├── vault.rs          # çevrimdışı kasa + vault:// protokolü
        ├── shield.rs         # kural listesi + kalkan komutları
        ├── zapper.rs         # alan adı bazlı gizleme kuralları (zapper.json)
        ├── editor.rs         # sayfa düzenleme belgeleri (editor.json)
        ├── extensions.rs     # eklenti deposu (app_data_dir/extensions) + enjeksiyon
        └── reader.rs         # içerik çıkarma + PDF'i diske yazma
```

---

## Klavye kısayolları

Aşağıdaki kısayollar **hem arayüz hem sayfa odaktayken** çalışır (tek tablo:
`src/lib/shortcuts.ts` ↔ `electron/lib/shortcuts.cjs`).

| Kısayol | İşlev |
| --- | --- |
| `Ctrl + T` | Yeni sekme |
| `Ctrl + W` | Aktif sekmeyi kapat |
| `Ctrl + Shift + T` | Son kapatılan sekmeyi aç (en çok 25) |
| `Ctrl + Tab` / `Ctrl + Shift + Tab` | Sonraki / önceki sekme |
| `Ctrl + 1…8` / `Ctrl + 9` | Sıradaki sekme / son sekme |
| `Ctrl + L`, `Alt + D` | Adres çubuğuna odaklan ve seç |
| `Ctrl + R`, `F5` | Yenile |
| `Ctrl + Shift + R` | Önbelleği atlayarak yenile |
| `Alt + ←` / `Alt + →` | Geri / ileri |
| `Ctrl + F` | Sayfada bul şeridi |
| `Ctrl + H` | `cracknostu://history` |
| `Ctrl + J` | `cracknostu://downloads` |
| `Ctrl + D` | Sayfayı şifreli yer imlerine ekle |
| `Ctrl + +`, `Ctrl + -`, `Ctrl + 0` | Yakınlaştır / uzaklaştır / sıfırla |
| `F11` | Tam ekran |
| `Ctrl + Shift + X` | Element zapper'ı aç/kapat |
| `Ctrl + Shift + P` | Canlı sayfa düzenleyiciyi aç/kapat |
| `Ctrl + Shift + D` | Temiz PDF olarak kaydet |
| `Ctrl + Shift + E` | Ekranı böl (dikey) |
| `Ctrl + Shift + Delete` | Tarama verisi diyaloğu |
| `Ctrl + B` | Şifreli kitaplık (yer imleri) |
| `Ctrl + N` / `Ctrl + Shift + N` | Yeni pencere / gizli pencere |
| `Esc` | Paneli/popover'ı kapat, adres düzenlemesini iptal et |
| `Enter` | Adrese git, ara veya dahili sayfayı aç |

Dahili adresler: `cracknostu://settings · extensions · history · downloads ·
vault · newtab · version` (aynı adresler `chrome://` ve `about:` önekleriyle de
açılır).

---

## Tasarım

Tek renk ailesi (gök mavisi) kullanılır; arayüzde saf beyaz (`#FFFFFF`) yoktur.

| Rol | Renk |
| --- | --- |
| Pencere + sol kenar çubuğu | `#9EC5EC` |
| İçerik alanı + araç çubuğu | `#B6D5F4` |
| Arama alanı, kısayol kartları, aktif sekme | `#DDF0FF` |
| Logo rozeti / vurgu çipleri | `#8AB8E6` |
| Çizgi / ayırıcı | `#8FB6DD` |
| Metin ve simgeler | `#0F2942` |
| İkincil metin | `#2C5075` |
| Eylem vurgusu (düğme) | `#1F5EA8` |
| Perde / marka laciverti | `#0B2033` |

Tailwind jetonları: `bg-canvas`, `bg-content`, `bg-surface`, `bg-badge`,
`border-line`, `text-ink`, `text-inkmuted`, `bg-accent`. Saf beyaz katman
kullanılmaz; yarı saydam yüzeyler de bu mavi jetondan türetilir.

**Canlı tema** (Ayarlar → Görünüm) yalnızca üç rengi değiştirir: arka plan,
kutular ve vurgu. `src/lib/theme.ts` bunlardan içerik zeminini, rozeti, çizgiyi,
ikincil metni ve gerekiyorsa açık/koyu metin rengini türetir; ardından CSS
değişkenleri köke yazılır ve tüm arayüz anında güncellenir. Koyu bir arka plan
seçilirse metin otomatik olarak aydınlanır.

Sadelik ilkeleri: çerçeve ve kalın gölge yok, **1.5px** çizgi ikonlar, kart
yerine ince ayırıcılı satırlar, süsleyici alt yazı yok. Tipografi **Inter
Variable** (npm ile yerel, ağ isteği yok); yuvarlaklık `8–16px`;
`prefers-reduced-motion` desteklenir.

---

## Bilinen sınırlar

**Turbo ve kurtarma**

- Chromium/WebView2 kendi ağ hata belgesinde başlangıç betiklerini
  çalıştırmayabilir. Bu durumda kurtarma iki koldan gelir: `Finished` sonrası
  `window.__cnTurbo` varlığı doğrulanır (yoksa ve belge bir hata sayfasıysa
  kurtarma açılır) ve 10 saniyelik gözcü ipliği devreye girer. Bu iki kol da
  kapalıysa yalnızca tarayıcının kendi hata sayfası görünür — sunucu yine
  arka planda yoklanmaz.
- Turbo engeli ve sayaçlar sayfa bağlamında tutulur: kullanıcı sayfayı
  yenilerse sayaçlar sıfırdan başlar (önbellek isabetleri diske değil, Cache
  Storage'a yazılır ve korunur).
- Yerel önbellek yalnızca aynı kaynak (origin) içinde geçerlidir; sitelerin
  çoğu `Cache-Control` başlığıyla zaten önbellek yönetimi yapar, Turbo bu
  davranışı bozmaz, üstüne katman ekler.
- “Bağlantıyı sına” yalnızca TCP el sıkışması yapar: sunucu açık ama sayfa
  bozuk olabilir; bu durumda 502/503/504 algısı devreye girer.

**Kasa**

- Arşivler **statiktir**: `<script>` etiketleri ayıklanır ve sunucu tarafında
  `script-src 'none'` uygulanır. JavaScript ile üretilen içerik (haritalar, sonsuz
  akışlar) donmuş hâlde görünür.
- Video/akış içeriği arşivlenmez; yalnızca `poster` görseli alınır.
- Ne tarayıcı `fetch`'i ne de Rust istemcisi erişemeyen görseller (CORS/kimlik
  kısıtlı veya kaldırılmış) 1×1 saydam yer tutucuyla değiştirilir.
- Tek arşiv üst sınırı 96 MB; yakalama için toplam 90 s bütçe vardır.
- Kayıtlar diskte düz HTML olarak durur; şifreleme henüz yok.

**Ortak oturum / ses**

- El sıkışma (SDP/ICE) için **halka açık PeerJS sinyal sunucusu**
  (`0.peerjs.com`) kullanılır; medya, imleç ve ses oradan geçmez. Kendi
  sunucunuzu `createPeerJsFactory({ host, port, path, secure })` ile
  verebilirsiniz.
- Ses/görüntü **doğrudan** akar; simetrik NAT (TURN yok) arkasındaki bazı
  ağlarda bağlantı kurulamayabilir.
- Ekran paylaşımı `getDisplayMedia` üzerinden yapılır. WebView2 bu API'yi
  her sürümde sunmadığı için izin verilmezse panel net bir uyarı gösterir;
  imleç paylaşımı ve ses çalışmaya devam eder. Sayfa webview'ünün pikselini
  Rust tarafında yakalayıp akıtma (native capture) kapsam dışıdır.
- Ortak oturum gerçek iki cihazla bu ortamda denenmedi (headless Chromium
  çalışmıyor); protokol, medya ve kimlik akışlarının tamamı sahte PeerJS
  ağıyla birim testlerden geçiyor.

**Android / mobil**

- Tauri'nin alt webview API'si (`Window::add_child`) yalnızca masaüstünde derlenir;
  bu yüzden Android sürümünde sayfa, arayüzün içindeki bir çerçevede gösterilir.
  `X-Frame-Options: DENY` / `frame-ancestors` gönderen siteler boş görünür.
- Mobilde gizlilik kalkanı sayaçları, element zapper, çevrimdışı kasa ve
  "yeni pencerede aç" yoktur (hepsi sayfa webview'üne bağlıdır); düğmeleri
  mobilde gizlenir. Temiz PDF ve canlı tema çalışır.
- Ses/video oynatma ve dosya indirme mobil WebView'in kendi davranışına bağlıdır.

**Eklentiler / mağaza**

- Motor `.crx` (Chrome Web Store) paketlerini çalıştıramaz; oradaki eklentilerin
  yerine aynı işi yapan userscript'ler kurulur. Web Store bağlantısı keşif
  içindir.
- ~~`window.chrome` uyumluluk katmanı~~ (ADIM 20'de kaldırıldı) mağaza sayfasının “Öğe şu anda
  kullanılamıyor” durumunu kaldırır ve eklenti bilgilerini gösterir; ancak
  mağazanın **kurulum akışı** Blink/Chrome yükleyicisi beklediği için gerçek
  `.crx` kurulumu yine yapılamaz. Bunun yerine sayfa üstündeki **Eklenti
  Köprüsü** şeridi aynı işi yapan açık kaynak userscript'i tek tıkla kurar.
- Mağaza araması GreasyFork'un **HTML** sayfasını ayrıştırır; site yapısı
  değişirse sonuçlar boş dönebilir (panelde “GreasyFork'ta elle ara” bağlantısı
  vardır). Ağ yoksa kurulum/arama çalışmaz, hazır eklentiler çalışır.
- Kurulan betikler sayfaya **enjekte** edilir; sitenin CSP'si çok sıkıysa
  (`script-src` kısıtlı) betik etkisiz kalabilir.
- Anlık çevirici Google'ın herkese açık `translate_a/single` uç noktasını
  kullanır; yalnızca düğmeye basıldığında istek gönderir.
- Menü/popover açıkken sayfa görünür kalır ama sayfa **tıklamaları** webview'e
  gider: menü dışına tıklamak yerine `Esc` ya da düğmeye tekrar basmak gerekir.
- Hazır eklenti kimlikleri sabittir; ad/açıklama değişse de açık/kapalı tercihi
  korunur (`app_data_dir/extensions/extensions.json`).

**Ana sayfa (canlı arka plan / yerleşim)**

- Masaüstünde arka plan videosu **kopyalanmaz**: yalnızca dosya yolu saklanır,
  video diskten `asset://` ile okunur. Dosya taşınır/silinirse arka plan
  sessizce boş kalır; panelden yeniden seçilir.
- `asset://` izni (Tauri fs scope) kalıcı değildir; saklanan yol açılışta
  `background_asset_allow` komutuyla yeniden izinlenir. Kapsam başlangıçta
  **boştur** (`scope: []`); yalnızca doğrulanmış (var olan, izinli uzantılı)
  yollar eklenir, tüm disk açılmaz. Dosya seçici için `dialog:default` yetkisi
  `capabilities/default.json` içinde tanımlıdır.
- Tarayıcı önizlemesinde dosya **IndexedDB'de ham blob** olarak durur (üst sınır
  200 MB); base64/DataURL kullanılmaz. IndexedDB'ye erişilemeyen ortamlarda
  oturumluk belleğe düşer.
- Eski sürümlerden kalan 2 MB üstü ya da `data:` içeren bozuk arka plan kaydı
  açılışta silinir ve arayüz “bozuk kayıt temizlendi” bildirimi gösterir.
- Öğe konumları sahne yüzdesidir; çok küçük pencerelerde öğeler üst üste
  binebilir (“Varsayılan Konuma Sıfırla” ile geri alınır).
- Uzak (URL) arka planlar sitenin CORS/`Referer` politikasına tabidir.

**Canlı sayfa düzenleyici**

- Varsayılan olarak **kapalıdır**; açılmadıkça sayfaya araç çubuğu kurulmaz ve
  olay dinleyicisi eklenmez. Mod sekmeye bağlıdır: sekme değişince kapanır.
- Kayıt **seçici yolu tabanlıdır** (`body > main > h1:nth-of-type(2)`); site
  kendi DOM'unu tamamen yenilerse eski düzenleme tutmayabilir, yeniden
  düzenlemek gerekir.
- Yerel sayfalarda (`vault://`, `about:blank`) düzenleme kaydedilmez; uzak
  sayfalar alan adı bazında saklanır (`app_data_dir/editor.json`, üst sınır
  768 KB).
- Kurulum sırasında Chrome/Discord gibi korumalı sayfalarda tarayıcının kendi
  `contentEditable` kısıtları geçerli olabilir.

**Zapper**

- Kurallar **seçici tabanlıdır**: site tasarımını değiştirirse seçici tutmayabilir;
  o durumda kutu tek tıkla yeniden gizlenir.
- Kural listesi alan adı bazlıdır (`www.` atılır); alt alan adları ayrı sayılır.
- Zapper yalnızca görünürlüğü kapatır; kutunun ağ isteklerini engellemez
  (bunu Gizlilik Kalkanı yapar).
- Seçim modu sayfa içinde `Esc` ile ya da araç çubuğundaki şeritten kapatılır;
  klavye odağı sayfadayken kabuk kısayolları çalışmaz.

**Temiz PDF**

- Çıktı **metin odaklıdır**: görseller, tablolar ve video yerleştirilmez;
  fotoğrafların yalnızca altyazısı kalır.
- İçerik çıkarma sezgiseldir; aşırı karmaşık düzenlerde (sonsuz akış, canvas ile
  çizilen sayfalar, giriş duvarı) ana metin eksik ya da fazla çıkabilir.
- JavaScript ile sonradan gelen içerik, sayfa o an yüklü değilse PDF'e girmez.
- Font alt kümesi Latin + Türkçe kapsar; başka alfabeler (Arapça, Kiril, CJK)
  PDF'te boş görünür.

**Kalkan**

- Kural listesi küratörlü ~130 alan adıdır; tam bir EasyList/uBlock motoru
  değildir ve kendiliğinden kozmetik filtreleme yapmaz — kalan boşlukları ve
  kutuları kullanıcı **Element Zapper** ile kalıcı olarak temizler.
- Sayaçlar sayfada tutulduğu için **yenilemede sıfırlanır**.
- "Bu site için kapalı" tercihi sitenin `localStorage`'ında saklanır; site
  verileri temizlenirse sıfırlanır.
- Zararlı alan adı engeli yalnızca üst düzey gezinmede uygulanır; alt kaynaklar
  sayfa betiğiyle engellenir.

**Yapay zekâ paneli ve eklentiler**

- Duck.ai paneli ve eklenti enjeksiyonu **masaüstüne özeldir**: Android'de alt
  webview olmadığı için bu düğmeler mobilde gizlenir.
- Duck.ai panelinin içeriği dış bir site olduğundan Duck.ai'nin kendi çerez/
  oturum kuralları geçerlidir; Cracknostu hesap açmaz, veri toplamaz.
- Eklentiler sayfa bağlamında çalışır: özel bir `.user.js` betiği **o sitenin
  yetkileriyle** çalışır. Yalnızca güvendiğiniz kaynaklardan betik ekleyin.
- Kapatılan bir eklentinin etkisi, betik `__cnCleanup` kancası sağladıysa anında
  geri alınır; sağlamayan üçüncü parti betikler sayfa yenilenince temizlenir.
- YouTube reklam/sponsor atlama YouTube'un işaretlemesine ve SponsorBlock
  API'sine bağlıdır; site yapısı değişirse seçiciler güncellenmelidir.
- Çerez reddedici düğme metinlerini tanır; yalnızca "kabul et" sunan sitelerde
  bilinçli olarak hiçbir şeye basmaz.

**Genel**

- Gerçek favicon'lar Google'ın favicon servisinden gelir; ağ yoksa bilinen
  markalar için yerleşik vektör logo, diğerleri için sade harf gösterilir.
- Bölünmüş ekran panelleri aynı pencerenin alt webview'leridir: aynı anda en
  fazla 4 panel desteklenir ve pane içinde sekme sürükle-bırak yoktur.
- Ayrı pencereler kendi sekme listesini tutar; pencere kapatıldığında sekmeleri
  de kapanır (birleştirme komutu bunu engellemek için vardır).
- Sekme sıralama (sürükle-bırak), oturum geri yükleme ve indirme yöneticisi yok.
- Sayfa odağındayken kabuk kısayolları çalışmaz (global kısayollar henüz yok).
- Linux'ta alt webview'ler için `webkit2gtk 4.1` gerekir.
- Bu depo Rust derlemesi içermez: `src-tauri` değişiklikleri yerelde
  `npm run tauri dev` ile derlenip doğrulanmalıdır.

---

## Lisans

Özel proje. Logo ve marka görselleri proje sahibine aittir.
