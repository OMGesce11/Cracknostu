# Hesapsız imleç başvurusu

Ayrı bir HTTPS Cloudflare Worker projesidir; mevcut site veya uygulama kökeninde
barındırmayın. `wrangler.jsonc` içindeki rate-limit namespace kimliğini hesabınıza
özgü bir değerle değiştirin. Ayrı bir Cloudflare Turnstile widget'ı oluşturup
Worker alan adını izinli alan adlarına ekleyin. `TURNSTILE_SITE_KEY` değerini
Worker ortam değişkeni, `TURNSTILE_SECRET` ve `GITHUB_TOKEN` değerlerini yalnızca
Worker secret olarak ayarlayın. GitHub yetkisini yalnız `Cracknostu-Cursors`
deposunda issues:write ile sınırlayın; contents yetkisi vermeyin.

Deploy edilmiş Worker'ın yol içermeyen HTTPS URL'sini uygulama derlenirken
`VITE_CURSOR_SUBMISSION_URL` olarak verin. Derlemeye GitHub/Turnstile gizli
anahtarını koymayın. Ayar yoksa arayüz hesapla GitHub açmaz; gönderimin henüz
kullanılamadığını belirtir. Worker URL'si ve gerçek CAPTCHA dağıtımı ayrıca test
edilmelidir.

Worker, `[İnceleme]` başlıklı issue açar; katalogu değiştirmez. Önceki otomatik
workflow'un `İmleç paketi:` başlık koşuluyla eşleşmez. Yönetici dosyaları ve
bağlantıları inceleyip elle katalogu güncellemelidir. Veri HTML olarak değil,
sınırlandırılmış JSON olarak issue'ya yazılır. Turnstile ve IP başına rate
limit zorunludur; Cloudflare limitleri yaklaşık ve veri merkezi başınadır,
kötüye kullanımı tamamen durdurmaz. WAF, kota ve moderasyon uygulayın; bağlantı
ve dosyaların güvenliği otomatik doğrulanmaz. Bu proje dağıtılmadığı veya
anahtarlar atanmadığı sürece gönderim çalışmaz.
