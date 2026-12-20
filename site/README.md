# Cracknostu — tanıtım sitesi

`site/` tanıtım sitesi ve uygulamanın üretilmiş web sürümünü bir arada içerir. Böylece mevcut Cloudflare Pages projesi ayar değiştirmeden `site/` klasörünü yayımlayabilir. Web uygulaması `app/` altındadır; kurulu masaüstü uygulamasıyla aynı native yetkilere sahip değildir.

## Cloudflare Pages'e yayınlama

Mevcut ayarları koruyun: framework preset **None**, build command **boş**, build output directory **site**, root directory **depo kökü**. `site/app/` bu sıfır derlemeli dağıtım için özellikle kaynak kontrolünde tutulan çıktıdır. Bir PR'ın birleştirilmesi tek başına yayın durumunun doğrulandığı anlamına gelmez.

Uygulama kaynakları her değiştiğinde web çıktısını yenileyin ve `site/app/` değişikliklerini de aynı PR'a ekleyin:

```bash
npm ci
npm run build:site:snapshot
python3 -m http.server 4173 --directory site
```

Alternatif olarak `npm run build:site`, güncel uygulamayla **site-dist/** çıktısını oluşturur. Pages projesi `site-dist` kullanacak şekilde özel yapılandırılmışsa build komutu `npm ci && npm run build:site` olmalıdır. Üretilen `site-dist/` Git'e alınmaz.

## Dosyalar

```
site/
├── index.html      # tek sayfa (nav, hero, 7 özellik, CTA, footer)
├── style.css       # piksel sanatı, cam efektleri, animasyonlar, responsive
├── app.js          # daktilo, GitHub sayacı, OS algılama, süzülme, demolar
├── assets/         # logo + yerel Press Start 2P WOFF2 + OFL lisansları
└── videos/         # demo1..demo4.mp4 buraya (README.txt açıklar)
```

## Notlar

- **Tailwind CDN yok.** Sıfır derleme ve çevrimdışı çalışma için brief'teki tüm
  ölçüler (sticky/z-50, backdrop-blur-md, min-h-92vh, 1.5px ikonlar, renk
  paleti) `style.css` içinde saf CSS olarak yazıldı. Tek satırla Tailwind Play
  CDN eklemek isterseniz `<head>`e `cdn.tailwindcss.com` betiğini ekleyebilirsiniz;
  mevcut sınıflar çakışmaz.
- **Tek font ailesi:** bütün başlıklar, açıklamalar, listeler, pencere etiketleri
  ve kodlar `'Press Start 2P', monospace` kullanır. Latin ve Türkçe/Latin-ext
  WOFF2 alt kümeleri yerelden yüklenir; Google Fonts/CDN isteği yoktur.
  Dosyalar `@fontsource/press-start-2p@5.3.1` paketinin değiştirilmemiş
  kopyalarıdır; lisans `assets/fonts/PRESS-START-2P-LICENSE.txt` içindedir.
- Daktilonun dört slogan çifti ve üç kapanış cümlesi `4b073ce^:site/app.js`
  sürümünden harfi harfine geri alınmıştır. Dar ekranlarda metin kesilmez,
  satıra sarılır; sloganları sığdırmak için kısaltmayın.
- İndirme sayacı `api.github.com` üzerinden tüm sürümlerin
  `assets[].download_count` toplamını okur. API limiti/CORS hatasında son
  bilinen değeri gösterir, o da yoksa zarif bir “—” durumuna düşer.
- Videolar yoksa her özellik kartı kendi canlı CSS/JS simülasyonunu oynatır;
  `videos/README.txt` dosyaları eklemeyi anlatır.

## Canlı vitrinler ve testler

- Sıra: **01** stüdyo, **02** uzantılar/kişiselleştirme, **03** çevrimdışı kasa,
  **04** bölünmüş ekran, **05** P2P, **06** ortak oda, **07** gizli dil kasası.
  Uzantı ve kasa içerikleri yer değiştirmiştir; hiçbir özellik/kayıt silinmez.
- P2P'nin dosya uçuşu, yüzde ve tamamlanma rozeti aynı JS zaman çizelgesini
  kullanır. Uç noktalar avatar merkezlerinden ölçülür, yeniden boyutlandırmada
  güncellenir. Tamamlanınca `✓ İNDİRİLDİ` yanıp söner ve döngü sıfırlanır.
- Ortak odada iki bağımsız imleç, sabit tıklama noktasından genişleyen halkalar
  ve **üst çubukta** canlı ses ekolayzırı vardır.
- Kasada metin yazılır, her karakter sırayla piksel sembolüne dönüşür, sonra
  kilit mühürlenir. Bu bir **görsel simülasyondur**, sitede şifre kasası açmaz.
- Yeni demolar ekran dışında, gizli sekmede ve video oynarken durur; geri
  gelince süre atlamadan devam eder. `prefers-reduced-motion` tercihinde P2P
  yüzde 0'da, imleçler sabit, kasa mühürlü kalır.
- `npm run test:site`: birebir metin/font/cache kontrolleri ve jsdom'da
  deterministik saatle ara aşamalar, tamamlanma, sıfırlama ve dur/devam testleri.
  `npm run test:session`, site/uygulama kimlik uyumluluğunu ayrıca doğrular.
- Hero/daktilo, iki indirme grubu, 01–10 özellik metinleri ve HAZIRSAN kutusunda
  yazı boyutları, padding ve gap değerleri önceki ölçeğin **%84'üdür** (%16 daha
  kompakt). Mobil `clamp` değerleri de aynı oranda küçülür; font ailesi,
  metinler, demo iç arayüzleri, animasyonlar ve yerleşim sırası değişmez.
- Yerel stil ve betiklerin cache anahtarı birlikte **`?v=18`** olmalıdır.

- **10–13**: sekme/RAM, medya, imleç ve kalkan vitrinleri 25 dilde çevrilir;
  düğmeler yalnızca site içi simülasyonu değiştirir. 10 ve 13 adresleri örnektir,
  uygulamada ayrı sayfa değildir. ZIP dönüştürme ve topluluk yayını henüz yoktur.
- Yeni CSS animasyonları ekran dışında ve gizli sekmede durur, azaltılmış hareket
  tercihine uyar; stüdyo görseli fare/dokunma veya yön tuşlarıyla taşınabilir.

## Web sürümü, kurulum ve entegrasyon

- Web uygulaması izin veren siteleri kısıtlı iframe içinde açar. X-Frame-Options/CSP nedeniyle birçok site açılmaz; kullanıcı bunları normal tarayıcı sekmesinde açabilir. Native reklam kalkanı, uzantılar, Tor, masaüstü dosya sistemi ve diğer native işlemler web'de sağlanmaz.
- Manifest destekli tarayıcılarda menüden uygulama yüklenebilir/ana ekrana eklenebilir; bu bir APK/IPA değildir ve çevrimdışı çalışma garantisi vermez. Mevcut Windows/Linux/Android bağlantıları GitHub'daki son yayımlanmış paketlere gider. iOS IPA henüz yayımlanmamıştır.
- [`integration.js`](integration.js), `webAppUrl(target)` ve kullanıcı eyleminde çağrılacak `openWebApp(target)` sağlar. Örneğin `import { openWebApp } from "https://cracknostu.pages.dev/integration.js";` ve `openWebApp("https://example.com/")`. Adres fragman içinde gönderilir; uygulama yalnız kullanıcı onaylarsa açar. Bu bir sunucu REST API'si değildir, geri veri dönmez. Gizli verileri bağlantıya koymayın.
- Android/iOS mobil bağlantı protokolü ve örnekler için [uygulama entegrasyonu](../docs/app-integration.md).
