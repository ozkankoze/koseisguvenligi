# Yönetim paneli (V1) — teklif ve müşteri yönetimi

Adres: `/yonetim/`. Panel arama motorlarına kapalıdır (`noindex`, `robots.txt`). Sitenin hiçbir sayfası panele bağlantı vermez.

## Yapı

| Yol | İçerik |
|---|---|
| `yonetim/` | Panel arayüzü (Preact + htm, derleme adımı yok). Kütüphaneler `yonetim/vendor/` altında yerel olarak durur (MIT / Apache-2.0). |
| `yonetim/js/hesap.js` | Teklif hesapları. Tarayıcı ve sunucu aynı dosyayı kullanır. Para tutarları BigInt ile hesaplanır, kayan nokta kullanılmaz. |
| `yonetim/js/pdf.js` | PDF teklif (pdfmake) ve canlı önizleme (pdf.js). PDF tarayıcıda üretilir. |
| `yonetim/data/katalog.json` | Ürün sayfalarından otomatik üretilen katalog: 347 ürün ve 48 varyant kodu. Ürün sayfaları değişince `npm run katalog` çalıştırın. |
| `api/admin.js` | Tek sunucu fonksiyonu: `/api/admin?r=<rota>`. |
| `api/_lib/` | Veritabanı şeması, oturum/yetki, doğrulama, rotalar, eşleştirme ve dosya okuyucular. |
| `test/` | Birim, API, tarayıcı (Hisar Makina kabul testi) ve site regresyon testleri. |

## Kurulum (canlıya almadan önce)

1. **Postgres veritabanı.** Önerim Vercel → Storage → Neon (ücretsiz katman). Bağlantı adresi `DATABASE_URL` ortam değişkeni olarak projeye eklenir. Tablolar ilk istekte otomatik oluşturulur.
2. **İlk yönetici hesabı.** İki yol var:
   - Vercel'de `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD` ve isteğe bağlı `ADMIN_BOOTSTRAP_NAME` ortam değişkenlerini tanımlayın. İlk istekte yönetici oluşturulur. Giriş yaptıktan sonra şifreyi panelden değiştirin ve bu değişkenleri silin.
   - Ya da kendi bilgisayarınızdan şunu çalıştırın: `DATABASE_URL=... node tools/yonetici-olustur.mjs eposta@... "Ad Soyad" yonetici` (şifre gizli girişle sorulur).
3. Diğer kullanıcıları panelden **Ayarlar → Kullanıcılar** bölümünde ekleyin. Roller:
   - **Yönetici:** her şeyi yapar.
   - **Satış:** teklif, müşteri ve talep işlemlerini yapar; ayarlara, kullanıcılara ve yedeğe erişemez.

## Güvenlik

- **Şifreler:** scrypt ile saklanır.
- **Oturum:** rastgele bir jeton `HttpOnly`, `Secure`, `SameSite=Strict` çerezde tutulur; veritabanında yalnızca özeti saklanır. Oturum 12 saat sürer, kullanıldıkça uzar.
- **Kaba kuvvet koruması:** hesap başına 15 dakikada 5, IP başına 20 hatalı deneme hakkı vardır.
- **CSRF koruması:** her yazma isteği özel başlık ve aynı köken kontrolünden geçer.
- **Sunucu tarafı doğrulama:** tüm alanlar sunucuda doğrulanır; SQL sorguları parametrelidir.
- **İşlem geçmişi:** her değişiklik `audit_log` tablosuna kaydedilir.
- **Talep dosyaları:** veritabanında saklanır; yalnızca oturum açmış kullanıcı indirebilir.
- **Gizli bilgiler:** depo herkese açık olduğu için hiçbir gizli bilgi veya müşteri verisi depoya yazılmaz.

## Testler

```
npm install
TEST_DATABASE_URL=postgres://... npm test        # 28 birim + API testi (test veritabanını sıfırlar!)
DATABASE_URL=postgres://... npm run dev            # http://localhost:8787/yonetim/
python3 test/e2e_hisar.py http://localhost:8787 eposta sifre test-out/e2e
python3 test/site_regresyon.py http://localhost:8787
```
