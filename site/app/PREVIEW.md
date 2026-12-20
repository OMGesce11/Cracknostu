# İzole web önizlemesi

Bu özellik varsayılan olarak kapalıdır. Önizleme servisi yapılandırılmadığında
mevcut iframe/ayrı sekme davranışı korunur. Hızlı yer imleri adres çubuğunun
altındadır.

## Dağıtım

1. Mevcut uygulama projesinden **farklı bir HTTPS kökeninde** ayrı bir Cloudflare
   Pages projesi açın. Kaynak kökü bu depo ise `functions/api/preview.js`
   kullanılır; proje kökü `site/` ise `site/functions/api/preview.js` kullanılır.
2. Yalnız ayrı projenin ortam değişkenlerini ayarlayın:
   - `PREVIEW_ORIGIN`: o dağıtımın tam HTTPS kökeni; örneğin `https://preview.example`.
   - `PREVIEW_ALLOWED_HOSTS`: güvenilen, herkese açık **tam alan adları**, virgülle
     ayrılmış; örneğin `example.com,tr.wikipedia.org`. Yönlendirme hedefleri de
     ayrı ayrı listelenmelidir. Joker karakter desteklenmez.
3. Ana uygulama projesinde `PREVIEW_ORIGIN` tanımlamayın. Yanlış köken veya
   eksik yapılandırma 503 döndürür. Ayrı projeye özel ağ/VPC bağlantıları
   eklemeyin; uygun Cloudflare oran sınırlarını ve maliyet korumalarını uygulayın.
4. Uygulamada **Önizleme ayarla** düğmesine basıp ayrı projenin HTTPS kökenini
   girin. Kullanıcı, ziyaret ettiği adreslerin bu servise gönderileceğini
   onaylar. Alanı boşaltmak özelliği kapatır. Bu ayar cihaza özeldir.

İzin listesi dışındaki ve özel/yerel adresler reddedilir. A ve AAAA DNS yanıtları
ve her yönlendirme kontrol edilir; kimlik bilgileri ve kullanıcı çerezleri hedefe
iletilmez. Workers, DNS kontrolünden sonraki bağlantıyı aynı IP'ye sabitlemez:
DNS yeniden bağlama için artık risk vardır. Bu nedenle yalnızca operatörün
**güvendiği** alan adlarını listeleyin; rastgele alan adlarını izin listesine
almak güvenli bir genel proxy sağlamaz.

Yalnız HTML yanıtları önizlenir, yanıtlar boyut ve süreyle sınırlıdır. Hedefin
çerçeve başlıkları ile çerezleri iletilmez; bunun yerine önizlemeye kendi
sandbox CSP'si uygulanır. Çerçeveden gelen gezinme isteği, kötü amaçlı bir
sayfanın mesaj gönderebilmesi nedeniyle kullanıcı onayı ister. Kimlik doğrulama,
JavaScript, CORS, API çağrıları, çerezler, medya, çerçeve içi yönlendirmeler ve
bot korumaları bazı sitelerde çalışmayabilir; tüm sitelerde çalışma veya anında
yayın garantisi yoktur. Gerekirse mevcut **Siteyi ayrı sekmede aç** bağlantısını
kullanın.

## Test ve bakım

```sh
node --test site/app/tests/preview.test.mjs
npm run build
npm test
```

Bu değişiklikler kullanıcı isteğiyle yalnızca üretilmiş `site/app/` çıktısına
uygulanmıştır; uygulamanın kaynak dosyalarına uygulanmamıştır. Dolayısıyla
`npm run build:site:snapshot` bu istemci uyarlamasını, testleri ve `ipaddr.js`
dosyasını siler. Böyle bir yenilemeden sonra uyarlamayı yeniden uygulamak ve
Cloudflare Functions derlemesini tekrar doğrulamak gerekir. Gerçek dağıtım ve
sitelerle uyumluluk ayrı projede ayrıca test edilmelidir.
