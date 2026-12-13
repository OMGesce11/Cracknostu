# Mağaza gönderimi — 5 dakikalık kontrol listesi

Bu depo üç mağaza için de gerekli dosyaları üretir. Aşağıdaki adımlar **tek bir
sürüm** içindir; sürüm numarası `package.json` ve `tauri.conf.json` içinde aynı
olmalıdır.

> **İmza notu:** Hiçbir mağaza imzasız paket kabul etmez. Windows için
> `WINDOWS_CERTIFICATE_BASE64` + `WINDOWS_CERTIFICATE_PASSWORD`, Android için
> `ANDROID_KEYSTORE_*` sırları GitHub Actions'a eklenmelidir. Sırlar depoya
> yazılmaz.

## 1. Microsoft Store — `.msix` (Windows)

1. GitHub Actions → **Paketler** → `main` dalına push veya *Run workflow*.
2. `Windows (.msi + .exe + .msix)` işi şu dosyaları üretir:
   - `Cracknostu-1.0.0-setup.exe` (NSIS)
   - `Cracknostu-1.0.0.msi` (WiX)
   - `Cracknostu-1.0.0-x64.msix` (`scripts/build-msix.ps1`)
3. Partner Center → **Apps and features** → yeni uygulama → **Packages** →
   `.msix` dosyasını yükle. Paket kimliği `OMGesce11.Cracknostu`, yayıncı
   `CN=OMGesce11` olarak manifestte sabittir.
4. Mağaza listesi için: `fastlane/metadata/android` değil, Partner Center'ın
   kendi formunu kullanın; Türkçe/İngilizce metinler `STORE_SUBMISSION.md`
   sonundaki ortak metinlerden kopyalanabilir.
5. **Submit** → sertifika incelemesi. `.msix` imzalı değilse önce
   `signtool sign /fd SHA256 /a /f cert.pfx /p ...` çalıştırın.

## 2. Google Play — Android `.apk` / `.aab`

1. Actions → **Paketler** → Android işi evrensel `.apk` üretir.
2. Play Console → **Testing → Internal testing** → *Create new release*.
3. `fastlane/metadata/android/tr-TR` ve `en-US` altındaki dosyalar doğrudan
   kullanılabilir:
   - `title.txt` (başlık)
   - `short_description.txt` (kısa özet)
   - `full_description.txt` (tam açıklama)
   - `changelogs/1.txt` (sürüm notu)
4. İsterseniz Fastlane ile tek komut:
   ```bash
   fastlane supply --apk Cracknostu.apk --track internal \
     --metadata_path fastlane/metadata/android
   ```
5. **Rollout** → inceleme. Play, hedef API ve veri güvenliği formunu ister;
   uygulama reklam/analitik SDK'sı içermez.

## 3. Flathub — Linux

1. `packaging/flathub/` altındaki üç dosya hazırdır:
   - `com.omgesce11.Cracknostu.yml`
   - `com.omgesce11.Cracknostu.metainfo.xml`
   - `com.omgesce11.Cracknostu.desktop`
2. Yerelde doğrulayın:
   ```bash
   flatpak-builder --force-clean --user --install build \
     packaging/flathub/com.omgesce11.Cracknostu.yml
   flatpak run com.omgesce11.Cracknostu
   ```
3. Flathub'a göndermek için kendi deponuza
   [flathub/flathub](https://github.com/flathub/flathub) `new-pr` dalından PR
   açın; manifest + metainfo + desktop dosyalarını ekleyin.
4. Flathub çevrimdışı derleme ister; `packaging/flathub/node-sources.json`
   `flatpak-node-generator npm package-lock.json` ile üretildi ve manifestin
   `sources` listesine eklendi. Electron ikilisi
   `electron-v45.7.0-linux-x64.zip` olarak sabit sha256 ile tanımlıdır.
   `package-lock.json` değişince bu dosyayı yeniden üretin.
5. **Build** → Flathub botu manifesti doğrular. İnceleme sonrası uygulama
   `flatpak install flathub com.omgesce11.Cracknostu` ile kurulur.

## Ortak mağaza metni

**Kısa özet:** Hesapsız, reklamsız ve gizlilik odaklı Chromium tarayıcısı.

**Tam açıklama:** Cracknostu; hesap açmadan, bulut takibi olmadan çalışan
gizlilik odaklı bir tarayıcıdır. Gerçek Chrome uzantıları, çevrimdışı şifreli
site kasası, sınırsız bölünmüş ekran, P2P dosya aktarımı, ortak tarayıcı odası,
tek düğmeyle Tor (kill-switch'li), 25 dil ve gerçek sekme RAM ölçümü sunar.

**Kategoriler:** Utilities / Productivity / Web Browser
**Lisans:** MIT · **Gizlilik:** Takip yok, analitik yok, reklam yok.
**Destek:** https://github.com/OMGesce11/Cracknostu/issues

## Sürüm kontrolü

| Dosya | Güncellenecek alan |
| --- | --- |
| `package.json` | `version` |
| `src-tauri/tauri.conf.json` | `version` |
| `packaging/msix/AppxManifest.xml` | `Version` (script `package.json`'dan üretir) |
| `fastlane/.../changelogs/<versionCode>.txt` | sürüm notu |
| `site/index.html` | `?v=` önbellek sürümü |
