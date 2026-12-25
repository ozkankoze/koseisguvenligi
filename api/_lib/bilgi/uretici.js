// Üretici kataloğu (BOZZYS / Wenzhou Boshi, oshalock.com) ile karşılaştırma.
// Kaynak: tools/uretici-katalog.py ile üreticinin herkese açık ürün sayfalarından çıkarılan model kodu, kısa teknik metin ve adres.
// Kurallar:
//  - Ürün sayfamızda olmayan bir özellik üretici kataloğunda varsa "Üretici kataloğu" kaynağıyla eklenir ve yönetici onayı
//    bekler (onaylanana kadar bu özelliğe dayanan eşleşme "tam uyumlu" sayılmaz).
//  - Ürün sayfamızla üretici kataloğu çelişirse hiçbir değer değiştirilmez; ürün "çelişki" olarak manuel incelemeye düşer.
//  - Ürün tipi üretici sayfasıyla uyuşmuyorsa (yanlış kod eşleşmesi şüphesi) üretici bilgisi kullanılmaz.
//  - Site içeriği (ürün sayfaları) hiçbir şekilde değiştirilmez.
import fs from 'node:fs';
import { kodAnahtar } from '../katalog.js';
import { ozellikCikar, degerYaz } from './ozellik.js';
import { AILELER, norm } from './sozluk.js';

let veri = null;
function yukle() {
  if (veri) return veri;
  let d = { kayitlar: [] };
  try { d = JSON.parse(fs.readFileSync(new URL('./uretici.json', import.meta.url), 'utf8')); } catch { /* yoksa üretici karşılaştırması yapılmaz */ }
  const idx = new Map();
  for (const r of d.kayitlar) for (const k of r.kodlar) { const a = kodAnahtar(k); if (!idx.has(a)) idx.set(a, []); if (!idx.get(a).includes(r)) idx.get(a).push(r); }
  veri = { ...d, idx };
  return veri;
}

const RENK_EK = /-(RED|YLW|YEL|BLUE|GRN|BLK|WHITE|ORJ|PRP)$/;
export const bazKod = k => k.replace(RENK_EK, '');

function kayitlariBul(kod) {
  const { idx } = yukle();
  return idx.get(kodAnahtar(kod)) || idx.get(kodAnahtar(bazKod(kod))) || [];
}
function secimMetni(kayitlar, kod) {
  const k = kodAnahtar(kod), b = kodAnahtar(bazKod(kod));
  for (const r of kayitlar) for (const s of r.secim || []) if ((kodAnahtar(s.kod) === k || kodAnahtar(s.kod) === b) && s.aciklama) return s.aciklama.replace(/^Description\s*[:：]\s*/i, '');
  return '';
}

// Ürün tipi tutarlılığı: üretici başlığından anlaşılan tip bizim ürünle aynı aileden mi
function tipUyumlu(aileTespit, r, aile) {
  const t = aileTespit(`${r.baslik} ${r.xh}`);
  const grup = a => (['kutu', 'set', 'istasyon'].includes(a) ? 'kutu' : a);
  return !t.aile || grup(t.aile) === grup(aile) || t.alternatif?.some(x => grup(x) === grup(aile));
}

const ALAN = 'Üretici kataloğu';
// Ürün tipi niteliğindeki sınıflar (şalter sınıfı, fiş / vana tipi) yalnızca ürün başlığından alınır:
// açıklamadaki "push button", "lock cylinder" gibi ifadeler tip değildir.
const TIP_OZ = ['salter_sinif', 'fis_tipi', 'vana_tipi'];
function cikar(metin, aile, url, { baslik = null, paylasimli = false } = {}) {
  const orijinal = String(metin || '');
  // "8mm ≤ handle width ≤ 16mm" → "handle width 8-16 mm"
  metin = String(metin || '').replace(/(\d+(?:[.,]\d+)?)\s*mm\s*[≤<]=?\s*([a-z .]{3,30}?)\s*[≤<]=?\s*(\d+(?:[.,]\d+)?)\s*mm/gi, '$2 $1-$3 mm');
  const oz = ozellikCikar(metin, { kaynak: 'uretici', aile, alan: 'uretici' });
  for (const t of TIP_OZ) delete oz[t];
  if (baslik) {
    const b = ozellikCikar(baslik, { kaynak: 'uretici', aile, alan: 'uretici' }); for (const t of TIP_OZ) if (b[t]) oz[t] = b[t];
    // asma kilit başlığındaki kilit kolu tipi ("Insulated", "Nylon Shackle", "Steel Shackle")
    if (aile === 'asma') {
      const nb = norm(baslik);
      const cm = /insulat|nylon shackle|non.?conductive shackle|plastic shackle/.test(nb) ? 'naylon' : /stainless steel shackle/.test(nb) ? 'paslanmaz' : /steel shackle/.test(nb) ? 'celik' : /cable shackle|cable padlock/.test(nb) ? 'kablo' : null;
      if (cm) oz.cene_malzeme = { deger: [cm], kaynak: [{ alan: 'uretici', ham: baslik }] };
    }
  }
  // birden fazla modeli anlatan ortak sayfa: ölçüler ve çok değerli seçimler modele özgü olmayabilir
  if (paylasimli) for (const [k, v] of Object.entries(oz)) {
    if (TIP_OZ.includes(k)) continue;
    if (Array.isArray(v.deger) ? v.deger.length > 1 || ['cene_malzeme', 'renk'].includes(k) : true) delete oz[k];
  }
  for (const v of Object.values(oz)) v.kaynak = v.kaynak.map(s => ({ alan: ALAN, ham: (s.ham === metin ? orijinal : s.ham).slice(0, 240), url }));
  return oz;
}

// Bir ürün kaydına üretici bilgisini uygular (kayıt yerinde güncellenir)
export function ureticiUygula(k, { aileTespit, profil }) {
  const PROFIL0 = () => profil || {};
  const kodlar = [k.kod, ...k.varyantlar.map(v => v.kod)];
  // aile kodu (BD-K45/K46) ise parçaları ayrı ara
  const anaKodlar = k.aile_kodu ? k.kod.replace(/\s*serisi$/i, '').split('/').map(p => p.trim()).filter(Boolean).map(p => (/^BD-/i.test(p) ? p : `BD-${p}`)) : [k.kod];
  const tum = [];
  for (const c of [...anaKodlar, ...kodlar]) for (const r of kayitlariBul(c)) if (!tum.includes(r)) tum.push(r);
  if (!tum.length) { k.uretici = null; return k; }
  const uygun = tum.filter(r => tipUyumlu(aileTespit, r, k.aile));
  const supheli = tum.filter(r => !uygun.includes(r)).map(r => ({ kaynak: r.kaynak, baslik: r.baslik }));
  const ozet = { kaynaklar: uygun.map(r => ({ url: r.kaynak, baslik: r.baslik, xh: r.xh })), supheli, eklenen: [], uyusan: [], fark: [], varyant: [], oneriler: [] };
  k.uretici = ozet;
  ozet.surum_farki = eskiGuncelFark(k.kod, k.aile);
  // eski (2015) katalogdaki açık bilgiler: ürün sayfasında yoksa, sürümler arasında çelişmiyorsa eklenir (onay bekler)
  const ek = eskiYukle().idx.get(kodAnahtar(bazKod(k.kod)));
  if (ek && !k.varyantlar.length) {
    const izinli0 = new Set([...(PROFIL0(k)).kritik || [], ...(PROFIL0(k)).diger || []]);
    for (const [key, val] of Object.entries(ek.ozellik)) {
      if (k.ozellik[key] || !izinli0.has(key) || ozet.surum_farki.some(f => f.ozellik === key)) continue;
      k.ozellik[key] = { deger: val, kaynak: [{ alan: ESKI_ALAN, ham: ek.ham, url: eskiYukle().url }], uretici: true };
      ozet.eklenen.push(key);
    }
  }
  if (!uygun.length) return k;
  const izinli = new Set([...(profil.kritik || []), ...(profil.varyant || []), ...(profil.diger || [])]);
  const varyantaOzgu = new Set(k.varyantlar.flatMap(v => Object.keys(v.ozellik || {})));

  // Ana ürün: yalnızca bu ürünün kendi sayfası (seri sayfasında renk vb. değişebilir)
  const kendi = uygun.filter(r => r.kodlar.some(c => [k.kod, ...anaKodlar].map(kodAnahtar).includes(kodAnahtar(c)) || kodAnahtar(c) === kodAnahtar(bazKod(k.kod))));
  for (const r of kendi.length ? kendi : uygun.slice(0, 1)) {
    const paylasimli = r.kodlar.length > 1 || r.seri || /~|\bBD-\w+.*\bBD-\w+/.test(r.ozet);
    const oz = cikar(r.ozet, k.aile, r.kaynak, { baslik: r.baslik, paylasimli });
    const own = k.aile_kodu ? '' : secimMetni([r], k.kod);
    if (own) Object.assign(oz, cikar(own, k.aile, r.kaynak));
    for (const [key, v] of Object.entries(oz)) {
      if (!izinli.has(key) || varyantaOzgu.has(key)) continue;
      if (key === 'renk' && (r.seri || k.varyantlar.length)) continue;
      const mevcut = k.ozellik[key];
      if (!mevcut) { k.ozellik[key] = { ...v, uretici: true }; ozet.eklenen.push(key); continue; }
      if (mevcut.uretici) continue;
      const a = degerYaz(key, mevcut), b = degerYaz(key, v);
      if (a === b || kapsar(key, mevcut.deger, v.deger)) { if (!ozet.uyusan.includes(key)) ozet.uyusan.push(key); }
      else ozet.fark.push({ ozellik: key, site: a, uretici: b, url: r.kaynak, ham: v.kaynak[0]?.ham });
    }
  }
  // Ürün sayfası kendi içinde çelişkiliyse ve üretici bilgisi taraflardan birini doğruluyorsa: düzeltme ÖNERİSİ (otomatik uygulanmaz)
  for (const r of kendi.length ? kendi : uygun.slice(0, 1)) {
    const oz = cikar('', k.aile, r.kaynak, { baslik: r.baslik });
    for (const [key, v] of Object.entries(oz)) {
      const site = k.ozellik[key];
      if (!['cene_malzeme', 'pin'].includes(key) || !site || site.uretici || !Array.isArray(site.deger) || site.deger.length < 2) continue;
      if (v.deger.length === 1 && site.deger.includes(v.deger[0])) {
        ozet.oneriler.push({ ozellik: key, deger: v.deger, site: degerYaz(key, site), uretici: degerYaz(key, v), url: r.kaynak, ham: r.baslik,
          gerekce: `Ürün sayfasında birden fazla değer geçiyor (${degerYaz(key, site)}); üretici başlığı "${r.baslik}" yalnızca ${degerYaz(key, v)} değerini doğruluyor.` });
      }
    }
  }
  // Varyantlar: üreticinin model seçim tablosundaki açıklama
  for (const v of k.varyantlar) {
    const acik = secimMetni(uygun, v.kod);
    if (!acik) continue;
    ozet.varyant.push({ kod: v.kod, aciklama: acik });
    v.uretici_not = acik;
    if (v.fark_bilinmiyor || !v.not) { v.not = `Üretici: ${acik}`; v.fark_bilinmiyor = false; v.not_kaynak = ALAN; }
    const oz = cikar(acik, k.aile, uygun[0].kaynak);
    for (const [key, val] of Object.entries(oz)) {
      if (!izinli.has(key)) continue;
      const mevcut = v.ozellik?.[key] || (!varyantaOzgu.has(key) ? k.ozellik[key] : null);
      if (!mevcut) { v.ozellik = { ...v.ozellik, [key]: { ...val, uretici: true } }; ozet.eklenen.push(`${v.kod}.${key}`); }
      else if (!mevcut.uretici) {
        const a = degerYaz(key, mevcut), b = degerYaz(key, val);
        if (a === b || kapsar(key, mevcut.deger, val.deger)) ozet.uyusan.push(`${v.kod}.${key}`);
        else ozet.fark.push({ ozellik: key, varyant: v.kod, site: a, uretici: b, url: uygun[0].kaynak, ham: val.kaynak[0]?.ham });
      }
    }
  }
  return k;
}

// sayısal aralık / liste kapsama (ör. site "≤ 7 mm", üretici "7 mm"; site [Çelik, Naylon], üretici [Naylon])
function kapsar(key, a, b) {
  if (Array.isArray(a) && Array.isArray(b)) {
    // kablolu asma kilit: "çelik kablo" kilit kolu, paslanmaz / çelik ile çelişmez
    if (key === 'cene_malzeme' && (b.includes('kablo') || a.includes('kablo'))) return [...a, ...b].every(x => ['kablo', 'celik', 'paslanmaz'].includes(x));
    return b.every(x => a.includes(x)) || a.every(x => b.includes(x));
  }
  if (a && b && typeof a === 'object' && 'max' in a && 'max' in b) {
    const t = Math.max(0.5, Math.abs(a.max) * 0.05);
    return Math.abs(a.max - b.max) <= t && (a.min == null || b.min == null || Math.abs(a.min - b.min) <= t || a.min === a.max || b.min === b.max);
  }
  return false;
}

export function ureticiOzet() { const d = yukle(); return { uretici: d.uretici, alindi: d.alindi, sayfa: d.kayitlar.length }; }

// ---- Üreticinin eski (2015 PDF) kataloğu: sitemizde olmayan orijinal ürünler ve eski / güncel bilgi farkları
let eski = null;
function eskiYukle() {
  if (eski) return eski;
  let d = { kayitlar: [] };
  try { d = JSON.parse(fs.readFileSync(new URL('./uretici-eski.json', import.meta.url), 'utf8')); } catch { /* yoksa eski katalog karşılaştırması yapılmaz */ }
  eski = { ...d, idx: new Map(d.kayitlar.map(r => [kodAnahtar(r.kod), r])) };
  return eski;
}
const ESKI_ALAN = 'Üretici kataloğu (2015, PDF)';

// eski katalog kaydı ile güncel web sayfası arasındaki farklar
function surumFarki(r, aile) {
  const { idx } = yukle();
  const web = (idx.get(kodAnahtar(r.kod)) || idx.get(kodAnahtar(r.seri || '')) || [])[0];
  if (!web) return { web: null, farklar: [] };
  const g = cikar(web.ozet || '', aile, web.kaynak, { baslik: web.baslik, paylasimli: false });
  const farklar = [];
  for (const [k, v] of Object.entries(r.ozellik)) {
    if (!g[k] || k === 'renk') continue;
    const a = degerYaz(k, { deger: v }), b = degerYaz(k, g[k]);
    if (a !== b && !kapsar(k, v, g[k].deger)) farklar.push({ ozellik: k, eski: a, guncel: b, eski_ham: r.ham, guncel_ham: g[k].kaynak[0]?.ham, url: web.kaynak });
  }
  return { web, farklar };
}

// Katalogumuzda (sitede) olmayan bir BD kodu üreticide var mı?
export function katalogDisiBul(kod, aileTespit) {
  const e = eskiYukle().idx.get(kodAnahtar(kod));
  const web = kayitlariBul(kod).filter(r => r.kodlar.some(c => kodAnahtar(c) === kodAnahtar(kod)));
  if (!e && !web.length) return null;
  const aile = aileTespit(`${e?.baslik || ''} ${web[0]?.baslik || ''} padlock`.trim()).aile || 'asma';
  const ozellik = {};
  if (e) for (const [k, v] of Object.entries(e.ozellik)) ozellik[k] = { deger: v, kaynak: [{ alan: ESKI_ALAN, ham: e.ham, url: eskiYukle().url }] };
  else Object.assign(ozellik, cikar(web[0].ozet || '', aile, web[0].kaynak, { baslik: web[0].baslik }));
  const sf = e ? surumFarki(e, aile) : { web: web[0], farklar: [] };
  const kaynaklar = [];
  if (e) kaynaklar.push({ tur: ESKI_ALAN, url: eskiYukle().url, baslik: e.baslik });
  if (sf.web) kaynaklar.push({ tur: 'Üretici web sayfası (güncel)', url: sf.web.kaynak, baslik: `${sf.web.xh} — ${sf.web.baslik}` });
  return { kod: kod.toUpperCase(), baslik: e?.baslik || web[0].baslik, aile, ozellik, kaynaklar, surum_farki: sf.farklar };
}

// Katalogdaki bir ürün için eski katalog ile güncel web bilgisi farkı (varsa)
export function eskiGuncelFark(kod, aile) {
  const e = eskiYukle().idx.get(kodAnahtar(bazKod(kod)));
  return e ? surumFarki(e, aile).farklar : [];
}
