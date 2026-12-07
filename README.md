# Cracknostu

> Hesapsız, sakin ve hızlı masaüstü tarayıcı.
> **Tauri v2** + Rust + React + TypeScript + Tailwind CSS v4 + Lucide ikonları.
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

---

## Hızlı başlangıç

### Gereksinimler

| Araç | Sürüm |
| --- | --- |
| Node.js | 20+ |
| Rust | 1.92+ (`rustup` önerilir) |
| Tauri CLI | `@tauri-apps/cli` (devDependency olarak gelir) |

Platform bağımlılıkları:

- **Windows:** WebView2 (Windows 10/11'de hazır) + MSVC Build Tools.
- **macOS:** `xcode-select --install`.
- **Linux:** `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `build-essential`, `curl`, `wget`, `file`.

### Kurulum ve çalıştırma

```bash
npm install
npm run tauri dev      # masaüstü uygulaması (Rust + arayüz)
npm run tauri build    # sürüm paketi (installer)
```

Yalnızca arayüzü tarayıcıda görmek için:

```bash
npm run dev            # http://localhost:1420
```

> Tarayıcı önizlemesinde gerçek sayfa motoru, kasa dosyaları ve kalkan sayaçları yoktur;
> arayüzü göstermek için örnek kasa kartları listelenir. Gerçek özellikler
> `npm run tauri dev` ile çalışır.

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
| `tab_sync` | `request: { panes[], visible, focus }` | Görünen **panelleri** (bölünmüş ekran) oluşturur, konumlandırır, gösterir; bu pencerenin diğer sekmelerini gizler. `visible=false` iken (ayarlar/kasa açık) tümü gizlenir. `panes[]` her biri için `label, url, navigate, x, y, width, height` taşır. |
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

`ResizeObserver` + `getBoundingClientRect()` ile içerik alanının mantıksal
piksel ölçüleri ölçülür, 90 ms debounce ile `tab_sync`'e gönderilir. Panel
dörtgenleri `src/lib/split.ts` içindeki `computePaneRects()` ile hesaplanır ve
**hem DOM hem de alt webview'ler için tek kaynak** olur; böylece sürüklenen
ayırıcı ile gerçek sayfa birbirinden kopmaz. Kenar çubuğu daraltıldığında,
sekme çubuğu yer değiştirdiğinde, pencere yeniden boyutlandırıldığında veya
çevrimdışı şerit göründüğünde paneller yeni konuma taşınır/gizlenir.

---

## Klasör yapısı

```
.
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig.json
├── public/
│   ├── logo.png              # orijinal korsan logo
│   ├── logo-ink.png          # saydam mürekkep silueti (ana sayfa rozeti)
│   └── logo-mark.png         # kare işaret (kenar çubuğu, sekme simgesi)
├── docs/                     # README görselleri
├── src/
│   ├── App.tsx               # yerleşim + köprü + kasa/kalkan eylemleri + kısayollar
│   ├── index.css             # Tailwind v4 teması (renk paleti, animasyonlar)
│   ├── components/
│   │   ├── Sidebar.tsx       # daraltılabilir yan menü (sol/sağ)
│   │   ├── TabStrip.tsx      # yatay/dikey sekmeler + sağ tık menüsü
│   │   ├── TabContextMenu.tsx# bölme / pencereye taşıma menüsü
│   │   ├── Toolbar.tsx       # gezinme, adres, bölme, kalkan, Düzen
│   │   ├── SplitStage.tsx    # bölünmüş ekran panelleri + sürüklenen ayırıcı
│   │   ├── LayoutPopover.tsx # hızlı yerleşim paneli
│   │   ├── AppearancePanel.tsx# Ayarlar → Görünüm (yerleşim + renkler)
│   │   ├── Favicon.tsx       # gerçek favicon + marka yedeği
│   │   ├── Segmented.tsx     # küçük segment düğmeleri
│   │   ├── ShieldPopover.tsx # kalkan özeti + site bazlı anahtar
│   │   ├── VaultPage.tsx     # çevrimdışı kasa listesi
│   │   ├── OfflineStrip.tsx  # ⚡ Çevrimdışı Kasa Modu şeridi
│   │   ├── HomePage.tsx      # logo, saat, arama, kısayollar (sıralanabilir)
│   │   ├── WebStage.tsx      # sayfa katmanı / önizleme
│   │   ├── PreferencesDialog.tsx · Clock.tsx · IconButton.tsx
│   ├── hooks/
│   │   ├── useBrowser.ts     # sekme + panel (bölme) durumu
│   │   ├── useContentRect.ts # içerik alanı ölçümü
│   │   └── useShieldStats.ts # kalkan sayaç yoklaması
│   ├── lib/
│   │   ├── bridge.ts         # Tauri komut/olay köprüsü (tarayıcıda sessiz)
│   │   ├── layout.ts         # yerleşim tipleri ve doğrulama
│   │   ├── theme.ts          # canlı tema: 3 renkten tüm palet
│   │   ├── split.ts          # panel geometrisi (DOM + webview)
│   │   ├── vault.ts          # kasa köprüsü + URL/biçim yardımcıları
│   │   ├── shield.ts         # kalkan köprüsü ve kategori etiketleri
│   │   ├── smartUrl.ts       # akıllı adres/arama çözümleyici
│   │   ├── preferences.ts    # kalıcı tercihler (+ tema/yerleşim)
│   │   ├── *.test.ts         # saf mantık testleri (node --test)
│   │   └── utils.ts
│   └── data/
│       ├── shortcuts.ts      # kısayol listesi (alan adı tabanlı)
│       └── brandIcons.ts     # çevrimdışı marka logo yolları
└── src-tauri/
    ├── Cargo.toml            # tauri = { features = ["unstable"] }, reqwest, base64
    ├── build.rs
    ├── tauri.conf.json
    ├── capabilities/default.json
    ├── scripts/
    │   ├── vault_capture.js  # sayfa yakalama (DOM → tek dosya)
    │   └── shield_guard.js   # sayfa bağlamındaki kalkan
    ├── icons/
    └── src/
        ├── main.rs
        ├── lib.rs            # Builder, durum, protokol kaydı, komut listesi
        ├── browser.rs        # panel/sekme motoru + pencereye bağlı webview'ler
        ├── windows.rs        # pencere ayırma, birleştirme, başlangıç bilgisi
        ├── state.rs          # pencere → sekmeler / webview'ler eşlemesi
        ├── jsbridge.rs       # eval_with_callback yardımcıları
        ├── vault.rs          # çevrimdışı kasa + vault:// protokolü
        └── shield.rs         # kural listesi + kalkan komutları
```

---

## Klavye kısayolları

| Kısayol | İşlev |
| --- | --- |
| `Ctrl/Cmd + T` | Yeni sekme |
| `Ctrl/Cmd + W` | Aktif sekmeyi kapat |
| `Ctrl/Cmd + L` | Adres çubuğuna odaklan |
| `Ctrl/Cmd + R` | Yenile |
| `Ctrl/Cmd + Shift + E` | Ekranı böl (dikey) |
| `Alt + ← / →` | Geri / ileri |
| `Esc` | Paneli/popover'ı kapat, kasa görünümünden çık, adres düzenlemesini iptal et |
| `Enter` | Adrese git veya ara |

> Not: Sayfa odağı alt webview'e geçtiğinde tuşlar sayfaya gider. Arayüz
> kısayolları, kabuk (ana webview) odaktayken çalışır.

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

**Kasa**

- Arşivler **statiktir**: `<script>` etiketleri ayıklanır ve sunucu tarafında
  `script-src 'none'` uygulanır. JavaScript ile üretilen içerik (haritalar, sonsuz
  akışlar) donmuş hâlde görünür.
- Video/akış içeriği arşivlenmez; yalnızca `poster` görseli alınır.
- Ne tarayıcı `fetch`'i ne de Rust istemcisi erişemeyen görseller (CORS/kimlik
  kısıtlı veya kaldırılmış) 1×1 saydam yer tutucuyla değiştirilir.
- Tek arşiv üst sınırı 96 MB; yakalama için toplam 90 s bütçe vardır.
- Kayıtlar diskte düz HTML olarak durur; şifreleme henüz yok.

**Kalkan**

- Kural listesi küratörlü ~130 alan adıdır; tam bir EasyList/uBlock motoru
  değildir ve kozmetik filtreleme (boş reklam alanlarını gizleme) yapmaz.
- Sayaçlar sayfada tutulduğu için **yenilemede sıfırlanır**.
- "Bu site için kapalı" tercihi sitenin `localStorage`'ında saklanır; site
  verileri temizlenirse sıfırlanır.
- Zararlı alan adı engeli yalnızca üst düzey gezinmede uygulanır; alt kaynaklar
  sayfa betiğiyle engellenir.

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
