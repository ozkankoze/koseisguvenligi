// Talep belgesinin ürün dışı bilgileri: talep numarası, tarih, firma, temsilci, iletişim, müşterinin teklifte istediği
// ticari bilgiler (nakliye, MOQ, indirim, teslim süresi …), yanıt süresi ve "yalnızca orijinal / birebir ürün" isteği.
// Ürün satırı gibi görünen ticari satırlar (YANIT SÜRESİ, TESLİM SÜRESİ, ÖDEME …) burada ürün listesinden ayrılır.
import { norm } from '../bilgi/sozluk.js';
import { aileTespit, kodlariAyikla } from '../bilgi/motor.js';

const TICARI_RE = /(yan[ıi]t|cevap|d[öo]n[üu]s|teslim(at)?|temin|termin|sevk|tedarik) ?s[üu]resi|response time|lead ?time|delivery time|[öo]deme (sekli|kosul|vade)|payment|nakliye|kargo|navlun|freight|shipping|teklif gecerlilik|validity|garanti s[üu]resi/;
export function ticariSatirMi(s) {
  const t = norm([s.kod, s.ad, s.teknik].filter(Boolean).join(' '));
  if (!TICARI_RE.test(t)) return false;
  if (kodlariAyikla([s.kod, s.ad].join(' ')).ic.length) return false;
  return !aileTespit(t).aile;
}

// ürün metninin içine yazılmış referans satırlarını ayıkla ("Fiyat talebimiz: AB1234", "Ürün kodu: BDG12")
const REF_SATIR = /^\s*(fiyat talebi(miz)?|talep (no|numaras[ıi])|teklif talep no|rfq( no)?|request no|ref(erans)? no|sipari[sş] no)\s*[:#.]?\s*([A-Z0-9][A-Z0-9\-/]{2,})\s*$/i;
const KOD_SATIR = /^\s*(ürün|urun|malzeme|parça|parca|stok|product|part)\s*(kodu|code|no|number)\s*[:#.]?\s*([A-Z0-9][A-Z0-9\-/.]{2,})\s*$/i;
export function satirTemizle(s) {
  const ref = [], kodlar = [];
  for (const k of ['ad', 'teknik']) {
    if (!s[k]) continue;
    const kalan = [];
    for (const l of String(s[k]).split('\n')) {
      const r = l.match(REF_SATIR); if (r) { ref.push(r[5]); continue; }
      const c = l.match(KOD_SATIR); if (c) { kodlar.push(c[3]); continue; }
      kalan.push(l);
    }
    s[k] = kalan.join('\n').trim() || null;
  }
  if (!s.kod && kodlar.length) s.kod = kodlar[0];
  if (!s.ad && s.teknik) { const [ilk, ...dig] = s.teknik.split('\n'); s.ad = ilk; s.teknik = dig.join('\n') || null; }
  return { ref, kodlar };
}

const ISTEK = [
  ['nakliye', /g[öo]nderi masraf|nakliye|kargo|navlun|shipping|freight|sevkiyat masraf/],
  ['moq', /minimum sipari|min\.? sipari|moq|minimum order/],
  ['islem_masrafi', /i[sş]lem masraf|handling|processing fee/],
  ['teslim_suresi', /teslim(at)? s[üu]resi|termin|lead ?time|delivery time/],
  ['indirim', /temsilci indirim|bayi indirim|tedarik[cç]i indirim|iskonto|reseller|dealer discount/],
  ['son_kullaniciya_teslim', /son kullan[ıi]c[ıi]ya|m[üu][sş]terimize teslim|drop ?ship/],
  ['teknik_belge', /teknik bilgi|teknik d[öo]k[üu]man|datasheet|teknik foy|katalog g[öo]nder/],
  ['birebir', /bire ?bir|ayn[ıi] oldu[gğ]unu temin|orijinal|original/],
];
export const ISTEK_AD = { nakliye: 'Nakliye / gönderi masrafı', moq: 'Minimum sipariş miktarı', islem_masrafi: 'İşlem masrafları', teslim_suresi: 'Teslim süresi',
  indirim: 'Temsilci / bayi indirimi', son_kullaniciya_teslim: 'Son kullanıcıya doğrudan teslimat (kör sevkiyat)', teknik_belge: 'Teknik bilgi / belge', birebir: 'Birebir aynı ürün teminatı' };

export function belgeBilgisi({ bolumler = [], satirlar = [], ticari = [], refler = [] }) {
  const giris = bolumler.filter(b => b.tur === 'giris').map(b => b.metin || '').join('\n');
  const diger = bolumler.filter(b => b.tur !== 'giris').flatMap(b => b.maddeler || [b.metin || '']).join('\n');
  const tum = [giris, diger, ...satirlar.map(s => s.ham || ''), ...ticari.map(t => t.ham || '')].join('\n');
  const n = norm(tum);
  const b = {}, b0 = {};
  // firma adıyla aynı genel adres (ör. firma@firma.com) kişisel adres sayılmaz
  b0.firmaEposta = (tum.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) || []).filter(e => { const [u, d] = e.toLowerCase().split('@'); return d.replace(/[-.]/g, '').startsWith(u.replace(/[-.]/g, '')) || d.split(/[-.]/)[0] === u; });
  // talep numarası
  b.talep_no = refler[0] || (tum.match(/(?:fiyat talebi(?:miz)?|talep no|teklif talep no|rfq(?: no)?|request no)\s*[:#.]?\s*([A-Z]{1,4}[-/]?\d{3,})/i) || [])[1] || null;
  if (!b.talep_no && /fiyat talebi|rfq|teklif talebi/i.test(giris)) b.talep_no = (giris.split('\n').map(x => x.trim()).find(x => /^[A-Z]{1,4}[-/]?\d{3,}$/.test(x)) || null);
  b.tarih = (tum.match(/\b(\d{2})[./](\d{2})[./](20\d{2})\b/) || [])[0] || null;
  const epostalar = [...new Set(tum.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) || [])];
  b.eposta = epostalar.find(e => !/^(info|satis|sales|contact|iletisim|bilgi|destek|support)@/i.test(e) && !b0.firmaEposta?.includes(e)) || epostalar[0] || null;
  b.telefon = (tum.match(/(?:tel\.?|telefon|phone|gsm|cep)\s*[:.]?\s*(\+?[\d][\d\s()-]{8,16}\d)/i) || [])[1]?.trim() || null;
  // ticari unvan ve kısa firma adı
  // ticari unvan: "... Sanayi ve Ticaret Limited Şirketi" / "... A.Ş." (en kısa eşleşme, cümle içinden)
  const um = tum.match(/([A-ZÇĞİÖŞÜ][\wçğıöşüÇĞİÖŞÜ.&-]*(?:\s+[\wçğıöşüÇĞİÖŞÜ.&-]+){0,10}?\s+(?:[Ll][Ii][Mm][Iİi][Tt][Ee][Dd]\s+[SsŞş][Iİi][Rr][Kk][Ee][Tt][Iİi]|[Ll][Tt][Dd]\.?\s*[SsŞş][Tt][Iİi]\.?|A\.\s?[SŞ]\.?|[Aa]nonim\s+[SsŞş]irketi))/);
  b.unvan = um ? um[1].replace(/^(saygilar|saygılar|regards)\s+/i, '').trim().slice(0, 160) : null;
  const ETIKET = /^(tarih|temsilci|fiyat|talebi|teklif|referans|tanim|miktar|birim|tutar|e-posta|adres|date|saygilar)$/i;
  const tekKelime = giris.split('\n').map(x => x.trim()).filter(x => /^[A-ZÇĞİÖŞÜ0-9&.\- ]{3,24}$/.test(x) && x.split(' ').length <= 2 && !ETIKET.test(norm(x)) && !/\d{3,}/.test(x));
  b.firma = tekKelime.find(x => b.unvan && norm(b.unvan).includes(norm(x))) || tekKelime.find(x => b.eposta && norm(b.eposta).includes(norm(x).replace(/\s/g, ''))) || (b.unvan ? b.unvan.split(/\s+/)[0] : null);
  // temsilci: "Ad SOYAD" biçimindeki satır (belgede "temsilci" etiketi varsa)
  if (/temsilci|yetkili|contact person|ilgili kisi/.test(n)) b.temsilci = giris.split('\n').map(x => x.trim()).find(x => /^[A-ZÇĞİÖŞÜ][a-zçğıöşü]+(\s[A-ZÇĞİÖŞÜ][a-zçğıöşü]+)?\s[A-ZÇĞİÖŞÜ]{2,}$/.test(x)) || null;
  // müşterinin teklifte istediği bilgiler
  const istekMetni = norm([giris, diger].join('\n'));
  b.istenenler = ISTEK.filter(([, re]) => re.test(istekMetni)).map(([k]) => k);
  // yanıt süresi
  const yanit = ticari.map(t => [t.ad, t.teknik].filter(Boolean).join(' ')).join(' ');
  b.yanit_suresi = (yanit.match(/(\d+\s*(saat|gün|gun|hour|day)\w*\s*(içinde|icinde)?)/i) || [])[1] || (/gün i[cç]inde|ayn[ıi] g[üu]n|today|same day/i.test(yanit) ? 'gün içinde' : null);
  if (/g[üu]n i[cç]inde d[öo]n/i.test(norm(yanit)) && b.yanit_suresi && !/gün/.test(b.yanit_suresi)) b.yanit_suresi += ' (ayrıca "gün içinde dönüş" isteniyor)';
  // yalnızca orijinal / birebir ürün isteği
  const marka = (tum.match(/\b(boshi|bozzys|master ?lock|brady|abus|zing|panduit)\b/i) || [])[1] || null;
  const birebir = /bire ?bir (talep|ayn)|birebir ayn|ayni oldugunu temin|orijinal|original only|only original|muadil (kabul edilmez|istenmez)|no (alternative|equivalent)/.test(n);
  // rakip marka anılması tek başına "yalnızca orijinal" demek değildir; açık birebir / orijinal koşulu ya da
  // katalogumuzdaki ürünlerin üreticisi (BOSHI / BOZZYS) markasıyla üretici kodu istenmesi gerekir
  const ureticiMarka = marka && /boshi|bozzys/i.test(marka);
  b.orijinal = { istendi: !!(birebir || (ureticiMarka && satirlar.some(s => s.kod))), marka: marka ? marka.toUpperCase().replace('BOZZYS', 'BOSHI / BOZZYS') : null,
    gerekce: [birebir && 'Belgede birebir / orijinal ürün koşulu var', marka && `Belgede marka belirtilmiş (${marka})`, satirlar.some(s => s.kod) && 'Kalemler üretici koduyla istenmiş'].filter(Boolean) };
  // standart / sertifika istekleri
  b.standartlar = [...new Set((tum.match(/\b(EN|ISO|IEC|ANSI|OSHA|TS|DIN)\s?\d{3,5}(?:[-:]\d{1,4})*(?::\d{4})?/g) || []).map(x => x.replace(/\s+/, ' ')))];
  for (const k of Object.keys(b)) if (b[k] === null || (Array.isArray(b[k]) && !b[k].length)) delete b[k];
  return b;
}
