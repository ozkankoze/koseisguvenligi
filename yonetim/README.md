# Yönetim paneli (V1.1) — teklif ve müşteri yönetimi

Adres: `/yonetim/`. Panel arama motorlarına kapalıdır (`noindex`, `robots.txt`). Sitenin hiçbir sayfası panele bağlantı vermez.

## Yapı

| Yol | İçerik |
|---|---|
| `yonetim/` | Panel arayüzü (Preact + htm, derleme adımı yok). Kütüphaneler `yonetim/vendor/` altında yerel olarak durur (MIT / Apache-2.0). |
| `yonetim/js/hesap.js` | Teklif hesapları. Tarayıcı ve sunucu aynı dosyayı kullanır. Para tutarları BigInt ile hesaplanır, kayan nokta kullanılmaz. |
| `yonetim/js/pdf.js` | PDF teklif (pdfmake) ve canlı önizleme (pdf.js). PDF tarayıcıda üretilir. |
| `yonetim/js/ocr.js`, `yonetim/vendor/ocr/` | Taranmış PDF / fotoğraf için yerel OCR (Tesseract.js, Apache-2.0). Tamamen tarayıcıda çalışır; harici servis yoktur. |
| `api/_lib/katalog-uret.js` | Katalog senkronu: ürün kataloğu her dağıtımda yayındaki `urun/*/index.html` sayfalarından okunur. Yeni ürün veya varyant sayfası eklenip yayınlandığında panel kendiliğinden günceller; ek komut gerekmez. `npm run katalog:kontrol` yalnızca kontrol içindir. |
| `api/admin.js` | Panel API'si: `/api/admin?r=<rota>`. |
| `yonetim/js/sayfa-video.js`, `api/_lib/video.js` | Video Yönetimi (yalnızca yönetici). Kurulum ve ortam değişkenleri: `content/video/README.md`. |
| `api/videolar.js` | Herkese açık, salt okunur: yalnızca yayındaki video kayıtları. Site üreticisi okur. |
| `api/cron-yedek.js` | Günlük otomatik yedek (Vercel Cron, yalnızca üretim). |
| `api/_lib/` | Veritabanı şeması, oturum/yetki, doğrulama, rotalar, eşleştirme, görsel sabitleme, yedekleme ve dosya okuyucular. |
| `test/` | Birim, API, tarayıcı (Hisar Makina kabul testi), PDF sayfalama, gizli bilgi taraması ve site regresyon testleri. |

## Ortam değişkenleri (yalnızca Vercel'de; depoya asla yazılmaz)

| İsim | Ortam | Açıklama |
|---|---|---|
| `DATABASE_URL` | Production ve Preview için **ayrı** veritabanları | Neon bağlantı adresi (pooled). |
| `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD`, `ADMIN_BOOTSTRAP_NAME` | İlk kurulum | Veritabanında hiç kullanıcı yokken bir kez yönetici oluşturur. Bu hesap ilk girişte şifresini değiştirmek zorundadır. Girişten sonra silinebilir. |
| `CRON_SECRET` | Production | Günlük otomatik yedeğin güvenlik anahtarı (en az 24 rastgele karakter). Tanımlı değilse otomatik yedek çalışmaz. |

**Test / üretim ayrımı:** Veritabanı ilk kullanıldığı ortamla etiketlenir (`uretim` ya da `test`). Önizleme dağıtımı üretim veritabanına (veya tersi) bağlanırsa panel çalışmayı reddeder. Test verisi içeren bir yedek, ayrıca onay verilmeden üretime yüklenemez. Sistem testi yalnızca test veritabanında çalışır.

## Kurulum

1. Neon'da biri üretim, biri test için iki ayrı veritabanı oluşturun; `DATABASE_URL` değerini Production ve Preview ortamlarına ayrı ayrı girin. Tablolar ilk istekte otomatik oluşturulur.
2. İlk yönetici: `ADMIN_BOOTSTRAP_*` değişkenleriyle ya da bilgisayarınızdan `DATABASE_URL=... node tools/yonetici-olustur.mjs eposta@... "Ad Soyad" yonetici` (şifre gizli girişle sorulur).
3. Diğer kullanıcıları **Ayarlar → Kullanıcılar** bölümünden ekleyin. Yöneticinin belirlediği şifreyle açılan hesap, ilk girişte şifresini değiştirir.
   - **Yönetici:** her şeyi yapar.
   - **Satış:** teklif, müşteri ve talep işlemlerini yapar; ayarlara, kullanıcılara, yedeğe ve sistem testine erişemez.

## Yedekleme ve geri yükleme planı

| Katman | Ne zaman | Saklama | Geri yükleme |
|---|---|---|---|
| Otomatik günlük yedek | Her gece 03.15 (İstanbul), yalnızca üretim | Son 14 gün, veritabanında sıkıştırılmış | Ayarlar → Yedekleme → satırdaki "Geri yükle" |
| Elle yedek | "Şimdi yedek al" | Son 10 | Aynı |
| Geri yükleme öncesi yedek | Her geri yüklemeden hemen önce otomatik | Son 5 | Aynı (yanlış geri yüklemeyi geri almak için) |
| Bilgisayara indirilen yedek (.json.gz) | Haftada bir, elle | Veritabanı dışında (bilgisayar / harici disk) | Ayarlar → Yedekleme → "Dosyadan geri yükle" |
| Neon anlık geri alma (instant restore) | Sürekli | Ücretsiz planda son 6 saat | Neon konsolu → Branches → Restore |

- Yedekler müşterileri, teklifleri (kalemler, revizyonlar ve sabitlenmiş görseller), talepleri ve dosyalarını, ayarları ve işlem geçmişini içerir; şifre özetleri dahil edilmez. Geri yüklemede kullanıcı hesapları korunur.
- Pano, üretimde son 48 saatte otomatik yedek alınmadıysa veya 7 günden uzun süredir yedek indirilmediyse uyarı gösterir.
- Veritabanı içi yedekler veritabanının kendisi kaybolursa işe yaramaz; bu yüzden haftalık indirme önemlidir.

## Güvenlik

- **Şifreler:** scrypt ile saklanır. İlk kurulum ve yönetici tarafından belirlenen şifreler ilk girişte değiştirilmek zorundadır.
- **Oturum:** rastgele bir jeton `HttpOnly`, `Secure`, `SameSite=Strict` çerezde tutulur; veritabanında yalnızca özeti saklanır. Oturum 12 saat sürer, kullanıldıkça uzar.
- **Kaba kuvvet koruması:** hesap başına 15 dakikada 5, IP başına 20 hatalı deneme hakkı vardır.
- **CSRF koruması:** her yazma isteği özel başlık ve aynı köken kontrolünden geçer.
- **Sunucu tarafı doğrulama ve yetki:** tüm alanlar ve rol kontrolleri sunucuda yapılır; SQL sorguları parametrelidir.
- **İşlem geçmişi:** her değişiklik `audit_log` tablosuna kaydedilir.
- **Gizli bilgiler:** depo herkese açıktır; `test/gizli-tarama.test.js` depoda bağlantı adresi, şifre veya anahtar olmadığını denetler.

## Testler

```
npm install
TEST_DATABASE_URL=postgres://... npm test        # birim + API testleri (test veritabanını sıfırlar!)
DATABASE_URL=postgres://... npm run dev            # http://localhost:8787/yonetim/
python3 test/e2e_hisar.py http://localhost:8787 eposta sifre test-out/e2e
python3 test/pdf_sayfa.py http://localhost:8787 eposta sifre
python3 test/site_regresyon.py http://localhost:8787
```

Gerçek ortamdaki kontroller (oturum, yetki, eşzamanlı numara, fiyat hesabı, şifre deneme sınırı) panelde **Ayarlar → Sistem → Sistem testini çalıştır** ile yapılır (yalnızca test veritabanında).
