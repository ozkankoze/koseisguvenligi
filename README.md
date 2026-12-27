# Köse İş Güvenliği – koseisguvenligi.com

Kilitleme etiketleme (EKED / LOTO) ekipmanları sitesi. Statik HTML; derleme adımı yok.

- `index.html` – ana sayfa (teklif sepeti, ürün seçici, kilit tasarlayıcı, prosedür oluşturucu, tesis şeması)
- `<kategori>/` – 10 kategori sayfası
- `urun/<kod>/` – 185 ürün sayfası
- `rehber/` – EKED / LOTO rehber yazıları
- `videolar/`, `video/` – Video Merkezi sayfaları ve medya; `tools/video.py` üretir, ekleme talimatı `content/video/README.md`
- `assets/` – iç sayfaların ortak CSS ve JS dosyaları
- `urunler/` – ürün fotoğrafları (WebP)
- `sitemap.xml`, `robots.txt`, `404.html`
- `yonetim/`, `api/` – teklif ve müşteri yönetim paneli (V1); ayrıntılar `yonetim/README.md`
- `vercel.json` – Vercel ayarları (temiz adresler, www yönlendirmesi, önbellek); `.htaccess` – Apache hosting için aynı ayarlar

Giriş videosu için `video/giris.mp4` (ve isteğe bağlı `video/giris-poster.webp`) eklenmesi yeterli.

Web Tasarım: [Medya 333](https://www.medya333.com)
