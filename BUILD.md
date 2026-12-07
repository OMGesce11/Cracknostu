# Cracknostu — kurulum paketleri (Windows + Android)

Bu dosya, projeyi sıfırdan derleyip **Windows kurulum dosyaları** (`.msi` / `-setup.exe`)
ve **Android `.apk`** üretmenin tamamını adım adım anlatır. Komutlar olduğu gibi
kopyala-yapıştır yapılabilir.

- Sürüm: **1.0.0**
- Uygulama kimliği (paket adı): `com.cracknostu.browser`
- Teknoloji: Tauri v2 · Rust · React + Vite · Tailwind v4
- İkonlar: `src-tauri/icons/` (Windows `.ico` + Mağaza boyutları, Android mipmap'leri,
  macOS `.icns`) — hepsi `src-tauri/icons/app-icon.png` (1024×1024, korsan logosu)
  kaynağından üretilir.

---

## 0. Projeyi alma

### A) GitHub'dan klonla (önerilen)

```bash
git clone https://github.com/OMGesce11/Cracknostu.git
cd Cracknostu
```

Dallar: `main` ana daldır. Bu çalışma `arena/f99ce913-cracknostu` dalında:

```bash
git checkout arena/f99ce913-cracknostu   # yalnızca dal henüz main'e birleşmediyse
```

### B) GitHub arayüzünden ZIP

Depo sayfası → **Code → Download ZIP** → arşivi aç → klasöre gir.

### C) Yerel bir kopyadan ZIP üretmek

```bash
git archive --format=zip -o Cracknostu-1.0.0.zip HEAD
```

> `node_modules`, `dist`, `src-tauri/target` ve `src-tauri/gen` arşive girmez;
> bunlar ilk derlemede yeniden üretilir. Bu bilinçli bir tercihtir (depo temiz kalır).

### D) Başka bir bilgisayara taşımak

```bash
# taşıyan makinede
git clone https://github.com/OMGesce11/Cracknostu.git
cd Cracknostu && npm install

# USB ile taşırken internet yoksa: node_modules ve Cargo önbelleğini birlikte kopyala
#   ~/.cargo/registry      (Rust crate önbelleği, Windows'ta %USERPROFILE%\.cargo\registry)
#   node_modules/
```

İlk `npm install` ve ilk `cargo build` internet ister (npm kaydı ve crates.io).
Sonraki derlemeler önbellekten çevrimdışı çalışır.

---

## 1. Windows: `.msi` + `-setup.exe`

### 1.1 Ön koşullar (tek seferlik)

| Araç | Kurulum | Doğrulama |
| --- | --- | --- |
| Node.js 20+ (LTS) | <https://nodejs.org> veya `winget install OpenJS.NodeJS.LTS` | `node -v` |
| Rust (MSVC) | `winget install Rustlang.Rustup` — ardından `rustup default stable-msvc` | `rustc -V` |
| Visual Studio Build Tools 2022 | `winget install Microsoft.VisualStudio.2022.BuildTools` → kurulumda **“Desktop development with C++”** işaretle (MSVC + Windows 10/11 SDK) | — |
| WebView2 Runtime | Windows 10/11'de genelde hazır; değilse `winget install Microsoft.EdgeWebView2Runtime` | — |

PowerShell'de tek blok hâlinde:

```powershell
winget install OpenJS.NodeJS.LTS
winget install Rustlang.Rustup
winget install Microsoft.VisualStudio.2022.BuildTools
winget install Microsoft.EdgeWebView2Runtime
# Yeni bir PowerShell penceresi aç, sonra:
rustup default stable-msvc
rustup target add x86_64-pc-windows-msvc
```

> **`link.exe not found` / `error: linker `link.exe` not found`** alırsan Visual Studio
> Build Tools C++ iş yükü kurulmamıştır. Kurulumu “C++ ile masaüstü geliştirme”
> seçeneğiyle tekrar çalıştır.

### 1.2 Derleme

```powershell
cd Cracknostu
npm install
npm run tauri build
```

İlk derleme 5–15 dakika sürer (Rust bağımlılıkları derlenir). Sonrakiler hızlıdır.

### 1.3 Çıktılar

| Dosya | Yol |
| --- | --- |
| Kurulum paketi (MSI) | `src-tauri\target\release\bundle\msi\Cracknostu_1.0.0_x64_en-US.msi` |
| Kurulum paketi (NSIS `.exe`) | `src-tauri\target\release\bundle\nsis\Cracknostu_1.0.0_x64-setup.exe` |
| Tek çalıştırılabilir dosya | `src-tauri\target\release\cracknostu.exe` (yanında `WebView2Loader.dll` gerekmez) |

MSI, Windows Installer (WiX) kullanır; CLI gerekli araçları ilk derlemede indirir.
NSIS paketi **Türkçe/İngilizce** kurulum dili seçeneği sunar ve yönetici izni
istemez (`installMode: currentUser`). Ayrıntı: `src-tauri/tauri.conf.json → bundle`.

### 1.4 Kurma / çalıştırma

```powershell
# doğrudan çalıştır
.\src-tauri\target\release\cracknostu.exe

# sessiz kurulum (MSI)
msiexec /i .\src-tauri\target\release\bundle\msi\Cracknostu_1.0.0_x64_en-US.msi

# sessiz kurulum (NSIS)
.\src-tauri\target\release\bundle\nsis\Cracknostu_1.0.0_x64-setup.exe /S
```

> İmzasız çalıştırılabilir dosyalarda Windows SmartScreen “bilinmeyen yayıncı”
> uyarısı verir: **More info → Run anyway**. Kod imzalama sertifikan varsa
> `bundle.windows.certificateThumbprint` + `digestAlgorithm` alanlarını
> `tauri.conf.json` içine ekleyerek imzalayabilirsin.

### 1.5 Geliştirme modu

```powershell
npm run tauri dev
```

---

## 2. Android: `.apk`

### 2.1 Ön koşullar (tek seferlik)

1. **JDK 17 veya 21 (LTS)**

   ```powershell
   winget install EclipseAdoptium.Temurin.17.JDK
   setx JAVA_HOME "C:\Program Files\Eclipse Adoptium\jdk-17.0.13.11-hotspot"
   ```

   (`JAVA_HOME` yolunu kendi kurulum sürümüne göre düzelt; `java -version` ile doğrula.)

2. **Android Studio** → SDK Manager'dan:
   - *SDK Platforms*: **Android 15 (API 35)** ve **Android 14 (API 34)**
   - *SDK Tools*: **Android SDK Build-Tools**, **Android SDK Platform-Tools**,
     **NDK (Side by side)** — önerilen: **NDK 27.x**
   - *SDK Tools*: **Android SDK Command-line Tools**

3. **Ortam değişkenleri** (PowerShell, kalıcı):

   ```powershell
   setx ANDROID_HOME "$env:LOCALAPPDATA\Android\Sdk"
   setx NDK_HOME "$env:LOCALAPPDATA\Android\Sdk\ndk\27.2.12479018"
   setx PATH "$env:PATH;$env:LOCALAPPDATA\Android\Sdk\platform-tools"
   ```

   > `NDK_HOME` altındaki klasör adını `dir %LOCALAPPDATA%\Android\Sdk\ndk` ile
   > kontrol et ve komutu gerçek sürümle çalıştır.

4. **Rust mobil hedefleri**

   ```powershell
   rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
   ```

5. **Değişikliklerin geçerli olması için** terminali kapat-aç, sonra doğrula:

   ```powershell
   java -version
   echo $env:ANDROID_HOME
   echo $env:NDK_HOME
   rustup target list --installed
   ```

### 2.2 Android projesini üret (tek seferlik)

```powershell
cd Cracknostu
npm install
npm run android:init
```

Bu komut `src-tauri/gen/android/` klasörünü oluşturur (Gradle projesi).
Paket adı `com.cracknostu.browser`, uygulama adı **Cracknostu**, ikonlar
`src-tauri/icons/android/**` üzerinden mipmap'lere kopyalanır.

> `src-tauri/gen/android` **git'e eklenmez** (üretilen dosyalardır). Silinirse
> `npm run android:init` ile yeniden oluşturulur.

İkonları yeniden üretmek gerekirse (ör. logoyu değiştirdikten sonra):

```bash
npm run icons      # tauri icon + Android adaptive ikon zemini (#0B2033)
```

### 2.3 Cihazda çalıştırma

```powershell
# Telefonda: Ayarlar → Geliştirici seçenekleri → USB hata ayıklama açık,
# USB ile bağla, telefonda "Bu bilgisayara izin ver"i onayla.
adb devices            # cihaz listelenmeli
npm run android:dev    # geliştirme derlemesi cihaza kurulur ve açılır
```

Emülatör için: Android Studio → Device Manager → cihaz oluştur → aynı komut.

### 2.4 APK üret

```powershell
npm run android:apk            # tüm mimariler için tek "universal" APK
# veya tek mimari (daha küçük dosya, çoğu telefon arm64):
npm run tauri -- android build --apk --target aarch64
```

Çıktı:

```
src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk
src-tauri/gen/android/app/build/outputs/apk/aarch64/release/app-aarch64-release.apk   # --target aarch64
```

Play Store için `.aab`:

```powershell
npm run tauri -- android build --aab
# → src-tauri/gen/android/app/build/outputs/bundle/universalRelease/app-universal-release.aab
```

### 2.5 İmzalama (yalnızca sürüm APK'sı için)

Tauri, `keystore.properties` yoksa **debug anahtarıyla** imzalar; bu APK telefona
kurulabilir ama Play Store'a yüklenemez. Kendi anahtarınla imzalamak için:

```powershell
keytool -genkey -v -keystore $env:USERPROFILE\cracknostu.keystore `
  -alias cracknostu -keyalg RSA -keysize 2048 -validity 10000
```

`src-tauri/gen/android/keystore.properties` dosyasını oluştur:

```properties
password=ANAHTAR_SIFREN
keyAlias=cracknostu
storeFile=C:/Users/KULLANICI_ADI/cracknostu.keystore
```

Ardından `src-tauri/gen/android/app/build.gradle.kts` içindeki `android { ... }`
bloğunun başına imzalama tanımını ekle (dosyada `java.util.Properties` import'u
zaten var, tekrar ekleme):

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

### 2.6 Telefona kurma

```powershell
adb install -r .\src-tauri\gen\android\app\build\outputs\apk\universal\release\app-universal-release.apk
```

veya APK'yı telefona kopyalayıp dosya yöneticisinden aç (“Bilinmeyen kaynaklara
izin ver” onayı gerekebilir).

### 2.7 Sürüm numarası

`src-tauri/tauri.conf.json`:

```json
"version": "1.0.0",
"bundle": { "android": { "minSdkVersion": 24, "versionCode": 1 } }
```

Her yeni APK'da `versionCode`'u artır (Play Store zorunlu kılar); `autoIncrementVersionCode: true`
yaparak bunu otomatikleştirebilirsin.

---

## 3. Doğrulama (isteğe bağlı ama önerilir)

```bash
npm run test:logic     # panel geometrisi + canlı tema (13 kontrol)
npm run test:pdf       # PDF üreteci + font alt kümesi (6 kontrol)
npx tsc -p tsconfig.json --noEmit
npm run build          # arayüz üretim derlemesi
```

Hepsi hatasız geçmelidir; `npm test` ikisini birlikte çalıştırır.

---

## 4. Platform farkları (önemli)

| Özellik | Windows / macOS / Linux | Android |
| --- | --- | --- |
| Sekmeler | Her sekme ayrı alt webview | Arayüz içinde çerçeve (iframe) |
| Bölünmüş ekran / ızgara | Var | Arayüzde var (iframe) |
| "Yeni pencerede aç" | Var | Yok (sekme aynı pencerede kalır) |
| Gizlilik kalkanı sayaçları | Var | Yok (sayfa eval'i yok) |
| Element Zapper | Var | Yok (düğme gizlenir) |
| Çevrimdışı kasa | Var | Yok (sekme webview'ü gerekir) |
| Temiz PDF | Var | Yok (çerçeve içeriğine erişilemez) |
| Adres kopyalama | Menüde yok (yer imi yok) | Menüde var |
| Canlı tema / yerleşim | Var | Var |

**Neden?** Tauri'nin çoklu webview API'si (`Window::add_child`) yalnızca masaüstünde
derlenir. Bu yüzden Android sürümü tek webview kullanır ve sayfa içeriği arayüzün
içindeki bir çerçevede gösterilir (`src/lib/platform.ts`, `src/components/WebStage.tsx`).
Çerçevelemeye izin vermeyen siteler (`X-Frame-Options: DENY`) boş görünebilir;
bu siteleri telefonda sistem tarayıcısında açman gerekir.

Sayfa çerçevede (farklı kaynak) durduğu için uygulama, sayfanın DOM'una erişemez:
bu yüzden zapper, kalkan sayaçları, kasa yakalama ve temiz PDF mobilde çalışmaz ve
arayüzde gizlenir. Gerçek sayfa motoru (çoklu webview) masaüstü sürümündedir.

---

## 5. Sık karşılaşılan hatalar

| Belirti | Çözüm |
| --- | --- |
| `'cargo' is not recognized` | `rustup default stable-msvc` + yeni terminal |
| `link.exe not found` | VS Build Tools → “Desktop development with C++” iş yükünü kur |
| `failed to bundle project: MSI` | WiX indirilemedi; interneti kontrol et veya `npm run tauri build -- --bundles nsis` |
| `ANDROID_HOME is not set` | Ortam değişkenini ayarla, terminali yeniden aç |
| `NDK not found` / `no such file: …/ndk/…` | `NDK_HOME` yolunu gerçek sürüm klasörüne göre düzelt |
| `Unsupported class file major version` | Gradle'ın desteklemediği JDK; JDK 17/21 kullan, `JAVA_HOME`'u ayarla |
| `ring`/`cc` derleme hatası (Android) | NDK kurulu ve `NDK_HOME` doğru olmalı; `cargo clean` sonra tekrar dene |
| `adb: no devices` | USB hata ayıklama + “Bu bilgisayara izin ver” onayı; `adb kill-server && adb devices` |
| Uygulama açılışta boş ekran | `npm run build` önce çalışmalı; `frontendDist` (`../dist`) dolu mu? |
| Türkçe karakterler bozuk | Depo UTF-8'dir; PowerShell'de `chcp 65001` kullan |
| Android ikonu beyaz kare | `npm run icons` çalıştır (zemini marka lacivertine sabitler) |

---

## 6. Hızlı referans

```bash
# tek seferlik hazırlık
npm install

# Windows paketleri
npm run tauri build

# Android
npm run android:init          # gen/android üret
npm run android:dev           # cihazda dene
npm run android:apk           # .apk üret

# geliştirme
npm run dev                   # yalnızca arayüz (tarayıcı)
npm run tauri dev             # masaüstü uygulaması
```
