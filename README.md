# Cracknostu — Tauri v2 Tarayıcı İskeleti (Adım 1)

Korsan temalı minimal tarayıcı iskeleti. **Tauri v2 + React + TypeScript + Tailwind + Lucide.**

## Renk Paleti
- Arka plan: `#DCEAF7`
- Kart / yan yüzeyler: `#EEF5FC`
- Vurgu: `#2563EB`
- Koyu metin: `#0F172A`

## Özellikler (Adım 1)
- **Collapsible Sidebar**: üstte açılıp kapanabilen sade kenar çubuğu, hesap/giriş kutusu yok. Sol altta sadece **Ayarlar** ve **Gizlilik** ikonları.
- **Logo alanı**: `public/logo.png` ve `src-tauri/icons/icon.png` hazır. Ana sayfada logo, canlı saat, akıllı URL/Google arama çubuğu ve 4-5 site kısayolu.
- **Çoklu Sekme**: `+` ile sekme açma, `x` ile kapatma, geri/ileri/yenile ve **akıllı adres çubuğu** (nokta içeren giriş URL, diğerleri Google araması).
- **Tauri v2 uyumlu**: `src-tauri/tauri.conf.json`, `Cargo.toml`, `capabilities/default.json` hatasız kuruldu. Dev: `npm run tauri dev` (Rust toolchain gerekir).

## Kurulum
```bash
npm install
npm run dev        # sadece frontend (tarayıcı önizleme)
# Tauri ile (Rust gerekli):
npm run tauri dev
npm run tauri build
```

> Rust kurulu değilse `cargo` hatası alırsın — proje yapısı hazır, `npm run dev` önizlemesi hatasız çalışır.

## Yapı
```
public/logo.png
src/
  components/Sidebar.tsx
  components/TabBar.tsx
  components/AddressBar.tsx
  components/HomePage.tsx
  components/BrowserView.tsx
  store/tabs.tsx
  hooks/useClock.ts
src-tauri/
  src/main.rs
  src/lib.rs
  tauri.conf.json
  capabilities/default.json
  icons/icon.png
```
