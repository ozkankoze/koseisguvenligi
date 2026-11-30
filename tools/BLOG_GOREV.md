# Günlük blog görevi – Köse İş Güvenliği (koseisguvenligi.com)

Bu dosya her sabahki otomatik blog yazısının talimatıdır. Repo: github.com/ozkankoze/koseisguvenligi (main). Vercel, main'e push edilince otomatik yayınlar.

## Adımlar
1. Bugünün tarihini Europe/Istanbul saatine göre al (YYYY-AA-GG).
2. `content/blog/plan.json` içinde `date` = bugün olan kaydı bul. Yoksa ya da `content/blog/posts/` altında bu `slug` için dosya zaten varsa: hiçbir şey yazma, push etme; "bugün yayınlanacak yazı yok / zaten yayınlanmış" diye raporla ve bitir.
3. Kaydın `h1`, `keyword` ve `brief` alanlarına göre özgün, Türkçe, SEO odaklı bir yazı yaz. Önce WebSearch ile güncel ve birincil kaynakları kontrol et (OSHA 1910.147, ÇSGB, mevzuat.gov.tr, ISO, EU-OSHA vb.).
4. Yazıyı `content/blog/posts/<tarih>-<slug>.json` olarak kaydet. Biçim için mevcut `content/blog/posts/2026-11-30-emniyet-asma-kilidi-nasil-secilir.json` dosyasını örnek al. Alanlar: date, slug, title (≤70 karakter, "| Köse İş Güvenliği" ekleme), h1, keyword, image (`urunler/` altındaki bir .webp adı, uzantısız; plan kaydındakini kullan), meta (110–160 karakter), lead, answer (2–3 cümlelik kısa cevap), body (HTML), faq ([[soru, cevap], …] en az 3), sources ([[ad, url], …] en az 2, birincil kaynak).
5. `python3 tools/blog.py` çalıştır. Hata verirse düzelt ve tekrar çalıştır; geçmeden push etme.
6. `git add -A && git commit -m "Blog: <h1>"` ve `git push origin main`. Push başarısızsa bir kez `git pull --rebase` yapıp tekrar dene.
7. Yaklaşık 60 sn bekleyip `https://www.koseisguvenligi.com/blog/<slug>/` adresinin 200 döndüğünü ve başlığın doğru olduğunu kontrol et.
8. Kısa bir rapor yaz: başlık, URL, kelime sayısı, kullanılan kaynaklar.

## İçerik kuralları
- 1300–2000 kelime gövde. Gövdede h1 yok; h2/h3, p, ul/ol, table, strong, em, a kullan. Script, style, iframe yok.
- İlk paragrafta anahtar kelime doğal geçsin; başlıklar soru veya net fayda cümlesi olsun; okuyucuya doğrudan, sade Türkçe ile hitap et.
- En az 3 iç bağlantı: ilgili kategori sayfası (ör. /emniyet-asma-kilitler/, /salter-kilitleme-ekipmanlari/, /vana-kilitleme-ekipmanlari/, /kablo-kilitleme-ekipmanlari/, /coklandiricilar/, /eked-uyari-etiketleri/, /eked-istasyon-modelleri/, /grup-kilitleme-kutulari-ve-eked-cantalari/, /eked-setleri/, /pnomatik-kilitleme-ekipmanlari/), ilgili rehber (/rehber/...), araçlar (/ucretsiz-araclar/#..., /loto-proseduru-olustur/, /katalog/#urun-secici) ve uygunsa önceki blog yazıları (/blog/<slug>/ — yalnızca yayınlanmış olanlar). Ürün linki verirsen yalnızca /urun/ altında gerçekten var olan sayfaları kullan.
- UYDURMA YOK: ürünler için ölçü aralığı, uyumluluk, yalıtım değeri, sertifika, stok, fiyat, teslim süresi, anahtar sistemi yazma (ürün verisinde yok). Mevzuat ve standart atıflarını yalnızca doğruladığın kaynaklarla yap. EKED tanımı: ÇSGB'ye göre "etiketleme-kilitleme" yöntemi, LOTO'dan gelir (kilitle, etiketle, emniyete al, dene). "Enerji Kesme, Etiketleme ve Denetleme" açılımını KULLANMA.
- Türkiye mevzuatı: İş Ekipmanlarının Kullanımında Sağlık ve Güvenlik Şartları Yönetmeliği (RG 25.04.2013, sayı 28628), Ek-1 madde 2.13 ve 2.14; 6331 sayılı Kanun. Ayrı bir EKED yönetmeliği yoktur.
- Katalog gerçekleri (kullanılabilir): 188 ürün, BD- ile başlayan kodlar; emniyet kilitleri çelik/plastik çene, 38/76 mm, 8 renk; gövdeye lazer kazıma ve sıra numarası yapılabilir; teklif sepeti WhatsApp/e-posta taslağı olarak iletilir.
- Önceki yazılarla aynı içeriği tekrarlama; `content/blog/posts/` altındaki yazıları okuyup farklı açıdan yaz ve gerekiyorsa onlara bağlantı ver.
- Diğer dosyalara (site sayfaları, tools/blog.py, plan.json) dokunma.
