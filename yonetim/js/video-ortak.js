// Video Yönetimi: panel ve sunucunun ortak kuralları. Kategoriler ve sınırlar tools/video.py ile aynıdır (test/video-panel.test.js denetler).
export const KATEGORILER = [
  ['emniyet-asma-kilitleri', 'Emniyet asma kilitleri'], ['salter-ve-sigorta-kilitleri', 'Şalter ve sigorta kilitleri'], ['vana-kilitleme', 'Vana kilitleme'],
  ['kablo-kilitleme', 'Kablo kilitleme'], ['coklandiricilar', 'Çoklandırıcılar (Hasp)'], ['fis-ve-pnomatik-kilitleme', 'Fiş ve pnömatik kilitleme'],
  ['eked-uyari-etiketleri', 'EKED uyarı etiketleri'], ['eked-istasyonlari', 'EKED istasyonları'], ['grup-kilitleme-kutulari', 'Grup kilitleme kutuları'],
  ['eked-loto-setleri', 'EKED / LOTO setleri'], ['egitim-ve-bilgilendirme', 'Eğitim ve bilgilendirme'], ['urun-karsilastirmalari', 'Ürün karşılaştırmaları'],
];
export const URUNSUZ = ['egitim-ve-bilgilendirme', 'urun-karsilastirmalari'];   // ürün kodu zorunlu olmayan kategoriler
export const SES = [['belirsiz', 'Doğrulanmadı'], ['sessiz', 'Video sessiz / müzik yok'], ['hak_var', 'Kullanım hakkı doğrulandı']];
export const MAKS_MB = 200;
export const YT_KANAL = 'https://www.youtube.com/@koseisguvenligi';

export const slugYap = s => String(s || '').toLocaleLowerCase('tr').replace(/[çğıöşüâî]/g, c => 'cgiosuai'['çğıöşüâî'.indexOf(c)])
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');

// Bağlantı veya kimlik -> 11 karakterlik YouTube kimliği (tanınmazsa null)
export function ytKimlik(s) {
  s = String(s || '').trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  let u; try { u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s); } catch { return null; }
  const h = u.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (h === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (h === 'youtube.com' || h === 'youtube-nocookie.com') id = u.pathname === '/watch' ? u.searchParams.get('v') : (/^\/(?:shorts|embed|live)\/([^/]+)/.exec(u.pathname) || [])[1];
  return /^[\w-]{11}$/.test(id || '') ? id : null;
}

export const kacis = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Panelde yazılan metin düz metindir; yalnızca [yazı](/adres/) ve [yazı](https://…) bağlantıya çevrilir.
export const metinHtml = s => kacis(s).replace(/\[([^\][]+)\]\((\/(?!\/)[^\s()]*|https:\/\/[^\s()]+)\)/g, '<a href="$2">$1</a>');
// V1 kayıt dosyası içe aktarılırken tersi
export const htmlMetin = s => String(s ?? '').replace(/<a href="([^"]*)">(.*?)<\/a>/g, '[$2]($1)').replace(/<\/?b>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

export const bosVideo = () => ({ baslik: '', model: '', ozet: '', kart_metni: '', seo_baslik: '', seo_aciklama: '', kategori: '', urunler: [], renk_varyantlari: false, ilgili_urunler: [], ilgili_videolar: [],
  kaynak_tur: 'youtube', youtube: '', dosya: null, sure: null, genislik: 1920, yukseklik: 1080, ses: 'belirsiz', kapak: null,
  anlatim: [], adimlar: [], guvenlik_notlari: [], kullanim_alanlari: [], sss: [], temsili_animasyon: false, ana_sayfada: true, bekleyen: [], ic_not: '' });

// Yayına engel eksikler: [{ alan, mesaj }]. Onay ve ses hakkı ayrıca yayinEngelleri içinde.
export function icerikEksikleri(d) {
  const e = []; const ek = (alan, mesaj) => e.push({ alan, mesaj });
  if (!d.baslik) ek('baslik', 'Başlık yazın.');
  if (!d.kategori) ek('kategori', 'Kategori seçin.');
  if (!d.ozet) ek('ozet', 'Açıklama (kısa özet) yazın.');
  if (!d.seo_baslik) ek('seo_baslik', 'SEO başlığı yazın.'); else if (d.seo_baslik.length > 70) ek('seo_baslik', 'SEO başlığı en fazla 70 karakter olabilir.');
  const n = (d.seo_aciklama || '').length; if (n < 110 || n > 160) ek('seo_aciklama', `SEO açıklaması 110–160 karakter olmalı (şu an ${n}).`);
  if (!d.urunler.length && !URUNSUZ.includes(d.kategori)) ek('urunler', 'En az bir ürün kodu seçin.');
  if (!d.anlatim.length) ek('anlatim', 'Videoda ne anlatıldığını yazın.');
  if (d.kaynak_tur === 'youtube' ? !ytKimlik(d.youtube) : !d.dosya) ek('kaynak', d.kaynak_tur === 'youtube' ? 'YouTube bağlantısı ekleyin.' : 'MP4 dosyası yükleyin.');
  if (!(d.sure > 0)) ek('sure', 'Video süresini girin.');
  if (!d.kapak) ek('kapak', 'Kapak görseli ekleyin.');
  d.adimlar.forEach((a, i) => { if (!a.baslik || !a.metin) ek('adimlar', `${i + 1}. adımın başlığı ve metni olmalı.`); else if (!(a.bitis > a.sn) || (d.sure && a.bitis > d.sure + 1)) ek('adimlar', `${i + 1}. adımın saniyeleri geçersiz.`); });
  return e;
}
export function yayinEngelleri(d, onay) {
  const e = icerikEksikleri(d);
  if (d.ses === 'belirsiz') e.push({ alan: 'ses', mesaj: 'Müzik ve ses kullanım hakkını doğrulayın ya da sessiz sürüm kullanın.' });
  if (d.bekleyen.length) e.push({ alan: 'bekleyen', mesaj: `Onay bekleyen ${d.bekleyen.length} madde var.` });
  if (!onay) e.push({ alan: 'onay', mesaj: 'Teknik uzman onayı kaydedilmedi.' });
  return e;
}
