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
├── index.html      # tek sayfa (nav, hero, 4 özellik, CTA, footer)
├── style.css       # piksel sanatı, cam efektleri, animasyonlar, responsive
├── app.js          # daktilo, GitHub sayacı, OS algılama, süzülme, demolar
├── assets/         # logo (public/'ten kopya) + Silkscreen woff2 + lisans
└── videos/         # demo1..demo4.mp4 buraya (README.txt açıklar)
```

## Notlar

- **Tailwind CDN yok.** Sıfır derleme ve çevrimdışı çalışma için brief'teki tüm
  ölçüler (sticky/z-50, backdrop-blur-md, min-h-92vh, 1.5px ikonlar, renk
  paleti) `style.css` içinde saf CSS olarak yazıldı. Tek satırla Tailwind Play
  CDN eklemek isterseniz `<head>`e `cdn.tailwindcss.com` betiğini ekleyebilirsiniz;
  mevcut sınıflar çakışmaz.
- Google Fonts başlıklarda Space Grotesk, gövde metninde Inter, kodlarda JetBrains
  Mono ve kısa piksel vurgularında Silkscreen yükler; Silkscreen'in yerel
  `@font-face` yedeği sayesinde CDN kapalıyken de piksel ayrıntıları korunur.
- İndirme sayacı `api.github.com` üzerinden tüm sürümlerin
  `assets[].download_count` toplamını okur. API limiti/CORS hatasında son
  bilinen değeri gösterir, o da yoksa zarif bir “—” durumuna düşer.
- Videolar yoksa her özellik kartı kendi canlı CSS/JS simülasyonunu oynatır;
  `videos/README.txt` dosyaları eklemeyi anlatır.
