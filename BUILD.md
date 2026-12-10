# Cracknostu — kurulum paketleri (Linux + Windows + Android)

- Sürüm: **1.0.0**
- Uygulama kimliği (masaüstü): `app.cracknostu.desktop`
- **Masaüstü teknolojisi: Electron 33 (gerçek Chromium) + React/Vite**
- **Mobil teknoloji: Tauri v2 (Android WebView)** — Android'de Electron çalışmaz
- İkonlar: `src-tauri/icons/` — kaynak `app-icon.png` (1024×1024, korsan logosu);
  `.ico`, `.icns`, Windows Mağaza boyutları, Android mipmap'leri ve iOS seti üretilir.

> **Not:** Aşağıdaki §1–§5 arasındaki Tauri bölümleri **Android** ve eski Tauri
> masaüstü yolu için geçerlidir. Masaüstü paketleri artık Electron ile üretilir
> (§E1'de).

---

## E1. Masaüstü: Electron + electron-builder (güncel yol)

Masaüstü artık **gerçek Chromium** ile çalışır: YouTube, Shorts, Chrome Web
Store ve tüm siteler kutudan çıktığı gibi açılır; H.264/AAC kodekleri
Chromium'un içindedir, **GStreamer/WebKitGTK kurulumu gerekmez**.

### E1.1 Gereksinimler

- Node.js **22.12+**
- Linux paketleri için: `build-essential patchelf libfuse2` (yalnız derleme
  makinesinde; kullanıcı hiçbir şey kurmaz)

```bash
sudo apt install -y build-essential patchelf libfuse2
npm ci
```

### E1.2 Geliştirme

```bash
# Arayüz (Vite) + Electron birlikte, canlı yenileme:
npm run electron:dev

# Yalnız arayüz önizlemesi (tarayıcı; özellikler sessizce devre dışı):
npm run dev
```

`electron:dev`, `CRACKNOSTU_DEV_URL=http://localhost:1420` ile Electron'u
başlatır; üretimde arayüz `dist/index.html` üzerinden `file://` ile yüklenir
(bu yüzden Vite `base: "./"`).

### E1.3 Paket üretme

```bash
npm run dist            # ikisi birden (bulunduğun işletim sistemi için)
npm run dist:linux      # .AppImage + .deb
npm run dist:win        # .msi + -setup.exe (Windows'ta)
```

Çıktılar `release/` klasörüne düşer. **Dosya adları sabittir** (sitedeki bağlantılar,
CI'ın yayın adımı ve `electron-builder.yml` aynı adları kullanır):

| Platform | Dosya | Kurulum |
| --- | --- | --- |
| Linux | `Cracknostu-1.0.0-x86_64.AppImage` | `chmod +x` + çift tık |
| Linux | `Cracknostu-1.0.0-amd64.deb` | `sudo apt install ./Cracknostu-*.deb` |
| Windows | `Cracknostu-1.0.0-setup.exe` | Çift tık (yönetici izni gerekmez) |
| Windows | `Cracknostu-1.0.0.msi` | Çift tık |
| Android | `Cracknostu-1.0.0-universal.apk` | Telefona kopyala, "bilinmeyen kaynak" onayıyla kur |

`release` işi yalnızca bu **beş tireli dosyayı** yayınlar: farklı adla gelen bir
paket varsa uyarıyla ayıklanır, beşi tam değilse ya da fazlası varsa yayın
**iptal edilir** (`scripts/test-downloads.mjs` bunu kilitler).

Paket içeriği:

```
resources/app.asar          arayüz (dist/) + electron/ (ana süreç, köprüler)
resources/app-scripts/*.js  sayfa enjeksiyonları (kalkan, turbo, zapper, …)
```

`app-scripts` **zorunludur**: yoksa gizlilik kalkanı, turbo ve zapper çalışmaz.
CI paketi açıp doğrular: `resources/app.asar` (arayüz + ana süreç, asar başlığında
`main.cjs`/`preload.cjs` aranır) ve `resources/app-scripts/*.js`.

### E1.4 Otomatik derleme ve yayın

`.github/workflows/build.yml` üç işi paralel çalıştırır:

```
linux    → electron-builder --linux AppImage deb
windows  → electron-builder --win nsis msi
android  → tauri android build -- --apk --config <artan versionCode>
release  → GitHub Releases / "latest" etiketi
```

- `main` dalına push → otomatik; elle çalıştırma: **Actions → Paketler**.
- `metadata` işi ortak derleme kimliği/tarihi üretir; `quality` arayüzü ve regresyonları doğrular.
- Pull request'lerde paketler sınanır, **Releases'e yüklenmez**. `main`/elle çalıştırmada
  yayın için kalite denetimi ve üç paketleme işinin başarılı olması gerekir.
- `SHA256SUMS.txt` ve `update-manifest.json` her yayında yenilenir; ayrıntı §U1–U4.

### E1.5 Doğrulama

```bash
npm test              # tüm süitler: güncelleyici, Electron IPC, arayüz ve regresyonlar
npx tsc -p tsconfig.json --noEmit
node scripts/test-electron.mjs
```

`test-electron.mjs` gerçek AES-256-GCM gidiş-dönüşü, kasa protokolü, RAM
bayrakları ve **komut yüzeyini** (her Tauri komutu Electron'da karşılanıyor mu)
doğrular. `test-electron-runtime.mjs` ise sahte bir Electron katmanıyla
`electron/main.cjs`'i **gerçekten yükler** ve IPC komutlarını çağırır: kasa kaydı
diske yazılıyor mu, `vault://` protokolü CSP ile yanıt veriyor mu,
`WebContentsView` adres çubuğunun altına boşluksuz oturuyor mu, RAM modu kalıcı
mı. Ekran gerekmez. Electron ikilisi indirilmeden de koşar:
`ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci`.

---

## U1. Uygulama içi güncelleme sözleşmesi

- Başlatıldıktan 3 saniye sonra sabit uç nokta okunur:
  `https://api.github.com/repos/OMGesce11/Cracknostu/releases/latest`.
- `tag_name`, `published_at`, paket `updated_at` ve varsa `update-manifest.json`
  birlikte değerlendirilir. Değişmeyen `latest` / `1.0.0` tek başına sürüm değildir.
- Vite; `version`, `buildId`, `builtAt`, `commit` bilgisini uygulamaya gömer.
  CI'ın `metadata` işi tüm platformlara **aynı** `SOURCE_DATE_EPOCH` ve
  `CRACKNOSTU_BUILD_ID` verir. Yayın bildirimi de bu değerleri kullanır.
  Kısmi başarısız iş yeniden çalıştırılırsa ortak kimlik korunur; yeni bir
  dağıtım kimliği için tüm workflow yeniden çalıştırılmalıdır.
- `scripts/write-update-manifest.mjs dist` beş zorunlu paketi akışlı hash'ler.
  Bildirim yayınlanmadan önce imzalama bitmiş olmalıdır; imza dosya hash'ini değiştirir.
- Aynı derlemenin sonradan yüklenen kendi paketi güncelleme sayılmaz. Daha eski
  SemVer sürümüne yönlendirme yapılmaz; karışık/eksik yayın sessizce reddedilir.
- İndirme kullanıcı onaylıdır. `Daha Sonra` yalnız bildirimi gizler; `Bu sürümü atla`
  son 20 paket kimliğini yerel depolamada tutar. Hakkında'daki elle kontrol bu seçimi aşar.

## U2. Güvenlik ve dosya konumları

Arayüz yalnız `update_check({ force })`, `update_download({ assetId })`,
`update_open()` çağırır. **Renderer URL veya dosya yolu belirleyemez.**
Electron'da pencere/ana çerçeve/arayüz URL'si, Tauri'de yerel arayüz ve etiket
kontrol edilir. Paket yalnız sabit deponun HTTPS Releases adresinden seçilir;
yönlendirmeler bilinen GitHub dağıtım sunucularıyla sınırlıdır.

Metadata boyutu ve süreleri, paket boyutu (en çok 2 GiB), indirme süresi ve
çakışan işlemler sınırlandırılır. Paket RAM'e bütünüyle alınmaz: diske `.part`
olarak yazılır; boyut + SHA-256 doğrulandıktan sonra gerçek adına taşınır.
Hata durumunda kısmi klasör temizlenir. Açmadan önce dosya yeniden hash'lenir.
Hash kaynağı sırasıyla yayın bildirimi, GitHub `digest`, `SHA256SUMS.txt` olabilir;
eşleşen özet yoksa dosya açılmaz. Bu, ayrı anahtarla imzalı bir updater protokolü
**değildir**; GitHub deposu / HTTPS güven sınırıdır.

- Electron: `Downloads/CracknostuUpdates/package-*/` — dosya yöneticisinde seçilir;
  `.exe` veya `.AppImage` kendiliğinden çalıştırılmaz. AppImage'a çalıştırma iznini
  kullanıcı verir. Tamamlanan eski paketler kullanıcı tarafından silinebilir.
- Android: uygulamanın özel `cacheDir/updates/package-*/` klasörü. Ayrı,
  dışa kapalı FileProvider yalnız bu alt klasörü paylaşır; `content://` URI,
  APK MIME türü ve geçici okuma izni sistem yükleyicisine verilir. Genel depolama
  izni istenmez. Android önbelleği işletim sistemi tarafından temizlenebilir.
- Android 8+ için bilinmeyen uygulama kaynağı izni yoksa ilgili sistem ayarı açılır.
  İzni verdikten sonra uygulamaya dönüp **Dosyayı Aç** düğmesine tekrar basılır.
  Sessiz / izinsiz APK kurulumu yapılmaz.

## U3. Android imzası ve yayın koşulları

Yerinde güncelleme için **aynı uygulama kimliği + aynı imza anahtarı + artan
versionCode** gerekir. CI `versionCode = GITHUB_RUN_NUMBER * 100 + GITHUB_RUN_ATTEMPT`
üretir (deneme <100 ve sonuç <2.100.000.000 olmalıdır). Eski bir workflow'un
sonradan tekrar yayınlanması daha düşük versionCode verebilir; dağıtım için en
son workflow'u kullanın. Yerel Android derlemesinde config varsayılanı hâlâ `1`dir;
cihazdaki sürüm daha yüksekse `--config` ile uygun kod verin.

Depo sahibi **GitHub → Settings → Secrets and variables → Actions** üzerinden:

| Sır | İçerik |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Yayın keystore dosyasının base64 içeriği |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore parolası |
| `ANDROID_KEY_ALIAS` | Anahtar takma adı (varsayılan: `cracknostu`) |
| `ANDROID_KEY_PASSWORD` | Anahtar parolası (yoksa keystore parolası kullanılır) |

Keystore oluşturma için §2.7'yi kullanın; keystore ve parolalarını **depoya veya
sohbete koymayın**. Anahtarı güvenli, çevrimdışı bir yedekte saklayın. CI sırları
paket içine veya artifact'lere yazmaz. Kalıcı keystore yoksa eskisi gibi kurulabilir
**demo APK** oluşturulur, fakat CI açık uyarı verir: her çalıştırmada yeni anahtar
üretildiğinden bu APK öncekinin üzerine güncellenemez. Demo imzasını üretim için kullanmayın.

Eski farklı imzalı APK'nın üzerine yeni imzayı yazılımla geçirmek mümkün değildir.
İlk geçişte yeniden kurulum gerekebilir; **kaldırma tüm yerel uygulama verilerini
siler**. Kullanıcıya veri kaybı olmadan otomatik geçiş sözü verilmemelidir.

## U4. Doğrulama ve cihaz kabul listesi

```bash
npm run build
npm run test:updates
npm test
# Rust/Tauri araç zinciri + sistem bağımlılıkları bulunan makinede:
cd src-tauri
cargo test --lib updates::tests
```

`test:updates`, sürüm/derleme kararını, 3 saniyelik zamanlamayı, onayı/atlamayı,
bozuk hash ve ağ kesintisi temizliğini, native Node indiricisini ve React DOM'u
sınar. `test:electron` ayrıca gerçek ana süreç kodunu sahte Electron ile IPC'den
çalıştırır. **Bunlar native paket veya fiziksel cihaz testi değildir.** Pull request
CI'ı Linux/Windows paketlerini ve Rust/Kotlin Android APK'sını gerçekten derler;
PR'den `latest` yayını yapılmaz.

Paketleri uygun gerçek cihaz/sanal makinede ayrıca sınayın:

1. Güncel derleme kendisini önermez; daha yeni sürüm veya aynı sürümlü yeni CI
   derlemesi açılıştan 3 saniye sonra bildirilir. Ağ yokken modal/hata bildirimi açılmaz.
2. `Daha Sonra`, yeniden başlatmadan sonra atlama ve Hakkında'dan elle denetleme.
3. İndirme ilerlemesi, çift tıklama koruması, ağ kesintisi/yeniden deneme, bozuk
   SHA-256'daki reddetme; dosya/folder açma başarısızlığında yeniden açma.
4. Windows `.exe` klasörde seçilir; Linux AppImage izin verilip açılabilir.
5. Android 7 ve 8+ / güncel Android: FileProvider izni, bilinmeyen kaynak ekranına
   gidip dönme, aynı imzalı daha yüksek versionCode ile kurulum. Farklı imzayı ve
   daha düşük kodu Android'in reddettiğini de doğrulayın.
6. 320 px telefon / masaüstünde bildirim taşmaz; native sayfa açıkken düğmeler
   tıklanabilir. Bildirim kapanınca gizlenen native sayfa yeniden görünür.
7. Web önizlemesi otomatik GitHub isteği göndermez; `site/` bağımsız kalır.

---

## 0. Projeyi alma

```bash
git clone https://github.com/OMGesce11/Cracknostu.git
cd Cracknostu

# Çalışacağın mevcut dalda kal; geliştirme için yeni dal seçimi zorunlu değildir.
```

Diğer yollar:

```bash
# GitHub arayüzü: Code → Download ZIP
# veya yerelde arşiv:
git archive --format=zip -o Cracknostu-1.0.0.zip HEAD
```

> `node_modules`, `dist`, `src-tauri/target`, `src-tauri/gen` arşive/repoya girmez;
> ilk derlemede üretilir. `npm install` ve ilk `cargo build` internet ister,
> sonrası önbellekten çevrimdışı çalışır.

---

## 1. Linux masaüstü: `.deb` + `.rpm` + `.AppImage`

### 1.1 Sistem bağımlılıkları (tek seferlik)

**Debian / Ubuntu / Mint / Pop!_OS**

```bash
sudo apt update
sudo apt install -y build-essential curl wget file libssl-dev \
  libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev \
  librsvg2-dev patchelf libfuse2
```

**Fedora**

```bash
sudo dnf install -y gcc gcc-c++ make curl wget file openssl-devel \
  webkit2gtk4.1-devel gtk3-devel libappindicator-gtk3-devel librsvg2-devel patchelf
```

**Arch / Manjaro**

```bash
sudo pacman -S --needed base-devel curl wget file openssl \
  webkit2gtk-4.1 gtk3 libappindicator-gtk3 librsvg patchelf fuse2
```

> `libwebkit2gtk-4.1-dev` bulunamıyorsa eski Ubuntu sürümlerinde paket adı
> `libwebkit2gtk-4.0-dev`'dir; Tauri v2 **4.1** ister (Ubuntu 22.04+).

#### Medya kodekleri (yalnızca **derleme** makinesinde, `.AppImage` içine gömülür)

YouTube videolarının **kutudan çıktığı gibi** oynaması için GStreamer
eklentileri `.AppImage` paketinin **içine** gömülür
(`tauri.conf.json → bundle.linux.appimage.bundleMediaFramework: true`).
Son kullanıcı — Arch Linux kullanıcıları dâhil — hiçbir ek paket kurmaz.

```bash
# Debian / Ubuntu (derleme makinesi) — YALNIZCA çalışma zamanı paketleri
sudo apt install -y gstreamer1.0-plugins-base gstreamer1.0-plugins-good \
  gstreamer1.0-plugins-bad gstreamer1.0-plugins-ugly gstreamer1.0-libav \
  gstreamer1.0-gl gstreamer1.0-tools
# Fedora
sudo dnf install -y gstreamer1-plugins-{base,good,bad-free,bad-free-extras,ugly,libav}
# Arch (derleme makinesi)
sudo pacman -S --needed gst-plugins-{base,good,bad,ugly,libav} gstreamer
```

> **`-dev` paketlerini kurmayın.** `libgstreamer1.0-dev` Ubuntu 22.04'te
> `libunwind-dev` ile çakışıp `apt`'yi kilitliyor (`unmet dependencies: …
> Depends: libunwind-dev`). Uygulama GStreamer başlıklarına derleme zamanında
> ihtiyaç duymaz; `gst-inspect-1.0` aracı `gstreamer1.0-tools` içinde gelir.

Kontrol:

```bash
gst-inspect-1.0 avdec_h264 >/dev/null && echo "H.264 hazır"
gst-inspect-1.0 avdec_aac  >/dev/null && echo "AAC hazır"
gst-inspect-1.0 hlsdemux   >/dev/null && echo "HLS hazır"   # adı 'hlsdemux'tur, 'hlsdl' değil
gst-inspect-1.0 dashdemux  >/dev/null && echo "DASH hazır"
```

`.deb`/`.rpm` paketleri sistemin kendi GStreamer paketlerini kullanır (bağımlılık
olarak çekilir); gömme yalnızca taşınabilir `.AppImage` içindir. Ayrıca alt
webview'ler **Safari/WebKit** kimliğiyle açıldığı için YouTube VP9/AV1 yerine
standart **H.264/MP4** akışı gönderir — bu da kodek gereksinimini en aza indirir.

**Rust** (rustup ile, sistem depolarındaki eski sürüm yerine):

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
source "$HOME/.cargo/env"
rustc -V && cargo -V      # 1.92 veya üzeri olmalı
```

**Node.js 22.12+** (nvm ile):

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
source ~/.bashrc
nvm install 22 && nvm use 22
node -v
```

### 1.2 Derleme

```bash
cd Cracknostu
npm install
npm run tauri build
```

İlk derleme 5–15 dakika sürer (Rust bağımlılıkları derlenir). Çıktı paketleri:

| Paket | Yol |
| --- | --- |
| Debian | `src-tauri/target/release/bundle/deb/Cracknostu_1.0.0_amd64.deb` |
| RPM | `src-tauri/target/release/bundle/rpm/Cracknostu-1.0.0-1.x86_64.rpm` |
| AppImage (taşınabilir) | `src-tauri/target/release/bundle/appimage/Cracknostu_1.0.0_amd64.AppImage` |
| Ham ikili | `src-tauri/target/release/cracknostu` |

Yalnızca belirli bir biçim istiyorsan:

```bash
npm run tauri -- build --bundles deb        # sadece .deb
npm run tauri -- build --bundles appimage   # sadece AppImage
npm run tauri -- build --no-bundle          # paketlemeden ikili üret
```

> RPM paketi için `rpmbuild` gerekir (`sudo apt install rpm` veya Fedora'da hazır).
> AppImage için CLI `linuxdeploy`/`appimagetool` araçlarını ilk derlemede indirir;
> çevrimdışıysan `--bundles deb` kullan.

### 1.3 Kurma ve çalıştırma

```bash
# Debian/Ubuntu
sudo apt install ./src-tauri/target/release/bundle/deb/Cracknostu_1.0.0_amd64.deb

# Fedora
sudo dnf install ./src-tauri/target/release/bundle/rpm/Cracknostu-1.0.0-1.x86_64.rpm

# AppImage (kurulum gerekmez)
chmod +x src-tauri/target/release/bundle/appimage/Cracknostu_1.0.0_amd64.AppImage
./src-tauri/target/release/bundle/appimage/Cracknostu_1.0.0_amd64.AppImage
```

Kurulumdan sonra uygulama menüsünde **Cracknostu** olarak görünür
(`/usr/bin/cracknostu`, `.desktop` dosyası paketle birlikte gelir).

> **AppImage çalışmıyorsa:** Ubuntu 22.04+ sistemlerde FUSE 2 eksiktir →
> `sudo apt install libfuse2`, ya da AppImage'ı şöyle çalıştır:
> `./Cracknostu_1.0.0_amd64.AppImage --appimage-extract-and-run`

### 1.4 Geliştirme modu

```bash
npm run tauri dev      # masaüstü uygulaması (Rust + arayüz, sıcak yenileme)
npm run dev            # yalnızca arayüz → http://localhost:1420
```

---

## 2. Android `.apk` (Linux'tan)

### 2.1 JDK 17

```bash
sudo apt install -y openjdk-17-jdk          # Debian/Ubuntu
# sudo dnf install -y java-17-openjdk-devel # Fedora

export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
export PATH="$JAVA_HOME/bin:$PATH"
java -version
```

### 2.2 Android SDK + NDK

**A) Android Studio ile (en kolay):** *SDK Manager* → *SDK Platforms*: **Android API 36 veya üretilen projenin `compileSdk` değeri**,
*SDK Tools*: **Build-Tools**, **Platform-Tools**, **NDK (Side by side) 27.x**, **Command-line Tools**.

**B) Komut satırından:**

```bash
mkdir -p ~/Android/Sdk/cmdline-tools
cd /tmp
# https://developer.android.com/studio#command-line-tools-only adresinden indir:
unzip commandlinetools-linux-*.zip
mv cmdline-tools ~/Android/Sdk/cmdline-tools/latest

export ANDROID_HOME="$HOME/Android/Sdk"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"

yes | sdkmanager --licenses
sdkmanager "platform-tools" "platforms;android-36" "build-tools;36.0.0" "ndk;27.2.12479018"
# CLI daha yüksek compileSdk üretirse ilgili platformu da kur.
```

### 2.3 Ortam değişkenleri (kalıcı)

`~/.bashrc` sonuna ekle:

```bash
# --- Cracknostu / Android ---
export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
export ANDROID_HOME="$HOME/Android/Sdk"
export NDK_HOME="$ANDROID_HOME/ndk/27.2.12479018"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
```

```bash
source ~/.bashrc
echo "$ANDROID_HOME" && echo "$NDK_HOME" && java -version
ls "$NDK_HOME" | head        # NDK klasörü gerçekten var mı?
```

> `NDK_HOME` altındaki sürüm klasörünü `ls ~/Android/Sdk/ndk` ile doğrula;
> farklıysa yolu güncelle. NDK yoksa: `sdkmanager "ndk;27.2.12479018"`.

### 2.4 Telefonu tanıma (udev)

```bash
sudo usermod -aG plugdev $USER
echo 'SUBSYSTEM=="usb", MODE="0666", GROUP="plugdev"' | \
  sudo tee /etc/udev/rules.d/51-android.rules
sudo udevadm control --reload-rules && sudo udevadm trigger
# oturumu kapat-aç (grup üyeliği için), telefonu USB'ye tak:
adb devices      # cihaz "device" olarak görünmeli
```

Telefonda **Geliştirici seçenekleri → USB hata ayıklama** açık olmalı ve
“Bu bilgisayara izin ver” onaylanmalı.

### 2.5 Rust mobil hedefleri

```bash
rustup target add aarch64-linux-android armv7-linux-androideabi \
                  i686-linux-android x86_64-linux-android
rustup target list --installed
```

### 2.6 Projeyi üret, çalıştır, paketle

```bash
cd Cracknostu
npm install
npm run android:init     # src-tauri/gen/android (Gradle projesi) üretir — tek seferlik
npm run android:dev      # cihazda/emülatörde geliştirme derlemesi
npm run android:apk      # .apk üret
```

Çıktı:

```
src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk
```

> Bu APK, keystore tanımlamadıysan **imzasızdır** (telefona kurulamaz).
> GitHub Actions iş akışı bunu otomatik imzalar; yerelde imzalamak için §2.7.

Tek mimari (daha küçük dosya, çoğu telefon arm64):

```bash
npm run tauri -- android build --apk --target aarch64
# → .../apk/aarch64/release/app-aarch64-release.apk
```

Play Store için `.aab`:

```bash
npm run tauri -- android build --aab
```

> `src-tauri/gen/android` üretilen bir klasördür, git'e girmez.
> Silinirse `npm run android:init` ile yeniden oluşturulur.

### 2.7 İmzalama (sürüm APK'sı)

Yayın APK'sı kendiliğinden kalıcı anahtarla imzalanmaz. İmza durumunu
`apksigner verify --print-certs <paket.apk>` ile denetleyin; debug APK ile release
APK'nın imzaları aynı olmak zorunda değildir. Kendi yayın anahtarınla imzalamak için:

```bash
keytool -genkey -v -keystore ~/cracknostu.keystore \
  -alias cracknostu -keyalg RSA -keysize 2048 -validity 10000
```

`src-tauri/gen/android/keystore.properties`:

```properties
password=ANAHTAR_SIFREN
keyAlias=cracknostu
storeFile=/home/KULLANICI/cracknostu.keystore
```

`src-tauri/gen/android/app/build.gradle.kts` içindeki `android { ... }` bloğunun
başına ekle (dosyada `java.util.Properties` import'u zaten var):

```kotlin
val keystoreProperties = Properties().apply {
    val file = rootProject.file("keystore.properties")
    if (file.exists()) file.inputStream().use { load(it) }
}

android {
    signingConfigs {
        create("release") {
            keyAlias = keystoreProperties["keyAlias"] as String
            keyPassword = keystoreProperties["password"] as String
            storeFile = file(keystoreProperties["storeFile"] as String)
            storePassword = keystoreProperties["password"] as String
        }
    }
    buildTypes {
        getByName("release") {
            signingConfig = signingConfigs.getByName("release")
        }
    }
}
```

Sonra `npm run android:apk` komutunu tekrar çalıştır.

### 2.8 Telefona kurma

```bash
adb install -r src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk
```

veya APK'yı telefona kopyalayıp dosya yöneticisinden aç (“bilinmeyen kaynak” onayı).

### 2.9 Sürüm numarası

`src-tauri/tauri.conf.json`:

```json
"version": "1.0.0",
"bundle": { "android": { "minSdkVersion": 24, "versionCode": 1 } }
```

Her yeni APK'da `versionCode`'u artır (veya `autoIncrementVersionCode: true`).

---

## 3. Windows `.msi` / `-setup.exe` (Linux'tan üretmek)

Tauri, Windows yükleyicilerini **yalnızca Windows'ta** üretir (WiX/NSIS Windows
araçlarıdır); Linux'ta `.exe` çapraz derlemesi resmî olarak desteklenmez.
İki pratik yol var:

### 3.1 GitHub Actions ile (önerilen, ek makine gerekmez)

`.github/workflows/build.yml` tek bir iş akışıdır ve **üç platformu paralel**
derler. `main` push'larında otomatik, **Run workflow** ile elle çalışır;
pull request'lerde yalnız paket doğrulaması yapılır:

1. GitHub → **Actions** → **Paketler** → **Run workflow** (dal seç) → **Run**.
2. ~15–25 dakika sonra paketler **kendiliğinden GitHub Releases sayfasına**
   yayınlanır — indirme/yükleme yapman gerekmez:

   ```
   https://github.com/OMGesce11/Cracknostu/releases/tag/latest
   ```

   | Platform | Yayınlanan dosyalar |
   | --- | --- |
   | Linux | `Cracknostu-1.0.0-x86_64.AppImage` + `Cracknostu-1.0.0-amd64.deb` |
   | Windows | `Cracknostu-1.0.0.msi` + `Cracknostu-1.0.0-setup.exe` |
   | Android | `Cracknostu-1.0.0-universal.apk` (imzalı, kurulabilir) |
   | Doğrulama | `SHA256SUMS.txt` → `sha256sum -c SHA256SUMS.txt` |

   `release` işi yalnız **kalite denetimi ve üç derleme de başarılı olursa**,
   pull request dışındaki yayın çalıştırmalarında çalışır; aynı `latest` etiketini günceller,
   aynı adlı dosyaların üzerine yazar. Ara çıktılar ayrıca iş sayfasının
   altındaki **Artifacts** bölümünde de durur (`Cracknostu-Linux`,
   `Cracknostu-Windows`, `Cracknostu-Android`).

Hiçbir adım onay beklemez: `apt -y`, `sdkmanager --licenses` otomatik kabul,
`keytool -noprompt`. Android CI imzası için §U3'teki kalıcı anahtar sırları
kullanılır; yoksa yalnız demo imzası oluşturulur ve uyarı verilir. Yerel
`keystore.properties` tek başına CI imzasını sabitlemez: CI APK'yı yeniden imzalar.

### 3.2 Windows makinede / sanal makinede

```powershell
winget install OpenJS.NodeJS.LTS
winget install Rustlang.Rustup
winget install Microsoft.VisualStudio.2022.BuildTools   # "Desktop development with C++"
rustup default stable-msvc

git clone https://github.com/OMGesce11/Cracknostu.git
cd Cracknostu
npm install
npm run tauri build
```

Çıktılar: `src-tauri\target\release\bundle\msi\…msi` ve `…\bundle\nsis\…-setup.exe`.
NSIS paketi Türkçe/İngilizce kurulum dili sunar, yönetici izni istemez.

---

## 4. Doğrulama (önerilir)

```bash
npm run test:logic      # geometri, tema, görünüm, sahne, userscript ve katman
npm run test:pdf        # PDF üreteci + font alt kümesi
npm run test:ext        # hazır eklenti betikleri gerçek DOM'da (jsdom)
npm run test:panel      # Eklenti Mağazası paneli gerçek render
npm run test:appearance # Görünüm Stüdyosu arayüzü
npm run test:home       # Yeni sekme: sürükle-bırak sahne + canlı arka plan
npm run test:editor     # Sayfa düzenleyici: jsdom'da gerçek davranış
npx tsc -p tsconfig.json --noEmit
npm run build           # arayüz üretim derlemesi
npm test                # tüm süitler (güncelleyici dâhil)
```

---

## 5. Platform farkları

| Özellik | Linux / Windows / macOS | Android |
| --- | --- | --- |
| Sekmeler | Her sekme ayrı alt webview | Arayüz içinde çerçeve (iframe) |
| Bölünmüş ekran / ızgara | Var | Arayüzde var (iframe) |
| “Yeni pencerede aç” | Var | Yok |
| Gizlilik kalkanı sayaçları | Var | Yok |
| Element Zapper | Var | Yok (düğme gizlenir) |
| Çevrimdışı kasa | Var | Yok |
| Temiz PDF | Var | Yok (çerçeve DOM'una erişilemez) |
| Adres kopyalama | Menüde yok | Menüde var |
| Canlı tema / yerleşim | Var | Var |
| Duck.ai yan paneli | Var (alt webview) | Yok |
| Eklenti / userscript | Var (enjeksiyon) | Yok (panel gizlenir) |

**Neden?** Tauri'nin çoklu webview API'si (`Window::add_child`) yalnızca masaüstünde
derlenir. Android sürümü tek webview kullanır ve sayfa, arayüzün içindeki bir
çerçevede gösterilir (`src/lib/platform.ts`, `src/components/WebStage.tsx`).
`X-Frame-Options: DENY` gönderen siteler telefonda boş görünür.

---

## 6. Sık karşılaşılan hatalar (Linux)

| Belirti | Çözüm |
| --- | --- |
| `webkit2gtk-4.1` bulunamadı / `pkg-config` hatası | `libwebkit2gtk-4.1-dev` (Debian) veya `webkit2gtk4.1-devel` (Fedora) kur |
| `error: linker cc not found` | `build-essential` / `base-devel` kur |
| `'cargo' is not recognized` | `source "$HOME/.cargo/env"` ve yeni terminal |
| AppImage “FUSE yok” hatası | `sudo apt install libfuse2` veya `--appimage-extract-and-run` |
| `failed to bundle project: rpm` | `rpmbuild` yok → `sudo apt install rpm` ya da `--bundles deb,appimage` |
| AppImage indirme hatası (çevrimdışı) | `--bundles deb` kullan |
| `ANDROID_HOME is not set` | `~/.bashrc` bloğunu ekle, `source ~/.bashrc` |
| `NDK not found` | `NDK_HOME` yolunu `ls ~/Android/Sdk/ndk` çıktısına göre düzelt |
| `adb: no permissions` | udev kuralı + `plugdev` grubu + oturum yenileme |
| `Unsupported class file major version` | Gradle'ın desteklemediği JDK: 17 kullan, `JAVA_HOME` ayarla |
| `ring`/`cc` derleme hatası (Android) | NDK kurulu ve `NDK_HOME` doğru olmalı; `cargo clean` + tekrar |
| Android: `no method named close found for Webview` | `Webview::close`/`hide`/`show`/`set_focus` yalnızca masaüstünde tanımlı; sekme kapatma `close_child_webview` yardımcısıyla `#[cfg]` ayrılmıştır |
| Boş ekran / beyaz pencere | `npm run build` çalışmış mı? `frontendDist` (`../dist`) dolu mu? |
| Wayland'de bulanık pencere | `WEBKIT_DISABLE_COMPOSITING_MODE=1 ./Cracknostu…AppImage` dene |

---

## 7. Hızlı referans

```bash
npm install                    # bağımlılıklar

npm run tauri build            # Linux: .deb + .rpm + .AppImage
npm run tauri -- build --bundles deb,appimage

npm run android:init           # gen/android üret (tek seferlik)
npm run android:dev            # cihazda dene
npm run android:apk            # .apk üret

npm run icons                  # ikonları yeniden üret (app-icon.png kaynağından)

npm run tauri dev              # geliştirme (masaüstü)
npm run dev                    # yalnızca arayüz (tarayıcı)
```
