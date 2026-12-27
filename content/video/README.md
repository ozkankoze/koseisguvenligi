# Video Merkezi

Her video tek bir JSON kaydından üretilir. `tools/video.py` bu kayıttan şunları oluşturur:

- `/videolar/` ve `/videolar/<slug>/` sayfaları
- ilgili ürün sayfalarında (istenirse renk varyantlarında) "Ürün Kullanım Videosu" bölümü
- ana sayfadaki video bölümü (en yeni en fazla 4 video), üst menü, mobil menü ve alt bilgi bağlantısı
- `sitemap.xml` (video etiketleriyle) ve `llms.txt`

Sayfaları elle düzenlemeyin; komut tekrar çalışınca yeniden yazılır. Yayında video yoksa siteye hiçbir şey eklenmez.

## Klasörler

| Klasör | İçerik | Git (herkese açık) |
|---|---|---|
| `content/video/ornek/` | Alanların nasıl doldurulacağını gösteren örnek kayıt | Evet |
| `content/video/kayitlar/` | Yalnızca onaylanmış, yayındaki kayıtların temiz kopyası | Evet |
| `content/video/taslaklar/` | Taslaklar, onay bekleyen maddeler, iç notlar, uzman adı | **Hayır** |
| `content/video/medya/` | Hazırlanan video ve kapak dosyaları | **Hayır** |

`taslaklar/` ve `medya/` yalnızca bu bilgisayarda durur; ayrıca yedekleyin.

## Yeni video ekleme

Gerekenler: macOS, Xcode komut satırı araçları ve bir kez `python3 -m pip install --user pillow`. Video H.264 MP4 olmalı.

1. Web kopyalarını ve kapağı üretin. `--kapak-sn`, kapak olacak karenin saniyesidir. Özgün dosya değiştirilmez.

   ```bash
   python3 tools/video.py hazirla ~/Downloads/BD-D01-kullanim.mp4 --slug bd-d01-salter-kilidi-kullanimi --kapak-sn 2.5
   ```

2. Oluşan `content/video/taslaklar/bd-d01-salter-kilidi-kullanimi.json` dosyasını doldurun. Örnek: `content/video/ornek/ornek-video.json`.
3. Denetleyin:

   ```bash
   python3 tools/video.py kontrol
   ```

4. Taslaklar dahil önizleyin (`http://localhost:8931/videolar/`):

   ```bash
   python3 tools/video.py onizleme && node test-out/onizleme/tools/dev-server.mjs 8931
   ```

5. Uzman onayından sonra `onay_bekleyenler` listesini boşaltıp onayı kaydedin, siteye işleyin. `onayla`, `kayitlar/` altına uzman adı ve iç notlar olmadan temiz bir kopya yazar:

   ```bash
   python3 tools/video.py onayla bd-d01-salter-kilidi-kullanimi --onaylayan "Ad Soyad, A sınıfı İSG uzmanı"
   ```

   ```bash
   python3 tools/video.py uret
   ```

6. `node --test test/video.test.js` çalıştırın, değişiklikleri commit edin.

Yayından kaldırmak için `python3 tools/video.py yayindan-kaldir <slug>` ve ardından `uret` çalıştırın. Sayfalar eski hâline döner, video dosyası silinmez, `content/video/medya/` altına taşınır.

## Yayın kilidi

Şu durumlarda `uret` hata verir ve hiçbir dosya yazmaz: teknik onay yok, `onay_bekleyenler` dolu, video dosyası onaydan sonra değişmiş, yayın tarihi ileri. Yeni bir video dosyası `hazirla` ile işlenince onay kendiliğinden sıfırlanır.

`kayitlar/` içinde taslak ya da iç bilgi bulunursa da üretim durur. Depodaki MP4 toplamı 50 MB'ı geçemez; sonrası için YouTube veya nesne deposu kullanın.

## Kayıt alanları

| Alan | Açıklama |
|---|---|
| `id`, `slug` | Benzersiz kimlik ve adres. Yayından sonra slug değiştirmeyin. |
| `durum` | `taslak` / `yayinda` |
| `baslik`, `ozet`, `kart_metni`, `model` | Başlık (H1), özet, kart metni, kartta görünen kısa kod |
| `seo_baslik`, `seo_aciklama` | En fazla 70 karakter / 110–160 karakter |
| `kategori` | `tools/video.py` içindeki `KATEGORILER` anahtarı. Boş kategori sitede görünmez. |
| `urunler`, `renk_varyantlari` | Katalogdaki tam kodlar. `true` ise renk ailesinin sayfalarında da gösterilir; renk dışında bir teknik bilgi farklıysa üretim durur. |
| `ilgili_urunler`, `ilgili_videolar` | Ek ürün kodları, diğer videoların slug'ları |
| `kaynak` | `{"tur":"youtube","id":"…"}`, `{"tur":"url","url":"https://….mp4","url_mobil":"…"}` (nesne deposu) veya `{"tur":"dosya"}` (depo, en çok 50 MB) |
| `youtube` | MP4 videosunun YouTube kopyası varsa kimliği; "YouTube’da izle" bağlantısı eklenir |
| `medya` | `hazirla` doldurur (süre, boyut, dosya adları, özgün dosyanın özeti) |
| `anlatim`, `adimlar`, `guvenlik_notlari`, `kullanim_alanlari`, `sss` | Yazılı içerik. Yalnızca videoda ve katalogda olan bilgiyi yazın; `<a href>` kullanılabilir. |
| `temsili_animasyon` | `true` ise "temsili animasyon" uyarısı gösterilir |
| `dil`, `yayin_tarihi`, `ana_sayfada` | Dil, `YYYY-AA-GG`, ana sayfada göster |
| `onay_bekleyenler`, `ic_notlar`, `teknik_onay` | Yayın kilidi ve iç notlar; yalnızca `taslaklar/` altında |

YouTube videosunda oynatıcı yalnızca ziyaretçi oynat düğmesine basınca yüklenir. Bu gizlilik için doğru seçimdir, ama Google bu sayfayı video sayfası olarak dizine eklemeyebilir. Yayımlamadan önce çerez politikasına YouTube'u ekleyin. Kapak görseli yine `hazirla` ile üretilir.

## Barındırma

Bir MP4 video (1080p + 720p) yaklaşık 8 MB yer tutar. Yüzlerce video depoya konmaz: GitHub'da silinen dosya da geçmişte kalır, Vercel her dağıtımda dosyaları taşır.

| Seçenek | Uygunluk | Maliyet (27.12.2026) |
|---|---|---|
| **YouTube** | Varsayılan. Sınırsız video | Ücretsiz; oynatıcı yalnızca tıklanınca yüklenir |
| **Cloudflare R2** | Sitede doğrudan MP4 için önerilen | 10 GB'a kadar ücretsiz, çıkış trafiği ücretsiz; hesap ve alan adı ayarı gerekir |
| Depo + Vercel | Yalnızca birkaç video (en çok 50 MB) | Ek ücret yok |
| Vercel Blob | Alternatif | Ücretsiz planda 1 GB; Pro'da Frankfurt 0,025 $/GB-ay + aktarım |

Depoda video başına yalnızca kapaklar durur (yaklaşık 70 KB; 500 video ≈ 35 MB). Kaynak değişince sayfa adresi değişmez.
