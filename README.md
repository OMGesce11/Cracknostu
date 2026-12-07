# Cracknostu

Cracknostu Dark arayüzüne sahip erken aşama bir Tauri 2 + React + TypeScript prototipi.

## Çalıştırma

Node.js 20+, Rust ve [Tauri 2 sistem bağımlılıkları](https://v2.tauri.app/start/prerequisites/) gereklidir.

```sh
npm ci
npm run dev               # yalnızca arayüz
npm exec tauri dev        # masaüstü uygulaması
npm run build             # TypeScript ve arayüz derlemesi
```

## Mevcut durum ve güvenlik uyarısı

Bu proje henüz bir web tarayıcısı veya gizlilik ürünü **değildir**. Girilen HTTP(S) adreslerinden yaygın takip parametreleri çıkarılır ve bağlantılar sistemin varsayılan tarayıcısında açılır. Görev listesi ve vurgu rengi yerel tarayıcı depolamasına kaydedilir. Ctrl/⌘+K adres çubuğuna odaklanır. Prototip analitik veya uzaktan yazı tipi yüklemez; dış bağlantıları açmak, varsayılan tarayıcının normal ağ davranışına tabidir.

Çevrimdışı kasa, indirme/şifreleme, çoklu webview ve sekmeler, reklam ve izleyici engelleme, parmak izi ve WebRTC koruması, DoH/proxy, izole burner sekmeler, güvenli silme, split view, sekme uyutma ve gelişmiş kişiselleştirme **henüz uygulanmadı**. Bu uygulamaya anonimlik, veri güvenliği veya çevrimdışı erişim için güvenmeyin. Yerel depolama şifreli değildir. Varsayılan tarayıcı tarafından saklanan verileri uygulama silemez.

GitHub Actions masaüstü paketlerini oluşturmaya yönelik bir iş akışı içerir. Android APK ve GitHub Releases yayını henüz kurulmamıştır. İş akışı her platformda doğrulanana kadar kurulum dosyalarının hazır olduğu varsayılmamalıdır.
