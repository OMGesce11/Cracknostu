/**
 * Cracknostu site i18n — 25 dil, sıfır bağımlılık.
 *
 * `data-i18n` metin, `data-i18n-placeholder`, `data-i18n-aria`,
 * `data-i18n-title` ve `data-i18n-html` özniteliklerini çevirir.
 * Seçim `cracknostu.site.language.v1` ile cihazda saklanır.
 */
(() => {
  "use strict";
  const DICTS = {"common.cancel":"Cancel","common.close":"Close","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"Save","common.search":"Search","common.settings":"Settings","language.auto":"Automatic (device language)","language.button":"🌐 25 languages","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"Search languages…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"Create identity","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"Account","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"Ready?","site.cta.lead":"No cloud tracking, no central server; designed for you to stay private and roam freely.","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"Detecting your device…","site.downloadFor":"Download for Windows (.exe)","site.downloaded":"Downloads","site.feature.cipher":"Device-Bound Secret Language Encryption","site.feature.cobrowse":"Shared Browser Room & Encrypted Voice Chat","site.feature.extensions":"Real Chrome Extensions & 236 Personalization Options","site.feature.p2p":"Friends & Direct P2P File Transfer","site.feature.ram":"Live RAM Mode & Tab Management","site.feature.split":"Unlimited Split Screen & Flexible Layout","site.feature.studio":"Unlimited Personalization & Live Web Studio","site.feature.tor":"Enter the Tor Network with One Button","site.feature.vault":"Offline Site Vault","site.feature.youtube":"One-Click Download Inside the Player","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"Not just a browser — your own space.","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — A private, calm and boundless browsing experience.","site.githubLive":"GitHub · live","site.hero.lead":"No cloud tracking, no central server; designed for you to stay private and roam freely.","site.hero.title":"Cracknostu — You should be private.","site.nav.account":"Account","site.nav.download":"Download","site.nav.features":"Features","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"Rainy Pavilion","site.scene.snow":"Snowy Room","site.scene.sunset":"Sunset","site.session.cta":"Create my account","site.session.eyebrow":"Serverless identity","site.session.note":"Key generated on device · no server record","site.session.title":"No email, no account: an identity born only on your device","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"Your device"};
  const TR = {"common.cancel":"Vazgeç","common.close":"Kapat","common.delete":"Sil","common.done":"Bitti","common.loading":"Yükleniyor…","common.save":"Kaydet","common.search":"Ara","common.settings":"Ayarlar","language.auto":"Cihaz diline göre otomatik","language.button":"🌐 25 Dil","language.current":"Arayüz dili","language.empty":"Dil bulunamadı","language.rtlNote":"Bu dil sağdan sola yazılır","language.search":"Dil ara…","site.account.appOnly":"Uygulamada çalışan özellikler","site.account.copyCode":"Kodu kopyala","site.account.copyRecovery":"Kurtarmayı kopyala","site.account.create":"Kimlik oluştur","site.account.displayName":"Görünen ad","site.account.download":".crk indir","site.account.footer":"Anahtar çifti cihazında üretilir; özel anahtar hiçbir sunucuya gönderilmez, tarayıcı depolamasında kalır.","site.account.identity":"Kimlik","site.account.import":"İçe aktar","site.account.importIdentity":"Kimliği içe aktar","site.account.lead":"E-posta yok, şifre yok. Cihazında bir anahtar çifti üretilir; seni CRK-XXXX-XXXX koduyla tanıtır. Aynı kimlik uygulamada da geçerlidir.","site.account.noIdentity":"Henüz kimlik yok. Bir görünen ad seç ve kimliğini oluştur; anahtar yalnızca bu cihazda kalır.","site.account.title":"Hesap","site.counter.lastKnown":"GitHub · son bilinen","site.counter.loading":"GitHub · yükleniyor","site.counter.offline":"GitHub · çevrimdışı","site.cta.eyebrow":"Hazırsan","site.cta.lead":"Bulut takibi yok, merkezi sunucu yok; gizli kalman ve özgürce gezmen için tasarlandı.","site.cta.line1":"Senin özgürlüğün çok önemli.","site.cta.line2":"Senin mutlu olman çok değerli.","site.cta.line3":"Sınırlarla uğraşma; sınır istemiyorsan burası senin evin gibi hisset.","site.detect":"Cihazın algılanıyor…","site.downloadFor":"Windows için indir (.exe)","site.downloaded":"Kez İndirildi","site.feature.cipher":"Cihaza Özgü Gizli Dil Şifrelemesi","site.feature.cobrowse":"Ortak Tarayıcı Odası & Şifreli Sesli Sohbet","site.feature.extensions":"Gerçek Chrome Uzantıları & 236 Kişiselleştirme Seçeneği","site.feature.p2p":"Arkadaşlarım & Doğrudan P2P Dosya Gönderimi","site.feature.ram":"Sekmenin Gerçek Yükünü Gör, Pencereye Ayır","site.feature.split":"Sınırsız Bölünmüş Ekran ve Esnek Düzen","site.feature.studio":"Sınırsız Kişiselleştirme ve Canlı Web Stüdyosu","site.feature.tor":"Tek Düğmeyle Tor Ağına Gir","site.feature.vault":"İnternetsiz Site Kasası (Offline Vault)","site.feature.youtube":"Oynatıcının İçinden Tek Tıkla İndir","site.features.eyebrow":"10 süper güç","site.features.lead":"Cracknostu'nun her parçası tek bir soruyla yazıldı: bu, kullanıcıya ne kazandırıyor? İşte seni bekleyen on güç — canlı web stüdyosu, gerçek Chrome uzantıları, çevrimdışı kasa, bölünmüş ekran, P2P dosya aktarımı, ortak tarayıcı, gizli dil şifrelemesi, oynatıcı içi indirme, Tor ağı ve gerçek sekme RAM ölçümü.","site.features.title":"Tarayıcı değil, senin alanın.","site.footer.openSource":"Açık kaynak · GitHub","site.footer.tagline":"Cracknostu — Gizli, sakin ve sınır tanımayan gezinme deneyimi.","site.githubLive":"GitHub · canlı","site.hero.lead":"Bulut takibi yok, merkezi sunucu yok; gizli kalman ve özgürce gezmen için tasarlandı.","site.hero.title":"Cracknostu — Gizli olmalısın.","site.nav.account":"Hesap","site.nav.download":"İndir","site.nav.features":"Özellikler","site.nav.github":"GitHub","site.nav.menu":"Ana menü","site.platform.android":"Android için indir (.apk)","site.platform.androidReady":"Cihazın: Android · .apk doğrudan indirilebilir","site.platform.detected":"Cihazın: {device} · doğrudan indirme hazır","site.platform.linux":"Linux için indir (.AppImage)","site.platform.mac":"GitHub sürümlerini aç","site.platform.macNote":"Cihazın: macOS · masaüstü paketi Windows ve Linux için yayında","site.platform.unknown":"Tüm sürümleri GitHub'da aç","site.platform.unknownDetect":"Cihazın algılanamadı · tüm paketler aşağıda","site.platform.unknownDevice":"bilinmeyen cihaz","site.scene.rain":"Yağmurlu Çardak","site.scene.snow":"Karlı Oda","site.scene.sunset":"Gün Batımı","site.session.cta":"Hesabımı oluştur","site.session.eyebrow":"Sunucusuz kimlik","site.session.note":"Anahtar cihazda üretilir · sunucuda kayıt yok","site.session.title":"E-posta yok, hesap yok: yalnızca cihazında doğan bir kimlik","site.skip":"İçeriğe geç","site.slogan.controlA":"[kontrol sahibi] olmalısın neden mi","site.slogan.controlB":"çünkü [internet] senin hakkın","site.slogan.freeA":"[özgür] olmalısın neden mi","site.slogan.freeB":"çünkü [özgürlük] senin hakkın","site.slogan.limitlessA":"[sınır tanımaz] olmalısın neden mi","site.slogan.limitlessB":"çünkü [hız] senin hakkın","site.slogan.privateA":"[gizli] olmalısın neden mi","site.slogan.privateB":"çünkü [gizlilik] senin hakkın","site.yourDevice":"Senin cihazın"};
  Object.assign(DICTS, { "site.nav.web": "Open web app", "site.launch.web": "Open in browser, no install", "site.launch.note": "Some sites and desktop features are unavailable in the web version." });
  Object.assign(TR, { "site.nav.web": "Web'de aç", "site.launch.web": "Kurulum yapmadan web'de aç", "site.launch.note": "Web sürümünde bazı siteler ve masaüstü özellikleri kullanılamayabilir." });
  const ALL = {tr: TR, en: DICTS};
  ALL["de"] = {"common.cancel":"Abbrechen","common.close":"Schließen","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"Speichern","common.search":"Suchen","common.settings":"Einstellungen","language.auto":"Automatic (device language)","language.button":"🌐 25 Sprachen","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"Sprache suchen…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"Identität erstellen","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"Konto","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"Bereit?","site.cta.lead":"Keine Cloud-Verfolgung, kein zentraler Server; gemacht, damit du privat bleibst und frei surfen kannst.","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"Gerät wird erkannt…","site.downloadFor":"Für Windows herunterladen (.exe)","site.downloaded":"Downloads","site.feature.cipher":"Gerätegebundene Geheimsprache-Verschlüsselung","site.feature.cobrowse":"Gemeinsamer Browserraum & verschlüsselter Sprachchat","site.feature.extensions":"Echte Chrome-Erweiterungen & 236 Anpassungen","site.feature.p2p":"Freunde & direkte P2P-Dateiübertragung","site.feature.ram":"Live-RAM-Modus & Tab-Verwaltung","site.feature.split":"Unbegrenzter geteilter Bildschirm & flexibles Layout","site.feature.studio":"Grenzenlose Personalisierung & Live-Webstudio","site.feature.tor":"Mit einem Klick ins Tor-Netzwerk","site.feature.vault":"Offline-Website-Tresor","site.feature.youtube":"Ein-Klick-Download im Player","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"Nicht nur ein Browser — dein eigener Raum.","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — Privates, ruhiges und grenzenloses Surfen.","site.githubLive":"GitHub · live","site.hero.lead":"Keine Cloud-Verfolgung, kein zentraler Server; gemacht, damit du privat bleibst und frei surfen kannst.","site.hero.title":"Cracknostu — Du solltest privat sein.","site.nav.account":"Konto","site.nav.download":"Herunterladen","site.nav.features":"Funktionen","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"Regenpavillon","site.scene.snow":"Schneezimmer","site.scene.sunset":"Sonnenuntergang","site.session.cta":"Mein Konto erstellen","site.session.eyebrow":"Serverlose Identität","site.session.note":"Schlüssel auf dem Gerät erzeugt · kein Servereintrag","site.session.title":"Keine E-Mail, kein Konto: eine Identität, die nur auf deinem Gerät entsteht","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"Dein Gerät"};
  ALL["fr"] = {"common.cancel":"Annuler","common.close":"Fermer","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"Enregistrer","common.search":"Rechercher","common.settings":"Paramètres","language.auto":"Automatic (device language)","language.button":"🌐 25 langues","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"Rechercher une langue…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"Créer une identité","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"Compte","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"Prêt ?","site.cta.lead":"Aucun suivi cloud, aucun serveur central ; conçu pour rester privé et naviguer librement.","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"Détection de votre appareil…","site.downloadFor":"Télécharger pour Windows (.exe)","site.downloaded":"Téléchargements","site.feature.cipher":"Chiffrement en langue secrète lié à l’appareil","site.feature.cobrowse":"Salle de navigation partagée et chat vocal chiffré","site.feature.extensions":"Vraies extensions Chrome et 236 options","site.feature.p2p":"Amis et transfert direct de fichiers P2P","site.feature.ram":"Mode RAM en direct et gestion des onglets","site.feature.split":"Écran partagé illimité et disposition flexible","site.feature.studio":"Personnalisation illimitée et studio web en direct","site.feature.tor":"Entrer dans Tor en un clic","site.feature.vault":"Coffre de sites hors ligne","site.feature.youtube":"Téléchargement en un clic dans le lecteur","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"Pas seulement un navigateur — votre espace.","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — Une navigation privée, calme et sans limites.","site.githubLive":"GitHub · live","site.hero.lead":"Aucun suivi cloud, aucun serveur central ; conçu pour rester privé et naviguer librement.","site.hero.title":"Cracknostu — Restez privé.","site.nav.account":"Compte","site.nav.download":"Télécharger","site.nav.features":"Fonctionnalités","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"Pavillon pluvieux","site.scene.snow":"Chambre enneigée","site.scene.sunset":"Coucher de soleil","site.session.cta":"Créer mon compte","site.session.eyebrow":"Identité sans serveur","site.session.note":"Clé générée sur l’appareil · aucun enregistrement serveur","site.session.title":"Sans e-mail ni compte : une identité née uniquement sur votre appareil","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"Votre appareil"};
  ALL["es"] = {"common.cancel":"Cancelar","common.close":"Cerrar","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"Guardar","common.search":"Buscar","common.settings":"Ajustes","language.auto":"Automatic (device language)","language.button":"🌐 25 idiomas","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"Buscar idioma…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"Crear identidad","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"Cuenta","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"¿Listo?","site.cta.lead":"Sin rastreo en la nube ni servidor central; diseñado para que sigas siendo privado y navegues libremente.","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"Detectando tu dispositivo…","site.downloadFor":"Descargar para Windows (.exe)","site.downloaded":"Descargas","site.feature.cipher":"Cifrado en idioma secreto vinculado al dispositivo","site.feature.cobrowse":"Sala de navegación compartida y chat de voz cifrado","site.feature.extensions":"Extensiones reales de Chrome y 236 ajustes","site.feature.p2p":"Amigos y transferencia directa de archivos P2P","site.feature.ram":"Modo RAM en vivo y gestión de pestañas","site.feature.split":"Pantalla dividida ilimitada y diseño flexible","site.feature.studio":"Personalización ilimitada y estudio web en vivo","site.feature.tor":"Entra en la red Tor con un botón","site.feature.vault":"Caja fuerte de sitios sin conexión","site.feature.youtube":"Descarga con un clic dentro del reproductor","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"No solo un navegador: tu propio espacio.","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — Una experiencia de navegación privada, tranquila y sin límites.","site.githubLive":"GitHub · live","site.hero.lead":"Sin rastreo en la nube ni servidor central; diseñado para que sigas siendo privado y navegues libremente.","site.hero.title":"Cracknostu — Deberías ser privado.","site.nav.account":"Cuenta","site.nav.download":"Descargar","site.nav.features":"Funciones","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"Pabellón lluvioso","site.scene.snow":"Habitación nevada","site.scene.sunset":"Atardecer","site.session.cta":"Crear mi cuenta","site.session.eyebrow":"Identidad sin servidor","site.session.note":"Clave generada en el dispositivo · sin registro en servidor","site.session.title":"Sin correo ni cuenta: una identidad que nace solo en tu dispositivo","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"Tu dispositivo"};
  ALL["ru"] = {"common.cancel":"Отмена","common.close":"Закрыть","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"Сохранить","common.search":"Поиск","common.settings":"Настройки","language.auto":"Automatic (device language)","language.button":"🌐 25 языков","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"Поиск языка…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"Создать идентичность","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"Аккаунт","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"Готовы?","site.cta.lead":"Без облачной слежки и центрального сервера; создан, чтобы вы оставались приватными и свободно путешествовали по сети.","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"Определяем ваше устройство…","site.downloadFor":"Скачать для Windows (.exe)","site.downloaded":"Загрузок","site.feature.cipher":"Шифрование тайным языком, привязанным к устройству","site.feature.cobrowse":"Совместная комната и зашифрованный голосовой чат","site.feature.extensions":"Настоящие расширения Chrome и 236 настроек","site.feature.p2p":"Друзья и прямая P2P-передача файлов","site.feature.ram":"Живой режим RAM и управление вкладками","site.feature.split":"Неограниченный разделённый экран и гибкий макет","site.feature.studio":"Безграничная персонализация и живая веб-студия","site.feature.tor":"Вход в сеть Tor одной кнопкой","site.feature.vault":"Офлайн-хранилище сайтов","site.feature.youtube":"Скачивание в один клик из плеера","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"Не просто браузер — ваше пространство.","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — Приватный, спокойный и безграничный браузинг.","site.githubLive":"GitHub · live","site.hero.lead":"Без облачной слежки и центрального сервера; создан, чтобы вы оставались приватными и свободно путешествовали по сети.","site.hero.title":"Cracknostu — Оставайтесь приватными.","site.nav.account":"Аккаунт","site.nav.download":"Скачать","site.nav.features":"Возможности","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"Дождливая беседка","site.scene.snow":"Снежная комната","site.scene.sunset":"Закат","site.session.cta":"Создать аккаунт","site.session.eyebrow":"Идентичность без сервера","site.session.note":"Ключ создаётся на устройстве · записи на сервере нет","site.session.title":"Без почты и аккаунта: идентичность рождается только на вашем устройстве","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"Ваше устройство"};
  ALL["ar"] = {"common.cancel":"إلغاء","common.close":"إغلاق","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"حفظ","common.search":"بحث","common.settings":"الإعدادات","language.auto":"Automatic (device language)","language.button":"🌐 25 لغة","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"ابحث عن لغة…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"إنشاء هوية","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"الحساب","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"هل أنت مستعد؟","site.cta.lead":"لا تتبع سحابي ولا خادم مركزي؛ مصمم لتبقى خاصًا وتتجول بحرية.","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"جارٍ التعرف على جهازك…","site.downloadFor":"تنزيل لويندوز (.exe)","site.downloaded":"مرات التنزيل","site.feature.cipher":"تشفير بلغة سرية مرتبطة بالجهاز","site.feature.cobrowse":"غرفة تصفح مشتركة ودردشة صوتية مشفرة","site.feature.extensions":"إضافات Chrome حقيقية و236 خيارًا","site.feature.p2p":"الأصدقاء ونقل الملفات المباشر P2P","site.feature.ram":"وضع RAM المباشر وإدارة التبويبات","site.feature.split":"شاشة مقسمة بلا حدود وتخطيط مرن","site.feature.studio":"تخصيص غير محدود واستوديو ويب مباشر","site.feature.tor":"ادخل شبكة Tor بزر واحد","site.feature.vault":"خزنة مواقع دون اتصال","site.feature.youtube":"تنزيل بنقرة واحدة داخل المشغل","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"ليس مجرد متصفح — إنه مساحتك.","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — تجربة تصفح خاصة وهادئة وبلا حدود.","site.githubLive":"GitHub · live","site.hero.lead":"لا تتبع سحابي ولا خادم مركزي؛ مصمم لتبقى خاصًا وتتجول بحرية.","site.hero.title":"Cracknostu — ابقَ خاصًا.","site.nav.account":"الحساب","site.nav.download":"تنزيل","site.nav.features":"الميزات","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"جناح المطر","site.scene.snow":"غرفة ثلجية","site.scene.sunset":"الغروب","site.session.cta":"أنشئ حسابي","site.session.eyebrow":"هوية بلا خادم","site.session.note":"المفتاح يُنشأ على الجهاز · لا سجل على الخادم","site.session.title":"لا بريد ولا حساب: هوية تولد على جهازك وحده","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"جهازك"};
  ALL["ja"] = {"common.cancel":"キャンセル","common.close":"閉じる","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"保存","common.search":"検索","common.settings":"設定","language.auto":"Automatic (device language)","language.button":"🌐 25 言語","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"言語を検索…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"IDを作成","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"アカウント","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"準備はいい？","site.cta.lead":"クラウド追跡も中央サーバーもなし。プライベートを保ち、自由に巡るために設計されています。","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"デバイスを検出中…","site.downloadFor":"Windows 版をダウンロード（.exe）","site.downloaded":"ダウンロード数","site.feature.cipher":"端末に紐づく秘密言語暗号化","site.feature.cobrowse":"共有ブラウザルームと暗号化音声チャット","site.feature.extensions":"本物のChrome拡張機能と236の設定","site.feature.p2p":"友達と直接P2Pファイル転送","site.feature.ram":"ライブRAMモードとタブ管理","site.feature.split":"無制限の分割画面と柔軟なレイアウト","site.feature.studio":"無限のカスタマイズとライブWebスタジオ","site.feature.tor":"ワンボタンでTorネットワークへ","site.feature.vault":"オフラインサイト保管庫","site.feature.youtube":"プレーヤー内でワンクリックダウンロード","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"単なるブラウザではなく、あなたの空間。","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — プライベートで静か、境界のないブラウジング。","site.githubLive":"GitHub · live","site.hero.lead":"クラウド追跡も中央サーバーもなし。プライベートを保ち、自由に巡るために設計されています。","site.hero.title":"Cracknostu — プライベートであれ。","site.nav.account":"アカウント","site.nav.download":"ダウンロード","site.nav.features":"機能","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"雨のあずまや","site.scene.snow":"雪の部屋","site.scene.sunset":"夕焼け","site.session.cta":"アカウントを作成","site.session.eyebrow":"サーバーレスID","site.session.note":"鍵は端末で生成 · サーバー記録なし","site.session.title":"メールもアカウントも不要。あなたの端末だけで生まれるID","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"あなたのデバイス"};
  ALL["ko"] = {"common.cancel":"취소","common.close":"닫기","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"저장","common.search":"검색","common.settings":"설정","language.auto":"Automatic (device language)","language.button":"🌐 25개 언어","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"언어 검색…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"신원 만들기","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"계정","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"준비됐나요?","site.cta.lead":"클라우드 추적도 중앙 서버도 없습니다. 비공개를 지키고 자유롭게 누리도록 설계되었습니다.","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"기기를 감지하는 중…","site.downloadFor":"Windows용 다운로드(.exe)","site.downloaded":"다운로드","site.feature.cipher":"기기에 묶인 비밀 언어 암호화","site.feature.cobrowse":"공유 브라우저 룸과 암호화 음성 채팅","site.feature.extensions":"진짜 Chrome 확장 프로그램과 236개 설정","site.feature.p2p":"친구와 직접 P2P 파일 전송","site.feature.ram":"라이브 RAM 모드와 탭 관리","site.feature.split":"무제한 분할 화면과 유연한 레이아웃","site.feature.studio":"무한한 개인화와 라이브 웹 스튜디오","site.feature.tor":"버튼 하나로 Tor 네트워크 입장","site.feature.vault":"오프라인 사이트 금고","site.feature.youtube":"플레이어 안에서 원클릭 다운로드","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"단순한 브라우저가 아닌 당신의 공간.","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — 비공개하고 조용하며 경계 없는 브라우징.","site.githubLive":"GitHub · live","site.hero.lead":"클라우드 추적도 중앙 서버도 없습니다. 비공개를 지키고 자유롭게 누리도록 설계되었습니다.","site.hero.title":"Cracknostu — 비공개로 지내세요.","site.nav.account":"계정","site.nav.download":"다운로드","site.nav.features":"기능","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"비 오는 정자","site.scene.snow":"눈 내리는 방","site.scene.sunset":"노을","site.session.cta":"내 계정 만들기","site.session.eyebrow":"서버 없는 신원","site.session.note":"키는 기기에서 생성 · 서버 기록 없음","site.session.title":"이메일도 계정도 없이, 오직 내 기기에서 태어나는 신원","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"내 기기"};
  ALL["zh"] = {"common.cancel":"取消","common.close":"关闭","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"保存","common.search":"搜索","common.settings":"设置","language.auto":"Automatic (device language)","language.button":"🌐 25 种语言","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"搜索语言…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"创建身份","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"账户","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"准备好了吗？","site.cta.lead":"没有云端追踪，没有中心服务器；旨在让你保持私密并自由浏览。","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"正在检测你的设备…","site.downloadFor":"下载 Windows 版（.exe）","site.downloaded":"下载次数","site.feature.cipher":"绑定设备的秘密语言加密","site.feature.cobrowse":"共享浏览器房间与加密语音聊天","site.feature.extensions":"真正的 Chrome 扩展与 236 项设置","site.feature.p2p":"好友与直接 P2P 文件传输","site.feature.ram":"实时 RAM 模式与标签管理","site.feature.split":"无限制分屏与灵活布局","site.feature.studio":"无限个性化与实时网页工作室","site.feature.tor":"一键进入 Tor 网络","site.feature.vault":"离线网站保险库","site.feature.youtube":"播放器内一键下载","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"不只是浏览器——是你的空间。","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — 私密、平静、无界限的浏览体验。","site.githubLive":"GitHub · live","site.hero.lead":"没有云端追踪，没有中心服务器；旨在让你保持私密并自由浏览。","site.hero.title":"Cracknostu — 保持私密。","site.nav.account":"账户","site.nav.download":"下载","site.nav.features":"功能","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"雨亭","site.scene.snow":"雪屋","site.scene.sunset":"日落","site.session.cta":"创建我的账户","site.session.eyebrow":"无服务器身份","site.session.note":"密钥在设备上生成 · 服务器无记录","site.session.title":"没有邮箱，没有账户：身份只在你设备上诞生","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"你的设备"};
  ALL["pt"] = {"common.cancel":"Cancelar","common.close":"Fechar","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"Guardar","common.search":"Pesquisar","common.settings":"Configurações","language.auto":"Automatic (device language)","language.button":"🌐 25 idiomas","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"Pesquisar idioma…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"Criar identidade","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"Conta","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"Pronto?","site.cta.lead":"Sem rastreio na nuvem nem servidor central; concebido para manteres a privacidade e navegares livremente.","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"A detetar o teu dispositivo…","site.downloadFor":"Transferir para Windows (.exe)","site.downloaded":"Transferências","site.feature.cipher":"Encriptação em língua secreta ligada ao dispositivo","site.feature.cobrowse":"Sala de navegação partilhada e chat de voz cifrado","site.feature.extensions":"Extensões Chrome reais e 236 opções","site.feature.p2p":"Amigos e transferência direta de ficheiros P2P","site.feature.ram":"Modo RAM ao vivo e gestão de separadores","site.feature.split":"Ecrã dividido ilimitado e disposição flexível","site.feature.studio":"Personalização ilimitada e estúdio web ao vivo","site.feature.tor":"Entrar na rede Tor com um botão","site.feature.vault":"Cofre de sites offline","site.feature.youtube":"Transferência com um clique dentro do leitor","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"Não é só um navegador — é o teu espaço.","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — Uma navegação privada, calma e sem limites.","site.githubLive":"GitHub · live","site.hero.lead":"Sem rastreio na nuvem nem servidor central; concebido para manteres a privacidade e navegares livremente.","site.hero.title":"Cracknostu — Deves manter-te privado.","site.nav.account":"Conta","site.nav.download":"Transferir","site.nav.features":"Funcionalidades","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"Pavilhão chuvoso","site.scene.snow":"Quarto com neve","site.scene.sunset":"Pôr do sol","site.session.cta":"Criar a minha conta","site.session.eyebrow":"Identidade sem servidor","site.session.note":"Chave gerada no dispositivo · sem registo no servidor","site.session.title":"Sem e-mail nem conta: uma identidade que nasce apenas no teu dispositivo","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"O teu dispositivo"};
  ALL["it"] = {"common.cancel":"Annulla","common.close":"Chiudi","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"Salva","common.search":"Cerca","common.settings":"Impostazioni","language.auto":"Automatic (device language)","language.button":"🌐 25 lingue","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"Cerca lingua…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"Crea identità","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"Account","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"Pronto?","site.cta.lead":"Nessun tracciamento cloud, nessun server centrale; progettato per restare privato e navigare liberamente.","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"Rilevamento del dispositivo…","site.downloadFor":"Scarica per Windows (.exe)","site.downloaded":"Download","site.feature.cipher":"Crittografia in lingua segreta legata al dispositivo","site.feature.cobrowse":"Stanza di navigazione condivisa e chat vocale cifrata","site.feature.extensions":"Estensioni Chrome reali e 236 opzioni","site.feature.p2p":"Amici e trasferimento diretto di file P2P","site.feature.ram":"Modalità RAM live e gestione schede","site.feature.split":"Schermo diviso illimitato e layout flessibile","site.feature.studio":"Personalizzazione illimitata e studio web live","site.feature.tor":"Entra nella rete Tor con un pulsante","site.feature.vault":"Cassaforte siti offline","site.feature.youtube":"Download con un clic nel lettore","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"Non solo un browser — il tuo spazio.","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — Navigazione privata, calma e senza confini.","site.githubLive":"GitHub · live","site.hero.lead":"Nessun tracciamento cloud, nessun server centrale; progettato per restare privato e navigare liberamente.","site.hero.title":"Cracknostu — Dovresti essere privato.","site.nav.account":"Account","site.nav.download":"Scarica","site.nav.features":"Funzioni","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"Padiglione piovoso","site.scene.snow":"Stanza innevata","site.scene.sunset":"Tramonto","site.session.cta":"Crea il mio account","site.session.eyebrow":"Identità senza server","site.session.note":"Chiave generata sul dispositivo · nessun record sul server","site.session.title":"Niente email, niente account: un’identità che nasce solo sul tuo dispositivo","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"Il tuo dispositivo"};
  ALL["az"] = {"common.cancel":"Ləğv et","common.close":"Bağla","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"Yadda saxla","common.search":"Axtar","common.settings":"Ayarlar","language.auto":"Automatic (device language)","language.button":"🌐 25 dil","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"Dil axtar…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"Kimlik yarat","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"Hesab","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"Hazırsınız?","site.cta.lead":"Bulud izləməsi yoxdur, mərkəzi server yoxdur; gizli qalmağınız və sərbəst gəzməyiniz üçün hazırlanıb.","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"Cihazınız aşkar edilir…","site.downloadFor":"Windows üçün yüklə (.exe)","site.downloaded":"Yükləmə","site.feature.cipher":"Cihaza bağlı gizli dil şifrələməsi","site.feature.cobrowse":"Birgə brauzer otağı və şifrələnmiş səsli söhbət","site.feature.extensions":"Əsl Chrome uzantıları və 236 parametr","site.feature.p2p":"Dostlar və birbaşa P2P fayl ötürülməsi","site.feature.ram":"Canlı RAM rejimi və tab idarəsi","site.feature.split":"Limitsiz bölünmüş ekran və çevik yerləşmə","site.feature.studio":"Limitsiz fərdiləşdirmə və canlı veb studiya","site.feature.tor":"Bir düymə ilə Tor şəbəkəsinə gir","site.feature.vault":"Oflayn sayt seyfi","site.feature.youtube":"Pleyerdə bir kliklə yükləmə","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"Sadəcə brauzer deyil — sizin məkanınız.","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — Gizli, sakit və sərhədsiz gəzinti təcrübəsi.","site.githubLive":"GitHub · live","site.hero.lead":"Bulud izləməsi yoxdur, mərkəzi server yoxdur; gizli qalmağınız və sərbəst gəzməyiniz üçün hazırlanıb.","site.hero.title":"Cracknostu — Gizli qalın.","site.nav.account":"Hesab","site.nav.download":"Yüklə","site.nav.features":"Xüsusiyyətlər","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"Yağışlı köşk","site.scene.snow":"Qarlı otaq","site.scene.sunset":"Gün batımı","site.session.cta":"Hesabımı yarat","site.session.eyebrow":"Serversiz kimlik","site.session.note":"Açar cihazda yaradılır · serverdə qeyd yoxdur","site.session.title":"E-poçt yox, hesab yox: yalnız cihazınızda doğan kimlik","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"Sizin cihazınız"};
  ALL["hi"] = {"common.cancel":"रद्द करें","common.close":"बंद करें","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"सहेजें","common.search":"खोजें","common.settings":"सेटिंग्स","language.auto":"Automatic (device language)","language.button":"🌐 25 भाषाएँ","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"भाषा खोजें…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"पहचान बनाएँ","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"खाता","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"तैयार हैं?","site.cta.lead":"कोई क्लाउड ट्रैकिंग नहीं, कोई केंद्रीय सर्वर नहीं; निजी रहने और स्वतंत्र रूप से ब्राउज़ करने के लिए बनाया गया।","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"आपका डिवाइस पहचाना जा रहा है…","site.downloadFor":"Windows के लिए डाउनलोड करें (.exe)","site.downloaded":"डाउनलोड","site.feature.cipher":"डिवाइस-बद्ध गुप्त भाषा एन्क्रिप्शन","site.feature.cobrowse":"साझा ब्राउज़र कक्ष और एन्क्रिप्टेड वॉइस चैट","site.feature.extensions":"असली Chrome एक्सटेंशन और 236 सेटिंग्स","site.feature.p2p":"मित्र और सीधा P2P फ़ाइल स्थानांतरण","site.feature.ram":"लाइव RAM मोड और टैब प्रबंधन","site.feature.split":"असीमित स्प्लिट स्क्रीन और लचीला लेआउट","site.feature.studio":"असीमित निजीकरण और लाइव वेब स्टूडियो","site.feature.tor":"एक बटन से Tor नेटवर्क में जाएँ","site.feature.vault":"ऑफ़लाइन साइट तिजोरी","site.feature.youtube":"प्लेयर के अंदर एक क्लिक में डाउनलोड","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"सिर्फ़ ब्राउज़र नहीं — आपका अपना स्थान।","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — निजी, शांत और सीमारहित ब्राउज़िंग अनुभव।","site.githubLive":"GitHub · live","site.hero.lead":"कोई क्लाउड ट्रैकिंग नहीं, कोई केंद्रीय सर्वर नहीं; निजी रहने और स्वतंत्र रूप से ब्राउज़ करने के लिए बनाया गया।","site.hero.title":"Cracknostu — निजी रहें।","site.nav.account":"खाता","site.nav.download":"डाउनलोड","site.nav.features":"सुविधाएँ","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"बारिश का मंडप","site.scene.snow":"बर्फ़ीला कमरा","site.scene.sunset":"सूर्यास्त","site.session.cta":"मेरा खाता बनाएँ","site.session.eyebrow":"सर्वर-रहित पहचान","site.session.note":"कुंजी डिवाइस पर बनती है · सर्वर पर कोई रिकॉर्ड नहीं","site.session.title":"न ईमेल, न खाता: एक पहचान जो केवल आपके डिवाइस पर जन्म लेती है","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"आपका डिवाइस"};
  ALL["id"] = {"common.cancel":"Batal","common.close":"Tutup","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"Simpan","common.search":"Cari","common.settings":"Pengaturan","language.auto":"Automatic (device language)","language.button":"🌐 25 bahasa","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"Cari bahasa…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"Buat identitas","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"Akun","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"Siap?","site.cta.lead":"Tanpa pelacakan cloud, tanpa server pusat; dirancang agar Anda tetap privat dan bebas menjelajah.","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"Mendeteksi perangkat Anda…","site.downloadFor":"Unduh untuk Windows (.exe)","site.downloaded":"Unduhan","site.feature.cipher":"Enkripsi bahasa rahasia terikat perangkat","site.feature.cobrowse":"Ruang browser bersama dan obrolan suara terenkripsi","site.feature.extensions":"Ekstensi Chrome asli dan 236 opsi","site.feature.p2p":"Teman dan transfer file P2P langsung","site.feature.ram":"Mode RAM langsung dan pengelolaan tab","site.feature.split":"Layar terbagi tanpa batas dan tata letak fleksibel","site.feature.studio":"Personalisasi tanpa batas dan studio web langsung","site.feature.tor":"Masuk jaringan Tor dengan satu tombol","site.feature.vault":"Brankas situs offline","site.feature.youtube":"Unduh sekali klik di dalam pemutar","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"Bukan sekadar browser — ruang Anda sendiri.","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — Pengalaman menjelajah yang privat, tenang, dan tanpa batas.","site.githubLive":"GitHub · live","site.hero.lead":"Tanpa pelacakan cloud, tanpa server pusat; dirancang agar Anda tetap privat dan bebas menjelajah.","site.hero.title":"Cracknostu — Tetaplah privat.","site.nav.account":"Akun","site.nav.download":"Unduh","site.nav.features":"Fitur","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"Paviliun hujan","site.scene.snow":"Ruangan bersalju","site.scene.sunset":"Matahari terbenam","site.session.cta":"Buat akun saya","site.session.eyebrow":"Identitas tanpa server","site.session.note":"Kunci dibuat di perangkat · tanpa catatan server","site.session.title":"Tanpa email, tanpa akun: identitas yang lahir hanya di perangkat Anda","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"Perangkat Anda"};
  ALL["pl"] = {"common.cancel":"Anuluj","common.close":"Zamknij","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"Zapisz","common.search":"Szukaj","common.settings":"Ustawienia","language.auto":"Automatic (device language)","language.button":"🌐 25 języków","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"Szukaj języka…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"Utwórz tożsamość","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"Konto","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"Gotowy?","site.cta.lead":"Bez śledzenia w chmurze i centralnego serwera; stworzony, byś zachował prywatność i swobodnie przeglądał sieć.","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"Wykrywanie urządzenia…","site.downloadFor":"Pobierz dla Windows (.exe)","site.downloaded":"Pobrań","site.feature.cipher":"Szyfrowanie tajnym językiem powiązanym z urządzeniem","site.feature.cobrowse":"Wspólny pokój przeglądania i szyfrowany czat głosowy","site.feature.extensions":"Prawdziwe rozszerzenia Chrome i 236 ustawień","site.feature.p2p":"Znajomi i bezpośrednie przesyłanie plików P2P","site.feature.ram":"Tryb RAM na żywo i zarządzanie kartami","site.feature.split":"Nieograniczony podzielony ekran i elastyczny układ","site.feature.studio":"Nieograniczona personalizacja i studio internetowe na żywo","site.feature.tor":"Wejdź do sieci Tor jednym przyciskiem","site.feature.vault":"Sejf stron offline","site.feature.youtube":"Pobieranie jednym kliknięciem w odtwarzaczu","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"Nie tylko przeglądarka — twoja przestrzeń.","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — Prywatne, spokojne i nieograniczone przeglądanie.","site.githubLive":"GitHub · live","site.hero.lead":"Bez śledzenia w chmurze i centralnego serwera; stworzony, byś zachował prywatność i swobodnie przeglądał sieć.","site.hero.title":"Cracknostu — Zachowaj prywatność.","site.nav.account":"Konto","site.nav.download":"Pobierz","site.nav.features":"Funkcje","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"Deszczowy pawilon","site.scene.snow":"Śnieżny pokój","site.scene.sunset":"Zachód słońca","site.session.cta":"Utwórz konto","site.session.eyebrow":"Tożsamość bez serwera","site.session.note":"Klucz tworzony na urządzeniu · brak wpisu na serwerze","site.session.title":"Bez e-maila i konta: tożsamość rodzi się tylko na twoim urządzeniu","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"Twoje urządzenie"};
  ALL["uk"] = {"common.cancel":"Скасувати","common.close":"Закрити","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"Зберегти","common.search":"Пошук","common.settings":"Налаштування","language.auto":"Automatic (device language)","language.button":"🌐 25 мов","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"Пошук мови…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"Створити ідентичність","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"Акаунт","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"Готові?","site.cta.lead":"Без хмарного відстеження й центрального сервера; створено, щоб ви залишалися приватними та вільно мандрували мережею.","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"Визначаємо ваш пристрій…","site.downloadFor":"Завантажити для Windows (.exe)","site.downloaded":"Завантажень","site.feature.cipher":"Шифрування таємною мовою, прив’язаною до пристрою","site.feature.cobrowse":"Спільна кімната та зашифрований голосовий чат","site.feature.extensions":"Справжні розширення Chrome і 236 налаштувань","site.feature.p2p":"Друзі та пряма P2P-передача файлів","site.feature.ram":"Живий режим RAM і керування вкладками","site.feature.split":"Необмежений розділений екран і гнучкий макет","site.feature.studio":"Безмежна персоналізація та жива вебстудія","site.feature.tor":"Вхід у мережу Tor однією кнопкою","site.feature.vault":"Офлайн-сховище сайтів","site.feature.youtube":"Завантаження одним кліком із плеєра","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"Не просто браузер — ваш простір.","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — Приватний, спокійний і безмежний браузинг.","site.githubLive":"GitHub · live","site.hero.lead":"Без хмарного відстеження й центрального сервера; створено, щоб ви залишалися приватними та вільно мандрували мережею.","site.hero.title":"Cracknostu — Залишайтеся приватними.","site.nav.account":"Акаунт","site.nav.download":"Завантажити","site.nav.features":"Можливості","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"Дощова альтанка","site.scene.snow":"Сніжна кімната","site.scene.sunset":"Захід сонця","site.session.cta":"Створити акаунт","site.session.eyebrow":"Ідентичність без сервера","site.session.note":"Ключ створюється на пристрої · запису на сервері немає","site.session.title":"Без пошти й акаунта: ідентичність народжується лише на вашому пристрої","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"Ваш пристрій"};
  ALL["nl"] = {"common.cancel":"Annuleren","common.close":"Sluiten","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"Opslaan","common.search":"Zoeken","common.settings":"Instellingen","language.auto":"Automatic (device language)","language.button":"🌐 25 talen","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"Taal zoeken…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"Identiteit aanmaken","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"Account","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"Klaar?","site.cta.lead":"Geen cloudtracking, geen centrale server; ontworpen om privé te blijven en vrij te surfen.","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"Je apparaat wordt gedetecteerd…","site.downloadFor":"Downloaden voor Windows (.exe)","site.downloaded":"Downloads","site.feature.cipher":"Apparaatgebonden geheimtaalversleuteling","site.feature.cobrowse":"Gedeelde browserruimte en versleutelde spraakchat","site.feature.extensions":"Echte Chrome-extensies en 236 aanpassingen","site.feature.p2p":"Vrienden en directe P2P-bestandsoverdracht","site.feature.ram":"Live RAM-modus en tabbeheer","site.feature.split":"Onbeperkt split-screen en flexibele indeling","site.feature.studio":"Onbeperkte personalisatie en live webstudio","site.feature.tor":"Met één knop het Tor-netwerk in","site.feature.vault":"Offline websitekluis","site.feature.youtube":"Download met één klik in de speler","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"Niet zomaar een browser — jouw ruimte.","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — Privé, rustig en grenzeloos browsen.","site.githubLive":"GitHub · live","site.hero.lead":"Geen cloudtracking, geen centrale server; ontworpen om privé te blijven en vrij te surfen.","site.hero.title":"Cracknostu — Blijf privé.","site.nav.account":"Account","site.nav.download":"Downloaden","site.nav.features":"Functies","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"Regenpaviljoen","site.scene.snow":"Sneeuwkamer","site.scene.sunset":"Zonsondergang","site.session.cta":"Mijn account aanmaken","site.session.eyebrow":"Identiteit zonder server","site.session.note":"Sleutel op apparaat aangemaakt · geen serverregistratie","site.session.title":"Geen e-mail, geen account: een identiteit die alleen op jouw apparaat ontstaat","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"Jouw apparaat"};
  ALL["sv"] = {"common.cancel":"Avbryt","common.close":"Stäng","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"Spara","common.search":"Sök","common.settings":"Inställningar","language.auto":"Automatic (device language)","language.button":"🌐 25 språk","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"Sök språk…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"Skapa identitet","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"Konto","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"Redo?","site.cta.lead":"Ingen molnspårning, ingen central server; byggd för att du ska vara privat och surfa fritt.","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"Identifierar din enhet…","site.downloadFor":"Ladda ner för Windows (.exe)","site.downloaded":"Nedladdningar","site.feature.cipher":"Enhetsbunden hemligt språk-kryptering","site.feature.cobrowse":"Delat browserrum och krypterad röstchatt","site.feature.extensions":"Riktiga Chrome-tillägg och 236 inställningar","site.feature.p2p":"Vänner och direkt P2P-filöverföring","site.feature.ram":"Live RAM-läge och flikhantering","site.feature.split":"Obegränsad delad skärm och flexibel layout","site.feature.studio":"Obegränsad anpassning och live-webbstudio","site.feature.tor":"Gå in i Tor-nätverket med en knapp","site.feature.vault":"Offline-webbvalv","site.feature.youtube":"Nedladdning med ett klick i spelaren","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"Inte bara en webbläsare — ditt eget rum.","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — Privat, lugnt och gränslöst surfande.","site.githubLive":"GitHub · live","site.hero.lead":"Ingen molnspårning, ingen central server; byggd för att du ska vara privat och surfa fritt.","site.hero.title":"Cracknostu — Håll dig privat.","site.nav.account":"Konto","site.nav.download":"Ladda ner","site.nav.features":"Funktioner","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"Regnpaviljong","site.scene.snow":"Snöigt rum","site.scene.sunset":"Solnedgång","site.session.cta":"Skapa mitt konto","site.session.eyebrow":"Serverlös identitet","site.session.note":"Nyckel skapas på enheten · ingen serverpost","site.session.title":"Ingen e-post, inget konto: en identitet som bara föds på din enhet","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"Din enhet"};
  ALL["no"] = {"common.cancel":"Avbryt","common.close":"Lukk","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"Lagre","common.search":"Søk","common.settings":"Innstillinger","language.auto":"Automatic (device language)","language.button":"🌐 25 språk","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"Søk språk…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"Opprett identitet","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"Konto","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"Klar?","site.cta.lead":"Ingen skybasert sporing, ingen sentral server; laget for at du skal være privat og surfe fritt.","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"Oppdager enheten din…","site.downloadFor":"Last ned for Windows (.exe)","site.downloaded":"Nedlastinger","site.feature.cipher":"Enhetsbundet hemmelig språk-kryptering","site.feature.cobrowse":"Delt nettleserom og kryptert talechat","site.feature.extensions":"Ekte Chrome-utvidelser og 236 innstillinger","site.feature.p2p":"Venner og direkte P2P-filoverføring","site.feature.ram":"Live RAM-modus og fanehåndtering","site.feature.split":"Ubegrenset delt skjerm og fleksibel layout","site.feature.studio":"Ubegrenset tilpasning og live-webstudio","site.feature.tor":"Gå inn i Tor-nettverket med én knapp","site.feature.vault":"Offline-nettvelv","site.feature.youtube":"Nedlasting med ett klikk i spilleren","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"Ikke bare en nettleser — ditt eget rom.","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — Privat, rolig og grenseløs surfing.","site.githubLive":"GitHub · live","site.hero.lead":"Ingen skybasert sporing, ingen sentral server; laget for at du skal være privat og surfe fritt.","site.hero.title":"Cracknostu — Hold deg privat.","site.nav.account":"Konto","site.nav.download":"Last ned","site.nav.features":"Funksjoner","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"Regnpaviljong","site.scene.snow":"Snørom","site.scene.sunset":"Solnedgang","site.session.cta":"Opprett kontoen min","site.session.eyebrow":"Serverløs identitet","site.session.note":"Nøkkel lages på enheten · ingen serverregistrering","site.session.title":"Ingen e-post, ingen konto: en identitet som bare fødes på enheten din","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"Enheten din"};
  ALL["fi"] = {"common.cancel":"Peruuta","common.close":"Sulje","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"Tallenna","common.search":"Hae","common.settings":"Asetukset","language.auto":"Automatic (device language)","language.button":"🌐 25 kieltä","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"Etsi kieltä…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"Luo identiteetti","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"Tili","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"Valmis?","site.cta.lead":"Ei pilviseurantaa eikä keskuspalvelinta; suunniteltu niin, että pysyt yksityisenä ja surffaat vapaasti.","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"Tunnistetaan laitettasi…","site.downloadFor":"Lataa Windowsille (.exe)","site.downloaded":"Lataukset","site.feature.cipher":"Laitteeseen sidottu salakielisalaus","site.feature.cobrowse":"Jaettu selainhuone ja salattu äänichat","site.feature.extensions":"Oikeat Chrome-laajennukset ja 236 asetusta","site.feature.p2p":"Ystävät ja suora P2P-tiedostonsiirto","site.feature.ram":"Live RAM -tila ja välilehtien hallinta","site.feature.split":"Rajaton jaettu näyttö ja joustava asettelu","site.feature.studio":"Rajaton personointi ja live-verkkostudio","site.feature.tor":"Astu Tor-verkkoon yhdellä painikkeella","site.feature.vault":"Offline-sivuholvi","site.feature.youtube":"Yhden klikkauksen lataus soittimessa","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"Ei vain selain — oma tilasi.","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — Yksityinen, rauhallinen ja rajaton selauskokemus.","site.githubLive":"GitHub · live","site.hero.lead":"Ei pilviseurantaa eikä keskuspalvelinta; suunniteltu niin, että pysyt yksityisenä ja surffaat vapaasti.","site.hero.title":"Cracknostu — Pysy yksityisenä.","site.nav.account":"Tili","site.nav.download":"Lataa","site.nav.features":"Ominaisuudet","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"Sateinen paviljonki","site.scene.snow":"Luminen huone","site.scene.sunset":"Auringonlasku","site.session.cta":"Luo tilini","site.session.eyebrow":"Palvelimeton identiteetti","site.session.note":"Avain luodaan laitteella · ei palvelintietuetta","site.session.title":"Ei sähköpostia, ei tiliä: identiteetti syntyy vain laitteellasi","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"Laitteesi"};
  ALL["el"] = {"common.cancel":"Άκυρο","common.close":"Κλείσιμο","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"Αποθήκευση","common.search":"Αναζήτηση","common.settings":"Ρυθμίσεις","language.auto":"Automatic (device language)","language.button":"🌐 25 γλώσσες","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"Αναζήτηση γλώσσας…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"Δημιουργία ταυτότητας","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"Λογαριασμός","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"Έτοιμοι;","site.cta.lead":"Χωρίς παρακολούθηση στο cloud και χωρίς κεντρικό διακομιστή· σχεδιασμένο για να μένετε ιδιωτικοί και να περιηγείστε ελεύθερα.","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"Ανίχνευση της συσκευής σας…","site.downloadFor":"Λήψη για Windows (.exe)","site.downloaded":"Λήψεις","site.feature.cipher":"Κρυπτογράφηση μυστικής γλώσσας συνδεδεμένη με τη συσκευή","site.feature.cobrowse":"Κοινόχρηστο δωμάτιο περιήγησης και κρυπτογραφημένη φωνητική συνομιλία","site.feature.extensions":"Πραγματικές επεκτάσεις Chrome και 236 ρυθμίσεις","site.feature.p2p":"Φίλοι και άμεση μεταφορά αρχείων P2P","site.feature.ram":"Ζωντανή λειτουργία RAM και διαχείριση καρτελών","site.feature.split":"Απεριόριστη διαιρεμένη οθόνη και ευέλικτη διάταξη","site.feature.studio":"Απεριόριστη εξατομίκευση και ζωντανό web studio","site.feature.tor":"Είσοδος στο δίκτυο Tor με ένα κουμπί","site.feature.vault":"Θησαυροφυλάκιο ιστοτόπων εκτός σύνδεσης","site.feature.youtube":"Λήψη με ένα κλικ μέσα στον αναπαραγωγέα","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"Όχι απλώς ένα πρόγραμμα περιήγησης — ο δικός σας χώρος.","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — Ιδιωτική, ήρεμη και απεριόριστη περιήγηση.","site.githubLive":"GitHub · live","site.hero.lead":"Χωρίς παρακολούθηση στο cloud και χωρίς κεντρικό διακομιστή· σχεδιασμένο για να μένετε ιδιωτικοί και να περιηγείστε ελεύθερα.","site.hero.title":"Cracknostu — Μείνετε ιδιωτικοί.","site.nav.account":"Λογαριασμός","site.nav.download":"Λήψη","site.nav.features":"Δυνατότητες","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"Βροχερό περίπτερο","site.scene.snow":"Χιονισμένο δωμάτιο","site.scene.sunset":"Ηλιοβασίλεμα","site.session.cta":"Δημιουργία λογαριασμού","site.session.eyebrow":"Ταυτότητα χωρίς διακομιστή","site.session.note":"Το κλειδί δημιουργείται στη συσκευή · καμία εγγραφή σε διακομιστή","site.session.title":"Χωρίς email και λογαριασμό: μια ταυτότητα που γεννιέται μόνο στη συσκευή σας","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"Η συσκευή σας"};
  ALL["fa"] = {"common.cancel":"لغو","common.close":"بستن","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"ذخیره","common.search":"جستجو","common.settings":"تنظیمات","language.auto":"Automatic (device language)","language.button":"🌐 ۲۵ زبان","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"جستجوی زبان…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"ساخت هویت","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"حساب","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"آماده‌اید؟","site.cta.lead":"بدون ردیابی ابری و بدون سرور مرکزی؛ ساخته شده تا خصوصی بمانید و آزادانه بگردید.","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"دستگاه شما شناسایی می‌شود…","site.downloadFor":"دانلود برای ویندوز (.exe)","site.downloaded":"بار دانلود","site.feature.cipher":"رمزنگاری زبان سری متصل به دستگاه","site.feature.cobrowse":"اتاق مرور مشترک و چت صوتی رمزنگاری‌شده","site.feature.extensions":"افزونه‌های واقعی Chrome و ۲۳۶ تنظیم","site.feature.p2p":"دوستان و انتقال مستقیم فایل P2P","site.feature.ram":"حالت RAM زنده و مدیریت زبانه‌ها","site.feature.split":"صفحه تقسیم‌شده نامحدود و چیدمان انعطاف‌پذیر","site.feature.studio":"شخصی‌سازی نامحدود و استودیوی وب زنده","site.feature.tor":"ورود به شبکه Tor با یک دکمه","site.feature.vault":"گنجینه سایت‌های آفلاین","site.feature.youtube":"دانلود با یک کلیک در پخش‌کننده","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"فقط یک مرورگر نیست — فضای خود شماست.","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — مرور خصوصی، آرام و بی‌مرز.","site.githubLive":"GitHub · live","site.hero.lead":"بدون ردیابی ابری و بدون سرور مرکزی؛ ساخته شده تا خصوصی بمانید و آزادانه بگردید.","site.hero.title":"Cracknostu — خصوصی بمانید.","site.nav.account":"حساب","site.nav.download":"دانلود","site.nav.features":"ویژگی‌ها","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"آلاچیق بارانی","site.scene.snow":"اتاق برفی","site.scene.sunset":"غروب","site.session.cta":"حساب من را بساز","site.session.eyebrow":"هویت بدون سرور","site.session.note":"کلید روی دستگاه ساخته می‌شود · بدون ثبت در سرور","site.session.title":"بدون ایمیل و حساب: هویتی که فقط روی دستگاه شما زاده می‌شود","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"دستگاه شما"};
  ALL["vi"] = {"common.cancel":"Hủy","common.close":"Đóng","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"Lưu","common.search":"Tìm kiếm","common.settings":"Cài đặt","language.auto":"Automatic (device language)","language.button":"🌐 25 ngôn ngữ","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"Tìm ngôn ngữ…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"Tạo danh tính","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"Tài khoản","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"Sẵn sàng?","site.cta.lead":"Không theo dõi đám mây, không máy chủ trung tâm; được tạo để bạn luôn riêng tư và tự do khám phá.","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"Đang nhận diện thiết bị…","site.downloadFor":"Tải cho Windows (.exe)","site.downloaded":"Lượt tải","site.feature.cipher":"Mã hóa ngôn ngữ bí mật gắn với thiết bị","site.feature.cobrowse":"Phòng duyệt web chung và trò chuyện thoại mã hóa","site.feature.extensions":"Tiện ích Chrome thật và 236 tùy chỉnh","site.feature.p2p":"Bạn bè và truyền tệp P2P trực tiếp","site.feature.ram":"Chế độ RAM trực tiếp và quản lý tab","site.feature.split":"Chia màn hình không giới hạn và bố cục linh hoạt","site.feature.studio":"Cá nhân hóa không giới hạn và studio web trực tiếp","site.feature.tor":"Vào mạng Tor bằng một nút","site.feature.vault":"Kho trang web ngoại tuyến","site.feature.youtube":"Tải xuống một chạm trong trình phát","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"Không chỉ là trình duyệt — không gian của bạn.","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — Trải nghiệm duyệt web riêng tư, êm đềm và không giới hạn.","site.githubLive":"GitHub · live","site.hero.lead":"Không theo dõi đám mây, không máy chủ trung tâm; được tạo để bạn luôn riêng tư và tự do khám phá.","site.hero.title":"Cracknostu — Hãy riêng tư.","site.nav.account":"Tài khoản","site.nav.download":"Tải xuống","site.nav.features":"Tính năng","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"Chòi mưa","site.scene.snow":"Phòng tuyết","site.scene.sunset":"Hoàng hôn","site.session.cta":"Tạo tài khoản của tôi","site.session.eyebrow":"Danh tính không máy chủ","site.session.note":"Khóa được tạo trên thiết bị · không lưu trên máy chủ","site.session.title":"Không email, không tài khoản: danh tính chỉ sinh ra trên thiết bị của bạn","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"Thiết bị của bạn"};
  ALL["th"] = {"common.cancel":"ยกเลิก","common.close":"ปิด","common.delete":"Delete","common.done":"Done","common.loading":"Loading…","common.save":"บันทึก","common.search":"ค้นหา","common.settings":"การตั้งค่า","language.auto":"Automatic (device language)","language.button":"🌐 25 ภาษา","language.current":"Interface language","language.empty":"No language found","language.rtlNote":"This language is written right to left","language.search":"ค้นหาภาษา…","site.account.appOnly":"Features available in the app","site.account.copyCode":"Copy code","site.account.copyRecovery":"Copy recovery key","site.account.create":"สร้างตัวตน","site.account.displayName":"Display name","site.account.download":"Download .crk","site.account.footer":"The key pair is generated on your device; the private key is never sent to a server and stays in browser storage.","site.account.identity":"Identity","site.account.import":"Import","site.account.importIdentity":"Import identity","site.account.lead":"No email, no password. A key pair is generated on your device and identifies you with a CRK-XXXX-XXXX code. The same identity works in the app.","site.account.noIdentity":"No identity yet. Pick a display name and create your identity; the key stays only on this device.","site.account.title":"บัญชี","site.counter.lastKnown":"GitHub · last known","site.counter.loading":"GitHub · loading","site.counter.offline":"GitHub · offline","site.cta.eyebrow":"พร้อมหรือยัง","site.cta.lead":"ไม่มีการติดตามบนคลาวด์ ไม่มีเซิร์ฟเวอร์กลาง ออกแบบมาให้คุณเป็นส่วนตัวและท่องเว็บได้อย่างอิสระ","site.cta.line1":"Your freedom matters a lot.","site.cta.line2":"Your happiness is very valuable.","site.cta.line3":"Skip the limits; if you do not want borders, make yourself at home.","site.detect":"กำลังตรวจหาอุปกรณ์…","site.downloadFor":"ดาวน์โหลดสำหรับ Windows (.exe)","site.downloaded":"ครั้งที่ดาวน์โหลด","site.feature.cipher":"การเข้ารหัสภาษาลับผูกกับอุปกรณ์","site.feature.cobrowse":"ห้องท่องเว็บร่วมและแชทเสียงเข้ารหัส","site.feature.extensions":"ส่วนขยาย Chrome จริงและตัวเลือก 236 รายการ","site.feature.p2p":"เพื่อนและการถ่ายโอนไฟล์ P2P โดยตรง","site.feature.ram":"โหมด RAM สดและการจัดการแท็บ","site.feature.split":"แยกหน้าจอไม่จำกัดและเค้าโครงยืดหยุ่น","site.feature.studio":"ปรับแต่งได้ไม่จำกัดและสตูดิโอเว็บสด","site.feature.tor":"เข้าสู่เครือข่าย Tor ด้วยปุ่มเดียว","site.feature.vault":"คลังเว็บไซต์ออฟไลน์","site.feature.youtube":"ดาวน์โหลดในคลิกเดียวจากตัวเล่น","site.features.eyebrow":"10 superpowers","site.features.lead":"Every part of Cracknostu was written around one question: what does this give the user? Ten powers await — live web studio, real Chrome extensions, offline vault, split screen, P2P file transfer, shared browsing, secret-language encryption, in-player downloads, the Tor network and real tab RAM measurement.","site.features.title":"ไม่ใช่แค่เบราว์เซอร์ — พื้นที่ของคุณ","site.footer.openSource":"Open source · GitHub","site.footer.tagline":"Cracknostu — ประสบการณ์ท่องเว็บที่เป็นส่วนตัว สงบ และไร้ขีดจำกัด","site.githubLive":"GitHub · live","site.hero.lead":"ไม่มีการติดตามบนคลาวด์ ไม่มีเซิร์ฟเวอร์กลาง ออกแบบมาให้คุณเป็นส่วนตัวและท่องเว็บได้อย่างอิสระ","site.hero.title":"Cracknostu — จงเป็นส่วนตัว","site.nav.account":"บัญชี","site.nav.download":"ดาวน์โหลด","site.nav.features":"คุณสมบัติ","site.nav.github":"GitHub","site.nav.menu":"Main menu","site.platform.android":"Download for Android (.apk)","site.platform.androidReady":"Your device: Android · .apk can be downloaded directly","site.platform.detected":"Your device: {device} · direct download ready","site.platform.linux":"Download for Linux (.AppImage)","site.platform.mac":"Open GitHub releases","site.platform.macNote":"Your device: macOS · desktop builds are available for Windows and Linux","site.platform.unknown":"Open all releases on GitHub","site.platform.unknownDetect":"Could not detect your device · all packages are below","site.platform.unknownDevice":"unknown device","site.scene.rain":"ศาลาในสายฝน","site.scene.snow":"ห้องหิมะ","site.scene.sunset":"พระอาทิตย์ตก","site.session.cta":"สร้างบัญชีของฉัน","site.session.eyebrow":"ตัวตนไร้เซิร์ฟเวอร์","site.session.note":"สร้างคีย์บนอุปกรณ์ · ไม่มีบันทึกบนเซิร์ฟเวอร์","site.session.title":"ไม่มีอีเมล ไม่มีบัญชี: ตัวตนที่เกิดบนอุปกรณ์ของคุณเท่านั้น","site.skip":"Skip to content","site.slogan.controlA":"you must be [in control] why","site.slogan.controlB":"because [the internet] is your right","site.slogan.freeA":"you must be [free] why","site.slogan.freeB":"because [freedom] is your right","site.slogan.limitlessA":"you must be [limitless] why","site.slogan.limitlessB":"because [speed] is your right","site.slogan.privateA":"you must be [private] why","site.slogan.privateB":"because [privacy] is your right","site.yourDevice":"อุปกรณ์ของคุณ"};
  // The complete 10–13 showcase copy is localized in every supported language.
  const SHOWCASE_KEYS = ["lead", "ramtabs.title", "ramtabs.copy", "ramtabs.one", "ramtabs.two", "media.title", "media.copy", "media.one", "media.two", "cursors.title", "cursors.copy", "cursors.one", "cursors.two", "shield.title", "shield.copy", "shield.one", "shield.two", "demo", "status", "sound", "silent", "limit", "pause", "loop", "convert", "role", "arrow", "link", "text", "wait", "blocked", "mediactl", "downloads", "pip", "power"];
  const SHOWCASE = {
  "tr": [
    "Keşfet, kişiselleştir ve kontrolü elinde tut: Cracknostu'nun 13 özelliği.",
    "Canlı Sekme Durumu ve RAM Sınırı",
    "Sol alttaki Sekme Durumu düğmesi tüm sekmelerin anlık RAM ve ses durumunu açar.",
    "Her sekmeye özel MB sınırı belirle; aşılırsa uygun sekme otomatik uyur.",
    "Süreç paylaşımı ve aktif medya uyku kararını etkiler.",
    "Düşük RAM Medya Oynatıcı ve Dönüştürücü",
    "Yerel parçaları koyu temalı oynatıcıda aç; yalnız seçili dosya akışa alınır.",
    "Tek parça ve liste döngüsü; MP4 → MP3/WAV için ffmpeg gerekir.",
    "PNG/WEBP/ICO, JSON ↔ CSV ve metinden PDF desteklenir; ZIP dönüştürme henüz yok.",
    "İmleç Mağazası ve Rol Eşleştirici",
    "30'dan fazla hazır paketle beş imleç rolünü özelleştir.",
    ".zip, .ani ve .cur dosyalarını yükle; her rolü ayrı eşleştir.",
    "Topluluk yayın ve katkı altyapısı henüz hazır değil.",
    "Kalkan ve Canlı Medya / İndirme Merkezi",
    "Ghostery ve uBlock listeleriyle koruma, medya ve indirmeler bir arada.",
    "Canlı medya kartından 10 saniye sar ve desteklenen videoda PiP aç.",
    "Son indirmeleri araç çubuğu panelinden takip et.",
    "Demo",
    "Sekme Durumu",
    "Ses açık",
    "Sessiz",
    "RAM sınırı",
    "Duraklat",
    "Döngü",
    "Dönüştür",
    "İmleç rolü",
    "Normal ok",
    "Bağlantı",
    "Yazı",
    "Yükleniyor",
    "Yasak",
    "Medya Kontrol",
    "Son İndirmeler",
    "Resim içinde resim",
    "13 süper güç"
  ],
  "en": [
    "Explore, personalize and stay in control: 13 Cracknostu features.",
    "Live Tab Status and RAM Limits",
    "Open Tab Status at bottom left to see each tab's live RAM and audio state.",
    "Set a per-tab MB limit; eligible tabs sleep when they exceed it.",
    "Shared processes and active media affect sleep decisions.",
    "Low-memory Media Player and Converter",
    "Play local tracks in a dark player; only the selected file is streamed.",
    "Repeat one or the list; MP4 → MP3/WAV requires ffmpeg.",
    "PNG/WEBP/ICO, JSON ↔ CSV and text to PDF are supported; ZIP conversion is not available yet.",
    "Cursor Store and Role Mapper",
    "Customize five cursor roles with over 30 built-in packs.",
    "Load .zip, .ani and .cur files and assign roles individually.",
    "Community publishing and contributions are not available yet.",
    "Shield and Live Media / Downloads Center",
    "Protection with Ghostery and uBlock lists, plus media and downloads.",
    "Seek 10 seconds in the live media card and use PiP on supported video.",
    "Follow recent downloads in the toolbar panel.",
    "Demo",
    "Tab Status",
    "Audio on",
    "Silent",
    "RAM limit",
    "Pause",
    "Repeat",
    "Convert",
    "Cursor role",
    "Arrow",
    "Link",
    "Text",
    "Loading",
    "Blocked",
    "Media Control",
    "Recent Downloads",
    "Picture in picture",
    "13 superpowers"
  ],
  "de": [
    "Entdecken, anpassen, selbst entscheiden: 13 Funktionen von Cracknostu.",
    "Live-Tabstatus und RAM-Limit",
    "Der Tabstatus unten links zeigt RAM und Ton aller Tabs live.",
    "Individuelles MB-Limit: geeignete Tabs schlafen bei Überschreitung ein.",
    "Gemeinsame Prozesse und aktive Medien beeinflussen das Einschlafen.",
    "RAM-sparender Mediaplayer und Konverter",
    "Lokale Titel dunkel abspielen; nur die Auswahl wird gestreamt.",
    "Titel oder Liste wiederholen; MP4 → MP3/WAV benötigt ffmpeg.",
    "PNG/WEBP/ICO, JSON ↔ CSV und Text zu PDF; ZIP-Konvertierung noch nicht verfügbar.",
    "Cursor-Shop und Rollenzuordnung",
    "Fünf Cursorrollen mit über 30 integrierten Paketen gestalten.",
    ".zip, .ani und .cur laden und Rollen einzeln zuweisen.",
    "Community-Veröffentlichung und Beiträge sind noch nicht verfügbar.",
    "Schutzschild und Medien-/Downloadzentrale",
    "Schutz mit Ghostery- und uBlock-Listen sowie Medien und Downloads.",
    "Im Medienfeld 10 Sekunden springen und unterstützte Videos in PiP öffnen.",
    "Letzte Downloads im Werkzeugleistenfeld verfolgen.",
    "Demo",
    "Tabstatus",
    "Ton an",
    "Stumm",
    "RAM-Limit",
    "Pause",
    "Wiederholen",
    "Konvertieren",
    "Cursorrolle",
    "Pfeil",
    "Link",
    "Text",
    "Laden",
    "Gesperrt",
    "Mediensteuerung",
    "Letzte Downloads",
    "Bild im Bild",
    "13 Superkräfte"
  ],
  "fr": [
    "Explorez, personnalisez et gardez le contrôle : 13 fonctions Cracknostu.",
    "État des onglets et limite RAM en direct",
    "Le bouton en bas à gauche affiche la RAM et le son de chaque onglet.",
    "Fixez une limite en Mo par onglet ; les onglets admissibles se mettent en veille.",
    "Les processus partagés et les médias actifs influencent la mise en veille.",
    "Lecteur multimédia économe et convertisseur",
    "Lisez vos fichiers locaux dans un lecteur sombre ; seul le fichier choisi est lu en flux.",
    "Répétez une piste ou la liste ; MP4 → MP3/WAV exige ffmpeg.",
    "PNG/WEBP/ICO, JSON ↔ CSV et texte vers PDF ; la conversion ZIP n'est pas encore disponible.",
    "Boutique de curseurs et attribution des rôles",
    "Personnalisez cinq rôles avec plus de 30 packs intégrés.",
    "Chargez .zip, .ani et .cur et attribuez chaque rôle.",
    "Les publications et contributions communautaires ne sont pas encore disponibles.",
    "Bouclier et centre médias / téléchargements",
    "Protection avec les listes Ghostery et uBlock, médias et téléchargements.",
    "Avancez ou reculez de 10 secondes et utilisez PiP sur les vidéos compatibles.",
    "Suivez les téléchargements récents depuis la barre d'outils.",
    "Démo",
    "État des onglets",
    "Son actif",
    "Silencieux",
    "Limite RAM",
    "Pause",
    "Répéter",
    "Convertir",
    "Rôle du curseur",
    "Flèche",
    "Lien",
    "Texte",
    "Chargement",
    "Interdit",
    "Contrôle média",
    "Téléchargements récents",
    "Image dans l'image",
    "13 super-pouvoirs"
  ],
  "es": [
    "Explora, personaliza y conserva el control: 13 funciones de Cracknostu.",
    "Estado de pestañas y límite RAM en vivo",
    "El botón inferior izquierdo muestra la RAM y el audio de cada pestaña.",
    "Define un límite en MB por pestaña; las elegibles se suspenden al superarlo.",
    "Los procesos compartidos y medios activos influyen en la suspensión.",
    "Reproductor ligero y conversor",
    "Reproduce archivos locales en modo oscuro; solo se transmite el archivo elegido.",
    "Repite una pista o lista; MP4 → MP3/WAV requiere ffmpeg.",
    "PNG/WEBP/ICO, JSON ↔ CSV y texto a PDF; conversión ZIP aún no disponible.",
    "Tienda de cursores y asignación de roles",
    "Personaliza cinco roles con más de 30 paquetes incluidos.",
    "Carga archivos .zip, .ani y .cur y asigna cada rol.",
    "Las publicaciones y contribuciones comunitarias aún no están disponibles.",
    "Escudo y centro multimedia / descargas",
    "Protección con listas Ghostery y uBlock, medios y descargas.",
    "Salta 10 segundos y usa PiP en vídeos compatibles.",
    "Consulta las descargas recientes en la barra de herramientas.",
    "Demo",
    "Estado de pestañas",
    "Audio activo",
    "Silencio",
    "Límite RAM",
    "Pausa",
    "Repetir",
    "Convertir",
    "Rol del cursor",
    "Flecha",
    "Enlace",
    "Texto",
    "Cargando",
    "Bloqueado",
    "Control multimedia",
    "Descargas recientes",
    "Imagen en imagen",
    "13 superpoderes"
  ],
  "ru": [
    "Исследуйте и настраивайте: 13 возможностей Cracknostu под вашим контролем.",
    "Состояние вкладок и лимит ОЗУ",
    "Кнопка слева внизу показывает память и звук всех вкладок в реальном времени.",
    "Задайте лимит МБ для вкладки: подходящие вкладки уснут при превышении.",
    "Общие процессы и активное медиа влияют на переход в сон.",
    "Лёгкий медиаплеер и конвертер",
    "Тёмный плеер читает локально только выбранный файл.",
    "Повтор трека или списка; для MP4 → MP3/WAV нужен ffmpeg.",
    "PNG/WEBP/ICO, JSON ↔ CSV и текст в PDF; конвертации ZIP пока нет.",
    "Магазин курсоров и назначение ролей",
    "Настройте пять ролей курсора с помощью более 30 встроенных наборов.",
    "Загружайте .zip, .ani и .cur и назначайте роли отдельно.",
    "Публикация и вклад сообщества пока недоступны.",
    "Защита и центр медиа / загрузок",
    "Защита списками Ghostery и uBlock, управление медиа и загрузками.",
    "Перемотка на 10 секунд и PiP для поддерживаемого видео.",
    "Последние загрузки доступны на панели инструментов.",
    "Демо",
    "Состояние вкладок",
    "Звук включён",
    "Тихо",
    "Лимит ОЗУ",
    "Пауза",
    "Повтор",
    "Конвертировать",
    "Роль курсора",
    "Стрелка",
    "Ссылка",
    "Текст",
    "Загрузка",
    "Запрет",
    "Управление медиа",
    "Последние загрузки",
    "Картинка в картинке",
    "13 суперсил"
  ],
  "ar": [
    "اكتشف وخصص وتحكم: 13 ميزة في Cracknostu.",
    "حالة الألسنة الحية وحد الذاكرة",
    "يعرض زر حالة الألسنة أسفل اليسار ذاكرة وصوت كل لسان مباشرة.",
    "حدد حد الذاكرة لكل لسان؛ تنام الألسنة المؤهلة عند تجاوزه.",
    "تؤثر العمليات المشتركة والوسائط النشطة في قرار النوم.",
    "مشغل وسائط خفيف ومحول",
    "يشغّل المشغل الداكن الملفات المحلية ويبث الملف المحدد فقط.",
    "كرر المقطع أو القائمة؛ يتطلب MP4 → MP3/WAV برنامج ffmpeg.",
    "يدعم PNG/WEBP/ICO وJSON ↔ CSV والنص إلى PDF؛ تحويل ZIP غير متاح بعد.",
    "متجر المؤشرات وتعيين الأدوار",
    "خصص خمسة أدوار للمؤشر بأكثر من 30 حزمة مدمجة.",
    "حمّل ملفات .zip و.ani و.cur وعيّن كل دور.",
    "النشر والمساهمات المجتمعية غير متاحة بعد.",
    "الدرع ومركز الوسائط والتنزيلات",
    "حماية بقوائم Ghostery وuBlock مع الوسائط والتنزيلات.",
    "تقدم أو ارجع 10 ثوان واستخدم PiP للفيديو المدعوم.",
    "تابع التنزيلات الأخيرة من لوحة شريط الأدوات.",
    "عرض",
    "حالة الألسنة",
    "الصوت يعمل",
    "صامت",
    "حد الذاكرة",
    "إيقاف مؤقت",
    "تكرار",
    "تحويل",
    "دور المؤشر",
    "سهم",
    "رابط",
    "نص",
    "تحميل",
    "ممنوع",
    "التحكم بالوسائط",
    "التنزيلات الأخيرة",
    "صورة داخل صورة",
    "13 قوة خارقة"
  ],
  "ja": [
    "Cracknostuの13機能を発見し、自分好みに設定。",
    "タブのライブ状態とRAM上限",
    "左下のタブ状態から各タブのRAMと音声状態を確認。",
    "タブごとにMB上限を設定し、超過した対象タブを休止。",
    "共有プロセスや再生中のメディアは休止判定に影響します。",
    "省メモリメディアプレーヤーと変換",
    "ダークなプレーヤーでローカル再生。選択したファイルのみを読み込みます。",
    "1曲またはリストをリピート。MP4 → MP3/WAVにはffmpegが必要。",
    "PNG/WEBP/ICO、JSON ↔ CSV、テキストからPDFに対応。ZIP変換は未対応。",
    "カーソルストアと役割設定",
    "30以上の内蔵パックで5種類のカーソルをカスタマイズ。",
    ".zip、.ani、.curを読み込み、それぞれの役割に割り当て。",
    "コミュニティへの公開・投稿は未対応。",
    "シールドとメディア・ダウンロードセンター",
    "GhosteryとuBlockのリストによる保護とメディア・ダウンロード管理。",
    "メディア操作で10秒移動し、対応動画をPiPで表示。",
    "ツールバーで最近のダウンロードを確認。",
    "デモ",
    "タブ状態",
    "音声あり",
    "無音",
    "RAM上限",
    "一時停止",
    "リピート",
    "変換",
    "カーソルの役割",
    "矢印",
    "リンク",
    "テキスト",
    "読み込み",
    "禁止",
    "メディア操作",
    "最近のダウンロード",
    "ピクチャーインピクチャー",
    "13の機能"
  ],
  "ko": [
    "Cracknostu의 13가지 기능을 탐색하고 나만의 방식으로 설정하세요.",
    "실시간 탭 상태와 RAM 제한",
    "왼쪽 아래 탭 상태에서 각 탭의 RAM과 소리 상태를 확인하세요.",
    "탭별 MB 제한을 설정하면 초과한 적격 탭이 절전됩니다.",
    "공유 프로세스와 재생 중인 미디어는 절전 판단에 영향을 줍니다.",
    "저메모리 미디어 플레이어와 변환기",
    "어두운 플레이어에서 로컬 파일을 재생하며 선택한 파일만 스트리밍합니다.",
    "한 곡 또는 목록 반복, MP4 → MP3/WAV에는 ffmpeg가 필요합니다.",
    "PNG/WEBP/ICO, JSON ↔ CSV, 텍스트에서 PDF 지원; ZIP 변환은 아직 없습니다.",
    "커서 상점과 역할 매핑",
    "30개 이상의 내장 팩으로 다섯 커서 역할을 꾸미세요.",
    ".zip, .ani, .cur 파일을 불러와 역할을 개별 지정합니다.",
    "커뮤니티 게시 및 기여 기능은 아직 제공되지 않습니다.",
    "방패와 미디어 / 다운로드 센터",
    "Ghostery 및 uBlock 목록 보호와 미디어 및 다운로드 관리.",
    "10초 이동과 지원되는 영상의 PiP를 사용하세요.",
    "도구 모음에서 최근 다운로드를 확인하세요.",
    "데모",
    "탭 상태",
    "소리 켜짐",
    "무음",
    "RAM 제한",
    "일시 정지",
    "반복",
    "변환",
    "커서 역할",
    "화살표",
    "링크",
    "텍스트",
    "로딩",
    "금지",
    "미디어 제어",
    "최근 다운로드",
    "화면 속 화면",
    "13가지 기능"
  ],
  "zh": [
    "探索并个性化设置，掌控 Cracknostu 的 13 项功能。",
    "实时标签状态与内存限制",
    "左下角的标签状态显示各标签的实时内存和声音状态。",
    "为每个标签设置 MB 上限，超限时符合条件的标签会休眠。",
    "共享进程和正在播放的媒体会影响休眠判断。",
    "低内存媒体播放器和转换器",
    "深色播放器本地播放，仅流式读取选中的文件。",
    "单曲或列表循环；MP4 → MP3/WAV 需要 ffmpeg。",
    "支持 PNG/WEBP/ICO、JSON ↔ CSV 和文本转 PDF；暂不支持 ZIP 转换。",
    "光标商店与角色映射",
    "使用 30 多套内置方案自定义五种光标角色。",
    "加载 .zip、.ani、.cur 并分别分配角色。",
    "社区发布和贡献功能尚未开放。",
    "防护盾与媒体 / 下载中心",
    "通过 Ghostery 和 uBlock 列表防护，管理媒体和下载。",
    "媒体卡片可前进或后退 10 秒，并为受支持的视频开启画中画。",
    "在工具栏查看最近下载。",
    "演示",
    "标签状态",
    "声音开启",
    "静音",
    "内存上限",
    "暂停",
    "循环",
    "转换",
    "光标角色",
    "箭头",
    "链接",
    "文本",
    "加载",
    "禁止",
    "媒体控制",
    "最近下载",
    "画中画",
    "13 项强大功能"
  ],
  "pt": [
    "Explore, personalize e mantenha o controle: 13 recursos do Cracknostu.",
    "Estado das abas e limite de RAM ao vivo",
    "O botão no canto inferior mostra RAM e áudio de cada aba em tempo real.",
    "Defina um limite em MB por aba; abas elegíveis dormem ao ultrapassá-lo.",
    "Processos compartilhados e mídia ativa afetam a suspensão.",
    "Reprodutor leve e conversor",
    "Reproduza arquivos locais no tema escuro; apenas o arquivo escolhido é transmitido.",
    "Repita uma faixa ou lista; MP4 → MP3/WAV requer ffmpeg.",
    "PNG/WEBP/ICO, JSON ↔ CSV e texto para PDF; conversão ZIP ainda indisponível.",
    "Loja de cursores e atribuição de funções",
    "Personalize cinco funções com mais de 30 pacotes integrados.",
    "Carregue .zip, .ani e .cur e atribua cada função.",
    "Publicações e contribuições da comunidade ainda não estão disponíveis.",
    "Escudo e central de mídia / downloads",
    "Proteção com listas Ghostery e uBlock, mídia e downloads.",
    "Avance ou volte 10 segundos e use PiP em vídeos compatíveis.",
    "Acompanhe downloads recentes na barra de ferramentas.",
    "Demo",
    "Estado das abas",
    "Áudio ligado",
    "Silencioso",
    "Limite de RAM",
    "Pausar",
    "Repetir",
    "Converter",
    "Função do cursor",
    "Seta",
    "Link",
    "Texto",
    "Carregando",
    "Bloqueado",
    "Controle de mídia",
    "Downloads recentes",
    "Imagem em imagem",
    "13 superpoderes"
  ],
  "it": [
    "Esplora, personalizza e mantieni il controllo: 13 funzioni di Cracknostu.",
    "Stato schede e limite RAM in tempo reale",
    "Il pulsante in basso mostra RAM e audio di ogni scheda in tempo reale.",
    "Imposta un limite MB per scheda: quelle idonee vanno in sospensione se superato.",
    "Processi condivisi e media attivi influenzano la sospensione.",
    "Lettore leggero e convertitore",
    "Riproduci file locali nel tema scuro; solo il file scelto viene letto in streaming.",
    "Ripeti brano o lista; MP4 → MP3/WAV richiede ffmpeg.",
    "PNG/WEBP/ICO, JSON ↔ CSV e testo in PDF; conversione ZIP non ancora disponibile.",
    "Negozio cursori e assegnazione ruoli",
    "Personalizza cinque ruoli con oltre 30 pacchetti integrati.",
    "Carica .zip, .ani e .cur e assegna ogni ruolo.",
    "Pubblicazione e contributi della comunità non sono ancora disponibili.",
    "Scudo e centro media / download",
    "Protezione con liste Ghostery e uBlock, media e download.",
    "Salta di 10 secondi e usa PiP sui video supportati.",
    "Segui i download recenti dalla barra degli strumenti.",
    "Demo",
    "Stato schede",
    "Audio attivo",
    "Silenzioso",
    "Limite RAM",
    "Pausa",
    "Ripeti",
    "Converti",
    "Ruolo cursore",
    "Freccia",
    "Link",
    "Testo",
    "Caricamento",
    "Vietato",
    "Controllo media",
    "Download recenti",
    "Immagine nell'immagine",
    "13 superpoteri"
  ],
  "az": [
    "Kəşf et və fərdiləşdir: Cracknostu-nun 13 xüsusiyyəti nəzarətindədir.",
    "Canlı vərəq vəziyyəti və RAM limiti",
    "Sol altdakı düymə hər vərəqin RAM və səs vəziyyətini canlı göstərir.",
    "Hər vərəqə MB limiti qoy; həddi aşan uyğun vərəqlər yuxuya keçir.",
    "Ortaq proseslər və aktiv media yuxu qərarına təsir edir.",
    "Az RAM istifadə edən media pleyeri və çevirici",
    "Yerli faylları tünd pleyerdə aç; yalnız seçilmiş fayl axınla oxunur.",
    "Bir parçanı və ya siyahını təkrarla; MP4 → MP3/WAV üçün ffmpeg lazımdır.",
    "PNG/WEBP/ICO, JSON ↔ CSV və mətndən PDF dəstəklənir; ZIP çevirmə hələ yoxdur.",
    "Kursor mağazası və rol təyinatı",
    "30-dan çox daxili paketlə beş kursor rolunu dəyiş.",
    ".zip, .ani, .cur yüklə və rolları ayrıca təyin et.",
    "İcma yayımı və töhfələr hələ mövcud deyil.",
    "Qalxan və media / yükləmə mərkəzi",
    "Ghostery və uBlock siyahıları ilə qorunma, media və yükləmələr.",
    "10 saniyə irəli və geri keç; uyğun videoda PiP aç.",
    "Son yükləmələri alətlər panelində izlə.",
    "Demo",
    "Vərəq vəziyyəti",
    "Səs açıq",
    "Səssiz",
    "RAM limiti",
    "Fasilə",
    "Təkrarla",
    "Çevir",
    "Kursor rolu",
    "Ox",
    "Keçid",
    "Mətn",
    "Yüklənir",
    "Qadağan",
    "Media idarəsi",
    "Son yükləmələr",
    "Şəkil içində şəkil",
    "13 super güc"
  ],
  "hi": [
    "खोजें, अनुकूलित करें और नियंत्रण रखें: Cracknostu की 13 सुविधाएँ।",
    "लाइव टैब स्थिति और RAM सीमा",
    "नीचे बाएँ बटन से हर टैब की RAM और ध्वनि स्थिति देखें।",
    "हर टैब के लिए MB सीमा तय करें; सीमा पार करने पर योग्य टैब सो जाते हैं।",
    "साझा प्रक्रियाएँ और सक्रिय मीडिया स्लीप निर्णय को प्रभावित करते हैं।",
    "कम RAM मीडिया प्लेयर और कन्वर्टर",
    "डार्क प्लेयर में स्थानीय फ़ाइल चलाएँ; केवल चुनी गई फ़ाइल स्ट्रीम होती है।",
    "एक ट्रैक या सूची दोहराएँ; MP4 → MP3/WAV के लिए ffmpeg चाहिए।",
    "PNG/WEBP/ICO, JSON ↔ CSV और टेक्स्ट से PDF समर्थित; ZIP रूपांतरण अभी उपलब्ध नहीं।",
    "कर्सर स्टोर और भूमिका निर्धारण",
    "30 से अधिक अंतर्निहित पैक से पाँच कर्सर भूमिकाएँ बदलें।",
    ".zip, .ani और .cur लोड करके हर भूमिका अलग चुनें।",
    "समुदाय प्रकाशन और योगदान अभी उपलब्ध नहीं हैं।",
    "शील्ड और मीडिया / डाउनलोड केंद्र",
    "Ghostery और uBlock सूचियों से सुरक्षा तथा मीडिया और डाउनलोड।",
    "10 सेकंड आगे या पीछे जाएँ और समर्थित वीडियो पर PiP चलाएँ।",
    "टूलबार पैनल में हाल के डाउनलोड देखें।",
    "डेमो",
    "टैब स्थिति",
    "आवाज़ चालू",
    "मौन",
    "RAM सीमा",
    "रोकें",
    "दोहराएँ",
    "बदलें",
    "कर्सर भूमिका",
    "तीर",
    "लिंक",
    "टेक्स्ट",
    "लोड हो रहा है",
    "वर्जित",
    "मीडिया नियंत्रण",
    "हाल के डाउनलोड",
    "पिक्चर इन पिक्चर",
    "13 खूबियाँ"
  ],
  "id": [
    "Jelajahi dan sesuaikan 13 fitur Cracknostu dengan kendali Anda.",
    "Status Tab dan Batas RAM Langsung",
    "Tombol kiri bawah menampilkan RAM dan suara setiap tab secara langsung.",
    "Tetapkan batas MB per tab; tab yang memenuhi syarat tidur saat terlampaui.",
    "Proses bersama dan media aktif memengaruhi keputusan tidur.",
    "Pemutar Media Hemat RAM dan Konverter",
    "Putar berkas lokal dengan tema gelap; hanya berkas terpilih yang dialirkan.",
    "Ulangi satu lagu atau daftar; MP4 → MP3/WAV memerlukan ffmpeg.",
    "PNG/WEBP/ICO, JSON ↔ CSV dan teks ke PDF didukung; konversi ZIP belum tersedia.",
    "Toko Kursor dan Pemetaan Peran",
    "Sesuaikan lima peran kursor dengan lebih dari 30 paket bawaan.",
    "Muat .zip, .ani dan .cur lalu tetapkan setiap peran.",
    "Penerbitan dan kontribusi komunitas belum tersedia.",
    "Perisai dan Pusat Media / Unduhan",
    "Perlindungan daftar Ghostery dan uBlock, media dan unduhan.",
    "Lompat 10 detik dan gunakan PiP pada video yang didukung.",
    "Pantau unduhan terbaru di panel bilah alat.",
    "Demo",
    "Status Tab",
    "Suara aktif",
    "Senyap",
    "Batas RAM",
    "Jeda",
    "Ulangi",
    "Konversi",
    "Peran kursor",
    "Panah",
    "Tautan",
    "Teks",
    "Memuat",
    "Dilarang",
    "Kontrol Media",
    "Unduhan Terbaru",
    "Gambar dalam gambar",
    "13 keunggulan"
  ],
  "pl": [
    "Odkrywaj i dostosowuj: 13 funkcji Cracknostu pod Twoją kontrolą.",
    "Stan kart i limit RAM na żywo",
    "Przycisk w lewym dolnym rogu pokazuje RAM i dźwięk każdej karty.",
    "Ustaw limit MB dla karty; kwalifikujące się karty zasną po przekroczeniu.",
    "Wspólne procesy i aktywne multimedia wpływają na usypianie.",
    "Lekki odtwarzacz i konwerter",
    "Odtwarzaj lokalne pliki w ciemnym motywie; strumieniowany jest tylko wybrany plik.",
    "Powtarzaj utwór lub listę; MP4 → MP3/WAV wymaga ffmpeg.",
    "Obsługa PNG/WEBP/ICO, JSON ↔ CSV i tekstu do PDF; konwersji ZIP jeszcze nie ma.",
    "Sklep kursorów i przypisywanie ról",
    "Dostosuj pięć ról dzięki ponad 30 wbudowanym pakietom.",
    "Wczytaj .zip, .ani i .cur oraz przypisz role osobno.",
    "Publikacje i wkład społeczności nie są jeszcze dostępne.",
    "Tarcza i centrum multimediów / pobierania",
    "Ochrona listami Ghostery i uBlock oraz multimedia i pobieranie.",
    "Przewijaj o 10 sekund i używaj PiP dla obsługiwanych filmów.",
    "Śledź ostatnie pobrania w panelu paska narzędzi.",
    "Demo",
    "Stan kart",
    "Dźwięk włączony",
    "Cisza",
    "Limit RAM",
    "Pauza",
    "Powtarzaj",
    "Konwertuj",
    "Rola kursora",
    "Strzałka",
    "Link",
    "Tekst",
    "Ładowanie",
    "Zabronione",
    "Sterowanie mediami",
    "Ostatnie pobrania",
    "Obraz w obrazie",
    "13 supermocy"
  ],
  "uk": [
    "Досліджуйте й налаштовуйте: 13 можливостей Cracknostu під вашим контролем.",
    "Стан вкладок і ліміт RAM наживо",
    "Кнопка внизу ліворуч показує пам’ять і звук кожної вкладки.",
    "Задайте ліміт МБ для вкладки: відповідні вкладки заснуть після перевищення.",
    "Спільні процеси й активне медіа впливають на перехід у сон.",
    "Легкий медіаплеєр і конвертер",
    "Темний плеєр локально читає лише вибраний файл.",
    "Повтор треку або списку; для MP4 → MP3/WAV потрібен ffmpeg.",
    "PNG/WEBP/ICO, JSON ↔ CSV і текст у PDF; перетворення ZIP поки немає.",
    "Магазин курсорів і призначення ролей",
    "Налаштуйте п’ять ролей за допомогою понад 30 вбудованих наборів.",
    "Завантажуйте .zip, .ani та .cur і призначайте кожну роль.",
    "Публікації та внески спільноти поки недоступні.",
    "Захист і центр медіа / завантажень",
    "Захист списками Ghostery та uBlock, медіа і завантаження.",
    "Перемотуйте на 10 секунд і вмикайте PiP для підтримуваного відео.",
    "Стежте за останніми завантаженнями на панелі інструментів.",
    "Демо",
    "Стан вкладок",
    "Звук увімкнено",
    "Тиша",
    "Ліміт RAM",
    "Пауза",
    "Повтор",
    "Перетворити",
    "Роль курсора",
    "Стрілка",
    "Посилання",
    "Текст",
    "Завантаження",
    "Заборонено",
    "Керування медіа",
    "Останні завантаження",
    "Картинка в картинці",
    "13 суперсил"
  ],
  "nl": [
    "Ontdek en personaliseer: 13 functies van Cracknostu onder jouw controle.",
    "Live tabstatus en RAM-limiet",
    "De knop linksonder toont RAM en geluid van elk tabblad live.",
    "Stel per tabblad een MB-limiet in; geschikte tabbladen slapen bij overschrijding.",
    "Gedeelde processen en actieve media beïnvloeden de slaapstand.",
    "Zuinigere mediaspeler en converter",
    "Speel lokale bestanden in een donkere speler; alleen het gekozen bestand wordt gestreamd.",
    "Herhaal één nummer of de lijst; MP4 → MP3/WAV vereist ffmpeg.",
    "PNG/WEBP/ICO, JSON ↔ CSV en tekst naar PDF; ZIP-conversie is nog niet beschikbaar.",
    "Cursorwinkel en roltoewijzing",
    "Pas vijf cursorrollen aan met meer dan 30 ingebouwde pakketten.",
    "Laad .zip, .ani en .cur en wijs elke rol afzonderlijk toe.",
    "Publicatie en bijdragen van de gemeenschap zijn nog niet beschikbaar.",
    "Schild en media- / downloadcentrum",
    "Bescherming met Ghostery- en uBlock-lijsten, media en downloads.",
    "Spring 10 seconden en gebruik PiP bij ondersteunde video's.",
    "Bekijk recente downloads in het werkbalkpaneel.",
    "Demo",
    "Tabstatus",
    "Geluid aan",
    "Stil",
    "RAM-limiet",
    "Pauze",
    "Herhalen",
    "Converteren",
    "Cursorrol",
    "Pijl",
    "Link",
    "Tekst",
    "Laden",
    "Verboden",
    "Mediabediening",
    "Recente downloads",
    "Beeld in beeld",
    "13 superkrachten"
  ],
  "sv": [
    "Utforska och anpassa: 13 funktioner i Cracknostu under din kontroll.",
    "Flikstatus och RAM-gräns i realtid",
    "Knappen nere till vänster visar varje fliks RAM och ljudstatus.",
    "Ange en MB-gräns per flik; lämpliga flikar försätts i vila vid överskridande.",
    "Delade processer och aktiv media påverkar viloläget.",
    "Minneseffektiv mediaspelare och konverterare",
    "Spela lokala filer i en mörk spelare; bara den valda filen strömmas.",
    "Upprepa ett spår eller listan; MP4 → MP3/WAV kräver ffmpeg.",
    "PNG/WEBP/ICO, JSON ↔ CSV och text till PDF stöds; ZIP-konvertering saknas ännu.",
    "Markörbutik och rollfördelning",
    "Anpassa fem markörroller med över 30 inbyggda paket.",
    "Läs in .zip, .ani och .cur och tilldela varje roll.",
    "Publicering och bidrag från gemenskapen finns inte ännu.",
    "Skydd och media- / nedladdningscenter",
    "Skydd med Ghostery- och uBlock-listor, media och nedladdningar.",
    "Hoppa 10 sekunder och använd PiP för video som stöds.",
    "Se senaste nedladdningarna i verktygsfältet.",
    "Demo",
    "Flikstatus",
    "Ljud på",
    "Tyst",
    "RAM-gräns",
    "Pausa",
    "Upprepa",
    "Konvertera",
    "Markörroll",
    "Pil",
    "Länk",
    "Text",
    "Laddar",
    "Förbjudet",
    "Mediakontroll",
    "Senaste nedladdningar",
    "Bild i bild",
    "13 superkrafter"
  ],
  "no": [
    "Utforsk og tilpass: 13 Cracknostu-funksjoner under din kontroll.",
    "Direkte fanestatus og RAM-grense",
    "Knappen nederst til venstre viser RAM og lydstatus for hver fane.",
    "Sett en MB-grense per fane; egnede faner hviler når grensen overskrides.",
    "Delte prosesser og aktive medier påvirker hvileavgjørelsen.",
    "Minnelett mediespiller og konverterer",
    "Spill lokale filer i mørk drakt; bare den valgte filen strømmes.",
    "Gjenta ett spor eller listen; MP4 → MP3/WAV krever ffmpeg.",
    "PNG/WEBP/ICO, JSON ↔ CSV og tekst til PDF støttes; ZIP-konvertering finnes ikke ennå.",
    "Markørbutikk og rolletildeling",
    "Tilpass fem markørroller med over 30 innebygde pakker.",
    "Last inn .zip, .ani og .cur og tildel hver rolle.",
    "Publisering og bidrag fra fellesskapet er ikke tilgjengelig ennå.",
    "Skjold og medie- / nedlastingssenter",
    "Beskyttelse med Ghostery- og uBlock-lister, medier og nedlastinger.",
    "Hopp 10 sekunder og bruk PiP på støttet video.",
    "Følg nylige nedlastinger i verktøylinjen.",
    "Demo",
    "Fanestatus",
    "Lyd på",
    "Stille",
    "RAM-grense",
    "Pause",
    "Gjenta",
    "Konverter",
    "Markørrolle",
    "Pil",
    "Lenke",
    "Tekst",
    "Laster",
    "Forbudt",
    "Mediekontroll",
    "Nylige nedlastinger",
    "Bilde i bilde",
    "13 superkrefter"
  ],
  "fi": [
    "Tutustu ja muokkaa: 13 Cracknostu-ominaisuutta hallinnassasi.",
    "Välilehtien reaaliaikainen tila ja RAM-raja",
    "Vasemman alakulman painike näyttää välilehtien RAM- ja äänitiedot.",
    "Aseta välilehtikohtainen MB-raja; sopivat välilehdet siirtyvät lepoon sen ylittyessä.",
    "Jaetut prosessit ja aktiivinen media vaikuttavat lepotilaan.",
    "Vähämuistinen mediasoitin ja muunnin",
    "Toista paikallisia tiedostoja tummassa soittimessa; vain valittu tiedosto luetaan virtana.",
    "Toista kappale tai lista; MP4 → MP3/WAV vaatii ffmpeg-ohjelman.",
    "PNG/WEBP/ICO, JSON ↔ CSV ja teksti PDF:ksi; ZIP-muunnosta ei vielä ole.",
    "Osoitinkauppa ja roolien määritys",
    "Muokkaa viittä osoitinroolia yli 30 sisäänrakennetulla paketilla.",
    "Lataa .zip, .ani ja .cur ja määritä roolit erikseen.",
    "Yhteisön julkaisut ja osallistuminen eivät ole vielä saatavilla.",
    "Suoja ja media- / latauskeskus",
    "Ghostery- ja uBlock-listojen suoja sekä media ja lataukset.",
    "Siirry 10 sekuntia ja käytä PiP-tilaa tuetuissa videoissa.",
    "Seuraa viimeisimpiä latauksia työkalupalkissa.",
    "Demo",
    "Välilehtien tila",
    "Ääni päällä",
    "Äänetön",
    "RAM-raja",
    "Tauko",
    "Toista uudelleen",
    "Muunna",
    "Osoittimen rooli",
    "Nuoli",
    "Linkki",
    "Teksti",
    "Ladataan",
    "Kielletty",
    "Median hallinta",
    "Viimeisimmät lataukset",
    "Kuva kuvassa",
    "13 supervoimaa"
  ],
  "el": [
    "Εξερεύνησε και προσάρμοσε: 13 λειτουργίες Cracknostu υπό τον έλεγχό σου.",
    "Ζωντανή κατάσταση καρτελών και όριο RAM",
    "Το κουμπί κάτω αριστερά δείχνει τη RAM και τον ήχο κάθε καρτέλας.",
    "Όρισε όριο MB ανά καρτέλα· οι κατάλληλες κοιμούνται όταν το υπερβούν.",
    "Κοινές διεργασίες και ενεργά μέσα επηρεάζουν την αναστολή.",
    "Ελαφρύ πρόγραμμα πολυμέσων και μετατροπέας",
    "Παίξε τοπικά αρχεία σε σκούρο περιβάλλον· διαβάζεται μόνο το επιλεγμένο αρχείο.",
    "Επανάληψη κομματιού ή λίστας· MP4 → MP3/WAV απαιτεί ffmpeg.",
    "PNG/WEBP/ICO, JSON ↔ CSV και κείμενο σε PDF· η μετατροπή ZIP δεν διατίθεται ακόμη.",
    "Κατάστημα δεικτών και ανάθεση ρόλων",
    "Προσάρμοσε πέντε ρόλους με πάνω από 30 ενσωματωμένα πακέτα.",
    "Φόρτωσε .zip, .ani και .cur και ανάθεσε κάθε ρόλο.",
    "Οι δημοσιεύσεις και συνεισφορές της κοινότητας δεν διατίθενται ακόμη.",
    "Ασπίδα και κέντρο πολυμέσων / λήψεων",
    "Προστασία με λίστες Ghostery και uBlock, πολυμέσα και λήψεις.",
    "Μετακινήσου 10 δευτερόλεπτα και χρησιμοποίησε PiP σε υποστηριζόμενο βίντεο.",
    "Δες πρόσφατες λήψεις στη γραμμή εργαλείων.",
    "Επίδειξη",
    "Κατάσταση καρτελών",
    "Ήχος ενεργός",
    "Σίγαση",
    "Όριο RAM",
    "Παύση",
    "Επανάληψη",
    "Μετατροπή",
    "Ρόλος δείκτη",
    "Βέλος",
    "Σύνδεσμος",
    "Κείμενο",
    "Φόρτωση",
    "Απαγορεύεται",
    "Έλεγχος πολυμέσων",
    "Πρόσφατες λήψεις",
    "Εικόνα σε εικόνα",
    "13 υπερδυνάμεις"
  ],
  "fa": [
    "کاوش و شخصی‌سازی کنید: ۱۳ قابلیت Cracknostu در اختیار شماست.",
    "وضعیت زندهٔ زبانه‌ها و محدودیت RAM",
    "دکمهٔ پایین سمت چپ حافظه و صدای هر زبانه را زنده نشان می‌دهد.",
    "برای هر زبانه سقف مگابایت تعیین کنید؛ زبانه‌های واجد شرایط با عبور از آن می‌خوابند.",
    "پردازه‌های مشترک و رسانهٔ فعال بر خواب تأثیر دارند.",
    "پخش‌کنندهٔ کم‌مصرف و مبدل رسانه",
    "فایل محلی را در پخش‌کنندهٔ تیره باز کنید؛ فقط فایل انتخابی جریانی خوانده می‌شود.",
    "تکرار یک قطعه یا فهرست؛ MP4 → MP3/WAV به ffmpeg نیاز دارد.",
    "PNG/WEBP/ICO، ‏JSON ↔ CSV و متن به PDF پشتیبانی می‌شوند؛ تبدیل ZIP هنوز موجود نیست.",
    "فروشگاه نشانگر و تعیین نقش",
    "پنج نقش نشانگر را با بیش از ۳۰ بستهٔ داخلی تنظیم کنید.",
    "فایل‌های .zip، .ani و .cur را بارگذاری و نقش‌ها را جداگانه تعیین کنید.",
    "انتشار و مشارکت جامعه هنوز در دسترس نیست.",
    "سپر و مرکز رسانه / دانلود",
    "محافظت با فهرست‌های Ghostery و uBlock همراه با رسانه و دانلود.",
    "۱۰ ثانیه جلو یا عقب بروید و برای ویدئوی پشتیبانی‌شده PiP را باز کنید.",
    "دانلودهای اخیر را در نوار ابزار ببینید.",
    "نمایش",
    "وضعیت زبانه‌ها",
    "صدا روشن",
    "بی‌صدا",
    "سقف RAM",
    "مکث",
    "تکرار",
    "تبدیل",
    "نقش نشانگر",
    "پیکان",
    "پیوند",
    "متن",
    "در حال بارگذاری",
    "ممنوع",
    "کنترل رسانه",
    "دانلودهای اخیر",
    "تصویر در تصویر",
    "۱۳ قابلیت"
  ],
  "vi": [
    "Khám phá và tùy chỉnh: 13 tính năng Cracknostu trong tầm kiểm soát.",
    "Trạng thái thẻ trực tiếp và giới hạn RAM",
    "Nút góc dưới trái hiển thị RAM và âm thanh của từng thẻ theo thời gian thực.",
    "Đặt giới hạn MB cho từng thẻ; thẻ đủ điều kiện sẽ ngủ khi vượt giới hạn.",
    "Tiến trình dùng chung và phương tiện đang phát ảnh hưởng đến chế độ ngủ.",
    "Trình phát ít tốn RAM và bộ chuyển đổi",
    "Phát tệp cục bộ trong giao diện tối; chỉ tệp đã chọn được đọc theo luồng.",
    "Lặp một bài hoặc danh sách; MP4 → MP3/WAV cần ffmpeg.",
    "Hỗ trợ PNG/WEBP/ICO, JSON ↔ CSV và văn bản sang PDF; chưa hỗ trợ chuyển đổi ZIP.",
    "Cửa hàng con trỏ và gán vai trò",
    "Tùy chỉnh năm vai trò với hơn 30 bộ tích hợp.",
    "Tải .zip, .ani và .cur rồi gán từng vai trò.",
    "Xuất bản và đóng góp cộng đồng chưa khả dụng.",
    "Lá chắn và trung tâm phương tiện / tải xuống",
    "Bảo vệ bằng danh sách Ghostery và uBlock cùng phương tiện và tải xuống.",
    "Tua 10 giây và dùng PiP cho video được hỗ trợ.",
    "Theo dõi tải xuống gần đây trên thanh công cụ.",
    "Bản thử",
    "Trạng thái thẻ",
    "Có âm thanh",
    "Im lặng",
    "Giới hạn RAM",
    "Tạm dừng",
    "Lặp lại",
    "Chuyển đổi",
    "Vai trò con trỏ",
    "Mũi tên",
    "Liên kết",
    "Văn bản",
    "Đang tải",
    "Cấm",
    "Điều khiển phương tiện",
    "Tải xuống gần đây",
    "Hình trong hình",
    "13 tính năng"
  ],
  "th": [
    "สำรวจและปรับแต่ง 13 ความสามารถของ Cracknostu ได้ตามต้องการ",
    "สถานะแท็บสดและขีดจำกัด RAM",
    "ปุ่มมุมล่างซ้ายแสดง RAM และสถานะเสียงของแต่ละแท็บแบบสด",
    "กำหนดขีดจำกัด MB ต่อแท็บ แท็บที่เข้าเกณฑ์จะพักเมื่อเกินขีดจำกัด",
    "โปรเซสที่ใช้ร่วมกันและสื่อที่กำลังเล่นมีผลต่อการพัก",
    "เครื่องเล่นสื่อใช้ RAM น้อยและตัวแปลง",
    "เล่นไฟล์ในเครื่องด้วยธีมมืด โดยอ่านแบบสตรีมเฉพาะไฟล์ที่เลือก",
    "เล่นซ้ำหนึ่งเพลงหรือทั้งรายการ; MP4 → MP3/WAV ต้องใช้ ffmpeg",
    "รองรับ PNG/WEBP/ICO, JSON ↔ CSV และข้อความเป็น PDF; ยังไม่รองรับการแปลง ZIP",
    "ร้านเคอร์เซอร์และกำหนดบทบาท",
    "ปรับแต่งเคอร์เซอร์ห้าบทบาทด้วยแพ็กในตัวกว่า 30 ชุด",
    "โหลด .zip, .ani และ .cur แล้วกำหนดแต่ละบทบาท",
    "การเผยแพร่และการมีส่วนร่วมของชุมชนยังไม่พร้อมใช้งาน",
    "โล่และศูนย์สื่อ / ดาวน์โหลด",
    "ป้องกันด้วยรายการ Ghostery และ uBlock พร้อมจัดการสื่อและดาวน์โหลด",
    "ข้าม 10 วินาทีและใช้ PiP กับวิดีโอที่รองรับ",
    "ดูการดาวน์โหลดล่าสุดในแถบเครื่องมือ",
    "สาธิต",
    "สถานะแท็บ",
    "เปิดเสียง",
    "เงียบ",
    "ขีดจำกัด RAM",
    "หยุดชั่วคราว",
    "เล่นซ้ำ",
    "แปลง",
    "บทบาทเคอร์เซอร์",
    "ลูกศร",
    "ลิงก์",
    "ข้อความ",
    "กำลังโหลด",
    "ห้าม",
    "ควบคุมสื่อ",
    "ดาวน์โหลดล่าสุด",
    "ภาพซ้อนภาพ",
    "13 ความสามารถ"
  ]
};
  Object.entries(SHOWCASE).forEach(([code, values]) => {
    SHOWCASE_KEYS.forEach((key, i) => { ALL[code]["show." + key] = values[i]; });
    ALL[code]["site.features.eyebrow"] = ALL[code]["show.power"];
  });
  const SHOWCASE_STATE = {"tr": ["Uyuyor", "Oynat"], "en": ["Sleeping", "Play"], "de": ["Schläft", "Abspielen"], "fr": ["En veille", "Lire"], "es": ["En reposo", "Reproducir"], "ru": ["Спит", "Воспроизвести"], "ar": ["نائم", "تشغيل"], "ja": ["休止中", "再生"], "ko": ["절전 중", "재생"], "zh": ["休眠中", "播放"], "pt": ["Em repouso", "Reproduzir"], "it": ["In sospensione", "Riproduci"], "az": ["Yuxuda", "Oynat"], "hi": ["सो रहा है", "चलाएँ"], "id": ["Tidur", "Putar"], "pl": ["Uśpiona", "Odtwórz"], "uk": ["Спить", "Відтворити"], "nl": ["Slaapt", "Afspelen"], "sv": ["Vilar", "Spela"], "no": ["Hviler", "Spill av"], "fi": ["Lepotilassa", "Toista"], "el": ["Σε αναστολή", "Αναπαραγωγή"], "fa": ["در خواب", "پخش"], "vi": ["Đang ngủ", "Phát"], "th": ["กำลังพัก", "เล่น"]};
  Object.entries(SHOWCASE_STATE).forEach(([code, values]) => { ALL[code]["show.sleep"] = values[0]; ALL[code]["show.play"] = values[1]; });
  const SHOWCASE_ADDRESS_NOTE = {"tr": "Demo adresi; uygulamada ayrı bir sayfa değil.", "en": "Illustrative address; not a separate app page.", "de": "Beispieladresse; keine eigene App-Seite.", "fr": "Adresse illustrative, sans page dédiée dans l’application.", "es": "Dirección ilustrativa; no es una página independiente de la aplicación.", "ru": "Условный адрес; отдельной страницы в приложении нет.", "ar": "عنوان توضيحي؛ ليست صفحة مستقلة في التطبيق.", "ja": "デモ用のアドレスです。アプリ内の独立したページではありません。", "ko": "예시 주소이며 앱의 별도 페이지가 아닙니다.", "zh": "此地址仅供演示，并非应用内的独立页面。", "pt": "Endereço ilustrativo; não é uma página separada do aplicativo.", "it": "Indirizzo illustrativo; non è una pagina separata dell’app.", "az": "Nümayiş ünvanıdır; tətbiqdə ayrıca səhifə deyil.", "hi": "उदाहरण पता; ऐप में अलग पृष्ठ नहीं है।", "id": "Alamat ilustrasi; bukan halaman aplikasi terpisah.", "pl": "Adres poglądowy; to nie jest osobna strona aplikacji.", "uk": "Умовна адреса; окремої сторінки в застосунку немає.", "nl": "Voorbeeldadres; geen aparte pagina in de app.", "sv": "Exempeladress; ingen separat sida i appen.", "no": "Eksempeladresse; ingen egen side i appen.", "fi": "Esimerkkiosoite; ei erillistä sivua sovelluksessa.", "el": "Ενδεικτική διεύθυνση, όχι ξεχωριστή σελίδα στην εφαρμογή.", "fa": "نشانی نمایشی است و صفحهٔ جداگانه‌ای در برنامه نیست.", "vi": "Địa chỉ minh họa; không phải trang riêng trong ứng dụng.", "th": "ที่อยู่สำหรับสาธิต ไม่ใช่หน้าแยกในแอป"};
  Object.entries(SHOWCASE_ADDRESS_NOTE).forEach(([code, text]) => { ALL[code]["show.addressNote"] = text; });
  const META = [
    ["tr", "Türkçe", "Turkish", "ltr"],
    ["en", "English", "English", "ltr"],
    ["de", "Deutsch", "German", "ltr"],
    ["fr", "Français", "French", "ltr"],
    ["es", "Español", "Spanish", "ltr"],
    ["ru", "Русский", "Russian", "ltr"],
    ["ar", "العربية", "Arabic", "rtl"],
    ["ja", "日本語", "Japanese", "ltr"],
    ["ko", "한국어", "Korean", "ltr"],
    ["zh", "简体中文", "Chinese (Simplified)", "ltr"],
    ["pt", "Português", "Portuguese", "ltr"],
    ["it", "Italiano", "Italian", "ltr"],
    ["az", "Azərbaycanca", "Azerbaijani", "ltr"],
    ["hi", "हिन्दी", "Hindi", "ltr"],
    ["id", "Bahasa Indonesia", "Indonesian", "ltr"],
    ["pl", "Polski", "Polish", "ltr"],
    ["uk", "Українська", "Ukrainian", "ltr"],
    ["nl", "Nederlands", "Dutch", "ltr"],
    ["sv", "Svenska", "Swedish", "ltr"],
    ["no", "Norsk", "Norwegian", "ltr"],
    ["fi", "Suomi", "Finnish", "ltr"],
    ["el", "Ελληνικά", "Greek", "ltr"],
    ["fa", "فارسی", "Persian", "rtl"],
    ["vi", "Tiếng Việt", "Vietnamese", "ltr"],
    ["th", "ไทย", "Thai", "ltr"],
  ].map(([code, native, english, dir]) => ({ code, native, english, dir }));
  const STORAGE_KEY = "cracknostu.site.language.v1";
  const CODE_SET = new Set(META.map((item) => item.code));
  const RTL = new Set(META.filter((item) => item.dir === "rtl").map((item) => item.code));
  let current = "tr";

  function normalize(tag) {
    const raw = String(tag || "").trim().toLowerCase().replace(/_/g, "-");
    if (!raw) return null;
    if (raw === "nb" || raw === "nn" || raw.startsWith("nb-") || raw.startsWith("nn-")) return "no";
    if (raw === "in" || raw.startsWith("in-")) return "id";
    if (raw.startsWith("zh")) return "zh";
    if (raw.startsWith("pt")) return "pt";
    const base = raw.split("-")[0];
    return CODE_SET.has(base) ? base : null;
  }

  function detect() {
    try {
      const saved = normalize(window.localStorage.getItem(STORAGE_KEY));
      if (saved) return saved;
    } catch (error) { /* depolama kapalı */ }
    const list = Array.isArray(navigator.languages) ? navigator.languages : [];
    for (const tag of [...list, navigator.language]) {
      const code = normalize(tag);
      if (code) return code;
    }
    return "en";
  }

  function translate(code, key, vars) {
    const dict = ALL[code] || DICTS;
    let text = dict[key] || DICTS[key] || TR[key] || key;
    if (vars) {
      text = text.replace(/\{(\w+)\}/g, (match, name) => (vars[name] === undefined ? match : String(vars[name])));
    }
    return text;
  }

  function t(key, vars) {
    return translate(current, key, vars);
  }

  function apply(root) {
    const scope = root || document;
    scope.querySelectorAll("[data-i18n]").forEach((node) => {
      node.textContent = t(node.getAttribute("data-i18n"));
    });
    scope.querySelectorAll("[data-i18n-html]").forEach((node) => {
      node.innerHTML = t(node.getAttribute("data-i18n-html"));
    });
    scope.querySelectorAll("[data-i18n-placeholder]").forEach((node) => {
      node.setAttribute("placeholder", t(node.getAttribute("data-i18n-placeholder")));
    });
    scope.querySelectorAll("[data-i18n-aria]").forEach((node) => {
      node.setAttribute("aria-label", t(node.getAttribute("data-i18n-aria")));
    });
    scope.querySelectorAll("[data-i18n-title]").forEach((node) => {
      node.setAttribute("title", t(node.getAttribute("data-i18n-title")));
    });
    document.documentElement.lang = current;
    document.documentElement.dir = RTL.has(current) ? "rtl" : "ltr";
    document.dispatchEvent(new CustomEvent("cracknostu:language", { detail: { language: current } }));
  }

  function setLanguage(code, options) {
    const next = CODE_SET.has(code) ? code : "en";
    current = next;
    try { window.localStorage.setItem(STORAGE_KEY, next); } catch (error) { /* yoksay */ }
    apply(document);
    updatePicker();
    if (!(options && options.silent)) {
      document.dispatchEvent(new CustomEvent("cracknostu:languagechange", { detail: { language: next } }));
    }
  }

  function esc(text) {
    return String(text).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }

  let picker = null;
  function buildPicker() {
    const nav = document.querySelector(".nav-links");
    if (!nav || nav.querySelector("[data-lang-picker]")) return;
    picker = document.createElement("div");
    picker.className = "lang-picker";
    picker.setAttribute("data-lang-picker", "");
    picker.innerHTML = `
      <button class="lang-toggle" type="button" aria-haspopup="listbox" aria-expanded="false">
        <span aria-hidden="true">🌐</span><b data-lang-label></b>
      </button>
      <div class="lang-pop" role="dialog" aria-label="Language" hidden>
        <label class="lang-search">
          <span aria-hidden="true">🔎</span>
          <input type="search" autocomplete="off" data-lang-search aria-label="Search language" />
        </label>
        <ul class="lang-list" role="listbox" data-lang-list></ul>
      </div>`;
    nav.insertBefore(picker, nav.firstChild);
    const toggle = picker.querySelector(".lang-toggle");
    const pop = picker.querySelector(".lang-pop");
    const input = picker.querySelector("[data-lang-search]");
    const close = () => {
      pop.hidden = true;
      toggle.setAttribute("aria-expanded", "false");
    };
    toggle.addEventListener("click", () => {
      const open = pop.hidden;
      pop.hidden = !open;
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) {
        input.value = "";
        renderList("");
        window.setTimeout(() => input.focus(), 20);
      }
    });
    input.addEventListener("input", () => renderList(input.value));
    pop.addEventListener("keydown", (event) => {
      if (event.key === "Escape") { close(); toggle.focus(); }
    });
    document.addEventListener("pointerdown", (event) => {
      if (!pop.hidden && !picker.contains(event.target)) close();
    }, true);
    pop.querySelector("[data-lang-list]").addEventListener("click", (event) => {
      const option = event.target.closest("[data-lang-code]");
      if (!option) return;
      setLanguage(option.getAttribute("data-lang-code"));
      close();
      toggle.focus();
    });
    updatePicker();
  }

  function renderList(query) {
    if (!picker) return;
    const needle = String(query || "").trim().toLocaleLowerCase();
    const list = picker.querySelector("[data-lang-list]");
    const input = picker.querySelector("[data-lang-search]");
    const empty = picker.querySelector("[data-lang-empty]");
    input.setAttribute("placeholder", t("settings.languageSearch"));
    input.setAttribute("aria-label", t("settings.languageSearch"));
    const items = META.filter((item) => !needle || `${item.native} ${item.english} ${item.code}`.toLocaleLowerCase().includes(needle));
    list.innerHTML = items.map((item) => `
      <li><button type="button" role="option" data-lang-code="${item.code}" aria-selected="${item.code === current}" dir="${item.dir}">
        <span class="lang-code">${esc(item.code)}</span>
        <span class="lang-native">${esc(item.native)}</span>
        <span class="lang-en">${esc(item.english)}</span>
        ${item.code === current ? '<span class="lang-check" aria-hidden="true">✓</span>' : ""}
      </button></li>`).join("");
    if (empty) empty.remove();
    if (!items.length) {
      const note = document.createElement("li");
      note.className = "lang-empty";
      note.setAttribute("data-lang-empty", "");
      note.textContent = t("language.empty");
      list.appendChild(note);
    }
  }

  function updatePicker() {
    if (!picker) return;
    const meta = META.find((item) => item.code === current) || META[0];
    picker.querySelector("[data-lang-label]").textContent = t("language.button");
    picker.querySelector(".lang-toggle").setAttribute("aria-label", `${t("settings.languageTitle")} — ${meta.native}`);
    renderList(picker.querySelector("[data-lang-search]").value);
  }

  window.CracknostuI18n = {
    languages: META,
    get language() { return current; },
    t,
    setLanguage,
    apply,
    detect,
    normalize,
  };

  function boot() {
    current = detect();
    buildPicker();
    apply(document);
    updatePicker();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();

  document.addEventListener("cracknostu:languagechange", () => {
    // Dinamik metinler (daktilo, indirme algılama) yeniden kurulur.
    const site = window.CracknostuSite || window.cracknostuSite;
    if (site && typeof site.refreshLanguage === "function") site.refreshLanguage();
  });
})();
