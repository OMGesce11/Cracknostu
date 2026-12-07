# Cracknostu

> Hesapsız, sakin ve hızlı masaüstü tarayıcı iskeleti.
> **Tauri v2** + Rust + React + TypeScript + Tailwind CSS v4 + Lucide ikonları.

![Cracknostu ana sayfa](docs/screenshot-home.jpg)

---

## ADIM 1 — Neler hazır?

- [x] **Tauri v2 iskeleti** — Rust arka uç, Vite/React ön yüz, `tauri.conf.json`, capability tanımı.
- [x] **Renk paleti** — zemin `#DCEAF7`, yüzey/kart `#EEF5FC`, vurgu `#2563EB`, metin `#0F172A`.
- [x] **Açılıp kapanabilen sade kenar çubuğu** — hesap/giriş kutusu yok; daraltınca yalnızca ikonlar kalır (tercih `localStorage`'da saklanır).
- [x] **Sol altta sadece Ayarlar ve Gizlilik ikonları** — ikisi de çalışan paneller açar.
- [x] **Logo alanı** — `public/logo.png` (ana sayfa), `public/logo-mark.png` (kare işaret), `src-tauri/icons/icon.png` + `.ico/.icns/32×32/128×128` (uygulama ikonu).
- [x] **Ana sayfa** — logo, canlı saat + tarih, akıllı URL/Google arama çubuğu, 5 site kısayolu.
- [x] **Çoklu sekme** — `+` ile açma, `x` ile kapatma, geri, ileri, yenile ve adres çubuğu; Tauri v2'nin gerçek çoklu webview (multiwebview) API'si ile.
- [x] Tarayıcı önizlemesinde (`npm run dev`) arayüz eksiksiz çalışır; sayfa görünümü yerine bilgilendirici bir kart gösterilir.

| Ana sayfa | Web görünümü | Daraltılmış kenar çubuğu |
| --- | --- | --- |
| ![Ana sayfa](docs/screenshot-home.jpg) | ![Web görünümü](docs/screenshot-web.jpg) | ![Daraltılmış](docs/screenshot-collapsed.jpg) |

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

> Tarayıcı önizlemesinde gerçek sayfa motoru yoktur; sekme/gezinme simülasyonu ve
> "web görünümü" kartı gösterilir. Gerçek sayfalar `npm run tauri dev` ile açılır.

---

## Mimari

### Neden alt webview (multiwebview)?

Tarayıcı arayüzü, pencerenin **kendi webview'ünde** (`main` etiketi) çizilir.
Her sekmenin sayfası ise Rust tarafında `Window::add_child` ile oluşturulan
**ayrı bir alt webview** içinde açılır ve içerik alanının tam üstüne yerleştirilir.

```
┌───────────────────────────────────────────────┐
│ pencere (Tauri)                                │
│ ┌───────────────────────────────────────────┐ │
│ │ webview "main"  → React arayüzü            │ │
│ │  kenar çubuğu · sekmeler · adres çubuğu    │ │
│ │  ┌─────────────────────────────────────┐  │ │
│ │  │ webview "cracknostu-tab-N"          │  │ │
│ │  │ → gerçek sayfa (https://…)          │  │ │
│ │  └─────────────────────────────────────┘  │ │
│ └───────────────────────────────────────────┘ │
└───────────────────────────────────────────────┘
```

Bu yaklaşımın kazancı:

- `X-Frame-Options` / `frame-ancestors` engelleri yok — iframe ile gezilemeyen siteler açılır.
- Her sekme kendi oturum/çerez bağlamında çalışır.
- Adres çubuğu gerçek gezinme durumunu gösterir.

Arayüz ile motor arasındaki tek bağ, Tauri komutları ve olaylarıdır.

### Rust komutları (`src-tauri/src/browser.rs`)

| Komut | Parametreler | Görev |
| --- | --- | --- |
| `tab_sync` | `active, url, navigate, visible, focus, x, y, width, height` | Aktif sekmeyi oluşturur/gösterir, ölçülerini günceller, diğerlerini gizler. `visible=false` iken (panel açık) tümü gizlenir. |
| `tab_close` | `label` | Sekmenin alt webview'ünü kapatır. |
| `tab_reload` | `label` | Sekmeyi yeniler. |
| `tabs_close_all` | — | Tüm sekme webview'lerini kapatır. |

`tab_sync` **async** komuttur: Windows'ta WebView2 oluştururken ana iş parçacığını
kilitlememek için bu şarttır.

### Olay akışı

Alt webview'lerdeki gezinme, yükleme ve başlık değişiklikleri `tab-event`
kanalıyla arayüze iletilir:

| `kind` | Anlamı |
| --- | --- |
| `navigate` | Sayfa (link, form, yönlendirme) yeni bir adrese gitti. |
| `loading` / `loaded` | Yükleme başladı / bitti (ilerleme çubuğu ve sekme spinner'ı). |
| `title` | Gerçek sayfa başlığı alındı. |
| `blocked` | `http/https` dışı bir şema engellendi. |
| `new-window` | `target="_blank"` bağlantısı — arayüz yeni sekme açar. |

Arayüzden motora giden akış ise tek yönlüdür: adres çubuğu → `navigate` →
`tab_sync(navigate: true)`.

### Sekme geçmişi

Geri/ileri düğmeleri arayüzde tutulan bir yığın (`history[] + index`) ile
yönetilir. Rust'a her zaman hedef URL gönderilir; böylece:

- düğmeler doğru şekilde etkin/devre dışı olur,
- adres çubuğu her zaman gezinmeyle tutarlı kalır,
- sayfa içi link tıklamaları da `navigate` olayıyla yığına eklenir.

### Yerleşim senkronizasyonu

`ResizeObserver` + `getBoundingClientRect()` ile içerik alanının mantıksal
piksel ölçüleri ölçülür, 90 ms debounce ile `tab_sync`'e gönderilir. Kenar
çubuğu daraltıldığında, pencere yeniden boyutlandırıldığında veya bir panel
açıldığında alt webview'ler otomatik olarak yeni konuma taşınır/gizlenir.

### Güvenlik

- `capabilities/default.json` yalnızca `main` penceresine `core:default` verir;
  gezilen sitelerin açtığı alt webview'lerin komut yetkisi yoktur.
- `http/https` dışındaki şemalar `on_navigation` içinde engellenir.
- `app.security.csp` iskelet aşamasında `null` bırakılmıştır; üretimde sıkı bir
  CSP tanımlanması önerilir.

---

## Klasör yapısı

```
.
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig.json
├── public/
│   ├── logo.png              # yatay korsan logo (ana sayfa)
│   └── logo-mark.png         # kare işaret (kenar çubuğu, sekme simgesi)
├── docs/                     # README görselleri
├── src/
│   ├── main.tsx
│   ├── App.tsx               # yerleşim + köprü + kısayollar
│   ├── index.css             # Tailwind v4 teması (renk paleti, animasyonlar)
│   ├── components/
│   │   ├── Sidebar.tsx       # daraltılabilir kenar çubuğu
│   │   ├── TabStrip.tsx      # sekmeler + yeni sekme
│   │   ├── Toolbar.tsx       # geri/ileri/yenile + adres çubuğu
│   │   ├── HomePage.tsx      # logo, saat, arama, kısayollar
│   │   ├── WebStage.tsx      # sayfa katmanı / önizleme kartı
│   │   ├── PreferencesDialog.tsx
│   │   ├── Clock.tsx
│   │   └── IconButton.tsx
│   ├── hooks/
│   │   ├── useBrowser.ts     # sekme durumu (reducer) ve gezinme
│   │   └── useContentRect.ts # içerik alanı ölçümü
│   ├── lib/
│   │   ├── bridge.ts         # Tauri komut/olay köprüsü (tarayıcıda sessiz)
│   │   ├── smartUrl.ts       # akıllı adres/arama çözümleyici
│   │   ├── preferences.ts    # kalıcı tercihler
│   │   └── utils.ts
│   └── data/shortcuts.ts
└── src-tauri/
    ├── Cargo.toml            # tauri = { features = ["unstable"] }
    ├── build.rs
    ├── tauri.conf.json
    ├── capabilities/default.json
    ├── icons/                # icon.png, 32x32, 128x128, 128x128@2x, .ico, .icns
    └── src/
        ├── main.rs
        ├── lib.rs
        └── browser.rs        # çoklu sekme motoru
```

---

## Klavye kısayolları

| Kısayol | İşlev |
| --- | --- |
| `Ctrl/Cmd + T` | Yeni sekme |
| `Ctrl/Cmd + W` | Aktif sekmeyi kapat |
| `Ctrl/Cmd + L` | Adres çubuğuna odaklan |
| `Ctrl/Cmd + R` | Yenile |
| `Alt + ← / →` | Geri / ileri |
| `Esc` | Paneli kapat / adres düzenlemesini iptal et |
| `Enter` | Adrese git veya ara |

> Not: Sayfa odağı alt webview'e geçtiğinde tuşlar sayfaya gider. Arayüz
> kısayolları, kabuk (ana webview) odaktayken çalışır. Global kısayollar ADIM 2'de
> `tauri-plugin-global-shortcut` ile eklenecek.

---

## Tasarım

| Rol | Renk |
| --- | --- |
| Zemin (canvas) | `#DCEAF7` |
| Yüzey / kartlar | `#EEF5FC` |
| Panel (yükseltilmiş) | `#F7FBFE` |
| Vurgu | `#2563EB` |
| Metin | `#0F172A` |
| İkincil metin | `#55677D` |
| Marka laciverti | `#0B1B33` |

Tipografi: **Inter Variable** (npm ile yerel olarak paketlenir, ağ isteği yok).
Yuvarlaklık: kartlar `24–32px`, düğmeler `12px`. Gölgeler düşük opasiteli ve
mavi-lacivert tonludur; `prefers-reduced-motion` desteklenir.

---

## Bilinen sınırlar (ADIM 2 için)

- Sayfa odağındayken kabuk kısayolları çalışmaz (global kısayol eklenecek).
- İzleyici/çerez anahtarları şimdilik yalnızca tercih olarak saklanır; motor
  tarafında uygulanmıyor.
- Site simgeleri gerçek favicon yerine alan adından üretilen monogramdır.
- Sekme sıralama (sürükle-bırak), oturum geri yükleme ve indirme yöneticisi yok.
- Linux'ta alt webview'ler için `webkit2gtk 4.1` gerekir.

---

## Lisans

Özel proje. Logo ve marka görselleri proje sahibine aittir.
