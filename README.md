<p align="center">
  <a href="https://cracknostu.pages.dev/"><img src="src-tauri/icons/app-icon.png" width="112" height="112" alt="Cracknostu logosu"></a>
</p>

<h1 align="center">Cracknostu</h1>
<p align="center"><strong>Gizli olmalısın. Bulut takibi yok, merkezi sunucu yok.</strong></p>
<p align="center">Windows / Linux: Electron + Chromium · Android: Tauri + Rust</p>

<p align="center">
  <a href="https://github.com/OMGesce11/Cracknostu/actions/workflows/build.yml"><img src="https://github.com/OMGesce11/Cracknostu/actions/workflows/build.yml/badge.svg?branch=main" alt="Paketler CI"></a>
  <img src="https://img.shields.io/badge/desktop-Electron%20%2B%20Chromium-47848f" alt="Electron ve Chromium masaüstü">
  <img src="https://img.shields.io/badge/Android-Tauri%202%20%2B%20Rust-ffc131" alt="Tauri ve Rust Android">
  <img src="https://img.shields.io/badge/lisans-MIT-3da639" alt="MIT lisansı">
</p>

<p align="center">
  <a href="https://cracknostu.pages.dev/"><strong>Web sitesi ↗</strong></a> ·
  <a href="#indir">İndir</a> ·
  <a href="#-geliştir">Geliştir</a> ·
  <a href="BUILD.md">Derleme rehberi</a> ·
  <a href="https://github.com/OMGesce11/Cracknostu/issues">Hata bildir</a>
</p>

> **Gizlilik kapsamı:** Cracknostu hesabı veya merkezi tarama verisi deposu gerekmez. Slogan, tüm ağ altyapısının sunucusuz olduğu anlamına gelmez: oda kurulumunda PeerJS/STUN, güncelleme denetiminde GitHub kullanılır. Ayrıntılar [aşağıda](#-gizlilik-ve-platform-sınırları).

## ✨ İçeride neler var?

| | Özellik | Bugünkü kapsam |
| :---: | --- | --- |
| 🎨 | **Canlı Web Stüdyosu** | Masaüstünde sayfanın görünümünü düzenle, değişiklikleri site bazında kaydet veya geri al. Yeni sekmede yerel video, GIF ve görsel arka planlar kullan. |
| 🧩 | **Gerçek `.crx` desteği** | Electron masaüstünde Chrome Web Store bağlantısından, `.crx` dosyasından veya açılmış klasörden kurulum; araç çubuğunda raptiye ve uzantı popup'ları. Desteklenen API'ler Electron/Chromium ile sınırlıdır. |
| 📚 | **Çevrimdışı sayfa kasası** | Masaüstünde sayfanın statik HTML/görsel/stil kopyasını sakla. Kayıtlar dış ağ isteklerini ve betikleri engelleyen CSP ile açılır; canlı sitenin tüm işlevlerini kopyalamaz. |
| 🪟 | **Bölünmüş ekran** | Dikey/yatay paneller, dört panelli ızgara, masaüstünde sekmeyi ayrı pencereye taşıma ve pencereleri birleştirme. |
| 👥 | **Arkadaşlar & P2P dosyalar — geliştiriliyor** | Kalıcı yerel arkadaş listesi, dosya teklifi arayüzü ve WebRTC DataChannel parça aktarım yardımcıları var. **Arkadaşlar panelinin dosya gönderme bağlantısı henüz tamamlanmış değil.** |
| 🌐 | **Ortak tarayıcı odası** | Çok katılımcılı WebRTC oturumu, canlı imleçler, izinli ortak kontrol, ekran/ses paylaşımı; ses WebRTC'nin **DTLS-SRTP** korumasını kullanır. Mikrofon yalnız kullanıcı açtığında istenir. |
| 🔐 | **Cihaza özgü “Gizli Dil”** | Geçmiş, yer imleri, şifreler ve indirme kayıtları kurulum anahtarıyla **AES-256-GCM** şifrelenir. Rust katmanında hassas anahtar tamponları **Zeroize / `Zeroizing`** kullanır. |
| ⚡ | **100+ kişiselleştirme & düşük RAM modu** | Tema, tipografi, imleç, hareket ve yerleşim ayarları anında uygulanır. Electron'da RAM profilleri ve arka plan sekmesi uyutma bulunur; sabit bir RAM tüketimi vaat edilmez. |

**Dosya paylaşımının hedefi:** Ctrl+V veya sürükle-bırak ile, aynı Wi‑Fi şartı olmadan, buluta yüklemesiz ve aboneliksiz doğrudan aktarım. Bugünkü yardımcılar dosyayı bellekte biriktirir; bu nedenle **“çalışan sınırsız dosya transferi” iddiası yoktur**. NAT/güvenlik duvarı koşulları doğrudan WebRTC bağlantısını engelleyebilir.

<a id="indir"></a>

## 📦 İndir

Güncel dağıtım kanalı: [GitHub Releases → latest](https://github.com/OMGesce11/Cracknostu/releases/latest). Aşağıdaki beş doğrudan bağlantı mevcut **1.0.0** paket adlarını kullanır.

| Platform | Paket | Doğrudan indirme |
| --- | --- | --- |
| Windows · x64 | `.exe` · NSIS kurulum | [Cracknostu-1.0.0-setup.exe](https://github.com/OMGesce11/Cracknostu/releases/download/latest/Cracknostu-1.0.0-setup.exe) |
| Windows · x64 | `.msi` · Windows Installer | [Cracknostu-1.0.0.msi](https://github.com/OMGesce11/Cracknostu/releases/download/latest/Cracknostu-1.0.0.msi) |
| Linux · x86_64 | `.AppImage` · taşınabilir | [Cracknostu-1.0.0-x86_64.AppImage](https://github.com/OMGesce11/Cracknostu/releases/download/latest/Cracknostu-1.0.0-x86_64.AppImage) |
| Debian / Ubuntu · amd64 | `.deb` | [Cracknostu-1.0.0-amd64.deb](https://github.com/OMGesce11/Cracknostu/releases/download/latest/Cracknostu-1.0.0-amd64.deb) |
| Android · 7.0+ | `.apk` · evrensel | [Cracknostu-1.0.0-universal.apk](https://github.com/OMGesce11/Cracknostu/releases/download/latest/Cracknostu-1.0.0-universal.apk) |

```bash
# Linux: AppImage'a çalıştırma izni ver, ardından aç
chmod +x Cracknostu-1.0.0-x86_64.AppImage
./Cracknostu-1.0.0-x86_64.AppImage
```

Arch Linux dâhil Electron masaüstü paketleri Chromium ile gelir; ayrıca WebKitGTK/GStreamer kodek paketi gerektirmez. FUSE bulunmayan sistemlerde `--appimage-extract-and-run` denenebilir. Windows paketleri kod imzalama sertifikasıyla imzalanmış değildir; sistem güvenlik uyarısı gösterebilir. Dağıtım bütünlüğü için Releases içindeki `SHA256SUMS.txt` dosyasını kullan.

### 🚀 Güncelleme akışı

- Kurulu uygulama açıldıktan **3 saniye sonra** GitHub Releases'i sessizce denetler. Web önizlemesi bu isteği göndermez.
- Yeni sürüm **veya aynı sürümün yenilenmiş paketi** sağ üstte bildirilir. `latest` etiketi ve yayın tarihi, paket zamanı ve ortak CI derleme kimliğiyle birlikte değerlendirilir.
- **İndir ve Güncelle** → işletim sistemine uygun `.exe`, `.AppImage` veya `.apk` → canlı ilerleme → **SHA-256 doğrulaması**. İndirme yalnız onayla başlar.
- Masaüstünde doğrulanmış dosya **klasörde gösterilir**; yükleyici habersiz çalıştırılmaz. Android'de özel önbellekteki APK güvenli `content://` URI ile sistem yükleyicisine verilir; gerekiyorsa önce “bu kaynaktan kuruluma izin ver” ekranı açılır.
- **Daha Sonra** bildirimi kapatır. **Bu sürümü atla** o paketi cihazda hatırlar. **Ayarlar → Cracknostu Hakkında → Güncellemeleri Denetle**, atlanan paketi de yeniden gösterir.

> **Android imzası önemlidir:** Yerinde güncelleme aynı imza anahtarını ve daha yüksek `versionCode` gerektirir. Eski CI paketleri tek kullanımlık anahtarlarla üretildiğinden yeni APK onların üzerine kurulamayabilir. Kalıcı imza sırları yapılandırılmamışsa CI demo imzasına düşer. **Uygulamayı kaldırmak yerel verileri siler.** Yayıncı kurulumu ve cihaz test listesi: [BUILD.md §U3–U4](BUILD.md#u3-android-imzası-ve-yayın-koşulları).

Güncelleyici içermeyen eski bir kurulumun önce bu özelliği içeren paketi elle kurması gerekir. SHA-256, paket bütünlüğü kontrolüdür; ayrı bir yayıncı imzasının yerine geçmez.

## 🛠 Geliştir

**Node.js 22.12+** ve npm; masaüstü geliştirme için Electron'un sistem bağımlılıkları gerekir.

```bash
git clone https://github.com/OMGesce11/Cracknostu.git
cd Cracknostu
npm ci
npm run dev             # yalnız React arayüzü: http://localhost:1420
npm run electron:dev    # Vite + gerçek Chromium masaüstü
```

```bash
npm run build           # TypeScript + Vite üretim derlemesi
npm test                # mantık, DOM, native IPC taklitleri ve regresyonlar
npm run test:updates    # güncelleme politikası, indirme bütünlüğü ve arayüz
npm run dist:linux      # Linux üzerinde AppImage + deb
npm run dist:win        # Windows üzerinde NSIS exe + msi
```

Android: **Rust 1.92+**, JDK 17, Android SDK/NDK kur; sonra `npm run android:init` ve `npm run android:apk`. Ayrıntılar, imzalama ve sorun giderme: **[BUILD.md](BUILD.md)**. Test taklitleri gerçek Windows/Android kurulum ve cihaz testinin yerine geçmez.

## 🧭 Mimari

```text
src/                    React + TypeScript; iki kabuğun ortak arayüzü
  lib/updates.ts        Sürüm / paket / derleme karşılaştırması
  lib/updateClient.ts   Onay, atlama ve ilerleme durum makinesi
electron/               Masaüstü: Chromium, main/preload, dar IPC köprüsü
src-tauri/              Android: Rust/Tauri; özel APK FileProvider eklentisi
  scripts/              Ortak sayfa araçları: stüdyo, kalkan, kasa, imleçler
site/                   Bağımsız, statik tanıtım sitesi
scripts/                Regresyonlar ve yayın bildirimi üretimi
.github/workflows/      CI doğrulaması, üç platform paketi ve latest yayını
```

Adres çubuğu, URL takibi için sayfa enjeksiyonu ile yoklama yapmaz; yerleşik gezinme olaylarını kullanır. Stüdyo/kalkan gibi sayfa araçlarının kendi enjeksiyonları ayrıdır. Web sitesi uygulama derlemesinden bağımsızdır.

## 🛡 Gizlilik ve platform sınırları

- **Hesap/bulut eşitleme yok.** Oda el sıkışması varsayılan olarak halka açık PeerJS; NAT keşfi STUN üzerinden yapılır. Medya/veri WebRTC ile eşler arasında taşınır. Kurtarma koduyla elle el sıkışma seçeneği de vardır; bu bir anonimlik/Tor/VPN garantisi değildir.
- **Dış hizmetler vardır.** Güncelleme denetimi GitHub'a bağlanır. Seçilen arama motoru, favicon servisi, Duck.ai ve kullanılan üçüncü taraf sayfalar/uzantılar kendi ağ isteklerini yapar.
- **Şifreli kayıt ≠ şifreli her dosya.** Gizli Dil kayıtları şifrelidir; çevrimdışı HTML arşivleri, tercihler ve arkadaş listesi aynı şifreli kasanın parçası değildir. Anahtarlık kullanılamazsa kurulum anahtarı yerel dosya yedeğine düşer; donanımsal cihaz kilidi garantisi yoktur.
- **Android masaüstüyle eşdeğer değildir.** Tek WebView içindeki iframe katmanını kullanır; çerçevelemeyi engelleyen siteler açılmayabilir. Gerçek `.crx`, Web Stüdyosu, sayfa kasasına yakalama ve bazı masaüstü araçları Android'de sunulmaz. Hazır macOS/iOS paketi yayınlanmıyor.

## 📄 Lisans

Cracknostu **MIT lisansı** ile açık kaynak olarak yayımlanır. Telif hakkı © 2026 **OMGesce11**. Kaynak kodu, MIT lisansının koşullarına uyularak kullanılabilir, değiştirilebilir ve dağıtılabilir; lisans metni her kopyada korunmalıdır. Cracknostu adı, logo ve marka görsellerinin hakları proje sahibine aittir; MIT lisansı marka kullanımı için izin vermez. Üçüncü taraf bağımlılıkların ve fontların kendi lisansları geçerlidir.
