Cracknostu tanıtım videosu klasörü
==================================

Özellik vitrini (zikzak bölüm) dört ayrı ekran kaydı bekler. Dosyaları tam
olarak bu adlarla bu klasöre koymanız yeterli; sayfa yeniden yüklendiğinde
videolar otomatik olarak devreye girer ve yer tutucu mini simülasyonlar
kendiliğinden gizlenir.

  demo1.mp4  →  Canlı web stüdyosu (yazı/fotoğraf düzenleme, video arka plan)
  demo2.mp4  →  Gizli dil / yerel kasa (AES-256-GCM + Zeroize)
  demo3.mp4  →  Çevrimdışı site kasası (internet yokken açılan sayfa)
  demo4.mp4  →  Bölünmüş ekran (dikey / yatay / 4'lü ızgara)

Öneriler
--------
• Format: H.264 + AAC, 16:10 en-boy oranı (ör. 1280×800 veya 1440×900).
• Süre: 6–15 saniye, sessiz (ses zaten kapalı oynatılır: muted).
• Boyut: dosya başına 2–4 MB hedefleyin; Cloudflare Pages'te her dosya
  en fazla 25 MB olabilir.
• Sıkıştırma örneği (ffmpeg):
    ffmpeg -i kayit.mov -vf "scale=1280:-2" -c:v libx264 -crf 26 \
           -preset slow -an -movflags +faststart demo1.mp4
• Dosyalar yüklenmezse site hiçbir zaman boş kutu göstermez: ilgili
  özelliğin canlı CSS/JS simülasyonu çalışmaya devam eder.

Not: Videolar depoya eklenmedi; telif/hacim sizin kontrolünüzde kalsın diye
klasör yalnızca bu açıklamayla geliyor.
