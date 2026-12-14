# Cracknostu — tanıtım sitesi

`site/` klasörü **tamamen bağımsız** bir statik sitedir: derleme adımı, paket
yöneticisi veya çerçeve yok. Tarayıcıya `index.html` vermek yeterlidir.

## Cloudflare Pages'e yayınlama

| Ayar | Değer |
| --- | --- |
| Framework preset | **None** |
| Build command | *(boş bırakın)* |
| Build output directory | `site` |
| Root directory (monorepo) | depo kökü |

`cracknostu.pages.dev` adresi bu ayarlarla ilk dağıtımda hazır olur. Alternatif
olarak klasörü doğrudan sürükleyip bırakabilirsiniz:

```bash
npx wrangler pages deploy site --project-name cracknostu
```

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
- Yerel stil ve betiklerin cache anahtarı birlikte **`?v=17`** olmalıdır.

- **10–13**: sekme/RAM, medya, imleç ve kalkan vitrinleri 25 dilde çevrilir;
  düğmeler yalnızca site içi simülasyonu değiştirir. 10 ve 13 adresleri örnektir,
  uygulamada ayrı sayfa değildir. ZIP dönüştürme ve topluluk yayını henüz yoktur.
- Yeni CSS animasyonları ekran dışında ve gizli sekmede durur, azaltılmış hareket
  tercihine uyar; stüdyo görseli fare/dokunma veya yön tuşlarıyla taşınabilir.
