# Uzantı proxy'si ve topluluk imleçleri

## Uzantı proxy'si

`proxy` iznini manifestinde zorunlu olarak bildiren ve ortak oturuma yüklü bir
uzantı, `chrome.proxy.settings` üzerinden oturumun trafiğini seçtiği sunucuya
yönlendirebilir. Bu, web trafiğini ve bağlantıları etkiler; yalnız güvenilen
uzantıları yükleyin. Tor etkinken veya başlatılırken ayar değişimi reddedilir.
Farklı uzantı mevcut uzantının ayarını devralamaz. Uzantı kaldırılınca kendi
ayarı temizlenir. Bu bir cihaz genelinde VPN değildir.

Köprü yalnız `direct` ve `fixed_servers` türlerini (HTTP, HTTPS, SOCKS4/5)
destekler. PAC betikleri, proxy kimlik doğrulama akışları, gizli pencere kapsamı,
proxy olayları ve tüm Chrome API'leri tamamlanmış değildir. `webRequest` desteği
Electron/uzantı kitaplığının sınırları ve uygulamanın ağ dinleyicileriyle
sınırlıdır. Bu yüzden belirli bir VPN uzantısının bağlantısı veya trafik
sızdırmazlığı garanti edilemez; gerçek uzantı ve sunucu ile test edilmelidir.

## İmleç kataloğu

Form GitHub'da `OMGesce11/Cracknostu-Cursors` deposuna issue açar ve uygulama
aynı deponun `main/cursors/store.json` adresinden okur. Bu depodaki
`.github/workflows/auto-add-cursor.yml`, o ayrı deponun **varsayılan dalına**
kopyalanmadan bu issue'lar için çalışmaz. Ayrı depoda Actions için içerik yazma
izni ve dal koruma kuralları da otomatik push'a izin vermelidir. Kopyalama veya
bu izinlerin değiştirilmesi bu PR tarafından yapılmaz.

Workflow tam olarak bir JSON kaydını, HTTPS bağlantılarını ve eşsiz kimliği
kontrol eder; aynı kimlikteki kaydı değiştirmez. Herkese açık issue'lardan
onaysız yayın yapılması zararlı/yanıltıcı paket ve bağlantı yayınlama riski
oluşturur: URL ve dosya içeriğinin güvenli olduğu doğrulanmaz. Operatör uygun
moderasyon/branch protection uygulamalıdır. Uygulama katalogu mağaza açılınca
veya Listeyi Yenile ile tekrar indirir; GitHub yayını veya önbellek gecikmesi
nedeniyle anında görünme garantisi yoktur.
