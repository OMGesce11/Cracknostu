# Mobil uygulama entegrasyonu

Cracknostu'nun Android/iOS Tauri kabuğu, aynı cihazdaki bir uygulamadan adres açma isteğini URL devriyle alır. Bu bir HTTP sunucusu veya uzaktan erişim API'si değildir; port ve API anahtarı yoktur.

```text
cracknostu-api://open?url=https%3A%2F%2Fexample.com%2F
```

- İstek yalnız `http` veya `https` hedeflerini kabul eder. Adres düzgün URL olarak yüzdelik kodlanmalıdır; `url` parametresi tam bir kez bulunmalıdır.
- Cracknostu adresi kullanıcıya gösterir; yalnız kullanıcı onaylarsa yeni sekme açılır. İptal edilirse hiçbir sekme açılmaz.
- Bu tek yönlü bir istektir: sekme durumu, oturum, çerez veya başka veriler geri dönmez. İşletim sisteminin isteği açabilmesi kullanıcı onayı veya sayfanın yüklenmesi anlamına gelmez.
- Bu özel şemayı başka uygulamalar da kullanabilir ve taklit edebilir. **Gizli bilgi veya kimlik doğrulama verisi göndermeyin.** Hedef adres web sitesine de gider. iOS URL şemaları uygulamanın kimliğini garanti etmez.
- Bu ilk sürüm mobil Tauri içindir; Electron masaüstüne dış API sağlamaz. Telefon arka plandayken işletim sistemi uygulamayı öne getirir; platform kısıtları geçerlidir.

Android için [Kotlin örneği](../examples/mobile-integration/Android.kt), iOS için [Swift örneği](../examples/mobile-integration/iOS.swift). iOS örneği `UIApplication.open` kullanır; `canOpenURL` kontrolü eklerseniz çağıran uygulamanın `Info.plist` dosyasına `LSApplicationQueriesSchemes` içinde `cracknostu-api` ekleyin.

## Android yapı ve deneme

Android projesi mevcut Tauri uygulamasıdır. Rust 1.94+, JDK 17, Android SDK ve NDK kurun; [BUILD.md Android adımlarını](../BUILD.md#2-android-apk-linuxtan) izleyin:

```sh
npm ci
npm run android:init
npm run android:apk
adb shell am start -a android.intent.action.VIEW -d 'cracknostu-api://open?url=https%3A%2F%2Fexample.com%2F' com.cracknostu.browser
```

Kurulu APK için cihazda adresi onaylayın; uygulama kapalıyken ve açıkken ayrı ayrı sınayın. Mevcut mobil iframe mimarisinde bazı siteler çerçeve kısıtları nedeniyle açılmaz.

## iOS IPA üretimi

Bir Mac, uyumlu Xcode, Xcode komut satırı araçları, Rust 1.94+ ve Apple geliştirme/imzalama yapılandırması gerekir. Bu Linux çalışma alanında iOS derlenemez veya imzalı IPA üretilemez.

```sh
xcode-select --install
rustup target add aarch64-apple-ios aarch64-apple-ios-sim
npm ci
npm run ios:init
npm run ios:dev
# Apple hesabı, benzersiz bundle identifier ve signing team yapılandırıldıktan sonra:
export APPLE_DEVELOPMENT_TEAM=YOUR_TEAM_ID
npm run ios:build
```

Gerçek cihaz veya TestFlight dağıtımı için Apple Developer hesabınızla bir imzalama sertifikası, uygun provisioning profile, benzersiz bundle identifier ve yetkili cihaz/TestFlight dağıtımı gerekir. Komutun IPA üretip üretmediği Xcode ve imzalama yapılandırmasına bağlıdır; Xcode Organizer'da arşivi uygun dağıtım yöntemiyle dışa aktarın. Özel URL şeması başka bir uygulama tarafından da kaydedilebileceğinden hassas veri taşımamalıdır. Android ve iOS kodları ve IPA burada gerçek cihazda doğrulanmadı.

### GitHub Actions ile isteğe bağlı IPA

`iOS IPA (manual)` iş akışı yalnız elle çalıştırılır; PR üzerinde imza sırlarını kullanmaz. Depo yöneticisi `APPLE_DEVELOPMENT_TEAM`, `APPLE_CERTIFICATE_BASE64` (P12), `APPLE_CERTIFICATE_PASSWORD` ve `APPLE_PROVISIONING_PROFILE_BASE64` değerlerini GitHub Actions repository secrets olarak yapılandırır. Bunları sohbet üzerinden paylaşmayın. Workflow çalıştırılırken profil ile eşleşen bundle identifier ve export yöntemi seçilir. Başarılıysa `Cracknostu-iOS-IPA` artifact oluşur. Apple imzası, yetkilendirme ve profil geçerliliği yayıncının hesabına bağlıdır; bu iş akışı bu ortamda çalıştırılmamıştır.
