// Teknik ürün bilgi tabanı: 347 ürün ve tüm varyant kodları, yayındaki ürün sayfalarından yapılandırılmış olarak çıkarılır.
// Her özellik hangi alandan alındığını (kaynak) taşır. Kaynakta olmayan özellik "bilinmiyor" kalır.
// Yönetici düzeltmeleri (kb_overrides) otomatik çıkarımın üstüne yazılır ve katalog senkronunda kaybolmaz.
import { katalog } from '../katalog.js';
import { AILELER, kategoriAilesi, norm, PIN, SALTER_SINIF, VANA_TIPI, FIS_TIPI, ANAHTAR, RENK } from './sozluk.js';
import { ozellikCikar, birlestir, OZELLIKLER } from './ozellik.js';
import { ureticiUygula } from './uretici.js';
import { aileTespit } from './motor.js';

// Aileye göre beklenen (kritik) özellikler — eşleştirmede uyuşmazlık adayı eler; eksiklik "teyit gerekir" yapar
export const PROFIL = {
  asma: { kritik: ['cene_malzeme', 'kelepce_yukseklik', 'kelepce_cap'], varyant: ['renk'], diger: ['anahtar', 'malzeme', 'sicaklik', 'iletken_degil'], beklenen: [['cene_malzeme'], ['kelepce_yukseklik'], ['kelepce_cap'], ['renk']] },
  salter: { kritik: ['salter_sinif', 'pin', 'kol_genislik', 'delik_araligi'], varyant: ['renk'], diger: ['montaj', 'kilit_uyumu', 'kilit_deligi', 'malzeme', 'gerilim'], beklenen: [['salter_sinif'], ['kol_genislik', 'delik_araligi', 'kilit_uyumu', 'kilit_deligi', 'boyut', 'kapasite', 'pin']] },
  vana: { kritik: ['vana_tipi', 'vana_dn'], varyant: ['renk'], diger: ['kol_genislik', 'kilit_uyumu', 'malzeme', 'kapasite', 'kablo_uzunluk'], beklenen: [['vana_tipi'], ['vana_dn', 'kol_genislik', 'boyut']] },
  hasp: { kritik: ['iletken_degil', 'cene_acikligi', 'kelepce_cap', 'kapasite'], varyant: ['renk'], diger: ['malzeme', 'kilit_deligi'], beklenen: [['malzeme', 'iletken_degil'], ['kapasite'], ['cene_acikligi', 'kelepce_cap', 'kilit_deligi', 'boyut']] },
  fis: { kritik: ['fis_tipi', 'fis_olcu', 'kablo_cap'], varyant: ['renk'], diger: ['fis_boy', 'boyut', 'kapasite', 'malzeme', 'gerilim'], beklenen: [['fis_tipi'], ['fis_olcu', 'kablo_cap', 'boyut', 'kapasite']] },
  kablo: { kritik: ['kablo_uzunluk', 'kablo_cap'], varyant: ['renk'], diger: ['kapasite', 'malzeme'], beklenen: [['kablo_uzunluk'], ['kablo_cap'], ['kapasite']] },
  istasyon: { kritik: ['kapasite'], varyant: ['renk'], diger: ['kapak', 'malzeme', 'montaj', 'kanca', 'boyut'], beklenen: [['kapasite', 'kanca', 'boyut']] },
  set: { kritik: ['parca'], varyant: [], diger: [], beklenen: [['parca']] },
  kutu: { kritik: ['kapasite'], varyant: ['renk'], diger: ['malzeme', 'boyut', 'montaj'], beklenen: [['kapasite', 'boyut']] },
  etiket: { kritik: [], varyant: ['renk'], diger: ['malzeme', 'boyut'], beklenen: [['malzeme']] },
};

const ATLA = new Set(['Ürün kodu', 'Kategori', 'Kod varyantları', 'Ürün tipi', 'Kullanım', 'Varyant', 'Seçenekler', 'Modeller', 'Seri']);
const RENK_KOD = Object.fromEntries(RENK.filter(r => r[3]).map(r => [r[3], r[0]]));

// Ürünün ailesi: katalog kategorisinden; istisnalar ürün tipinden
function urunAilesi(it) {
  const t = norm(it.type);
  if (/gaz tupu/.test(t)) return 'vana';
  return kategoriAilesi(it.cat) || 'diger';
}

// Varyant metinleri: "BD-K45 3 mm, BD-K46 6 mm kelepçeli", "5 mm (K33) / 6 mm (K33X)", "BD-B31: 5 · BD-B32: 10"
function varyantParcalari(text, kodlar) {
  const out = {};
  const T = String(text || '');
  const kisa = k => k.replace(/^BD-/, '');
  // "(K33)" biçimi: değer koddan önce gelir
  for (const k of kodlar) {
    const re = new RegExp(`([^/;·(]{1,40})\\((?:BD-)?${kisa(k).replace(/[-/]/g, '[-/]?')}\\)`, 'i');
    const m = T.match(re);
    if (m) (out[k] = out[k] || []).push(m[1]);
  }
  // "BD-K45 3 mm, BD-K46 ..." / "BD-B31: 5 · BD-B32: 10" biçimi: değer koddan sonra gelir
  const pos = [];
  for (const k of kodlar) {
    const re = new RegExp(`(?<![A-Z0-9-])(?:BD-)?${kisa(k).replace(/[-/]/g, '[-/]')}(?![A-Z0-9])`, 'gi');
    for (const m of T.matchAll(re)) pos.push([m.index, m.index + m[0].length, k]);
  }
  pos.sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < pos.length; i++) {
    const [, son, k] = pos[i];
    const bit = i + 1 < pos.length ? pos[i + 1][0] : Math.min(T.length, son + 80);
    let seg = T.slice(son, bit).replace(/^[\s:,–-]+/, '');
    seg = seg.split(/(?<=[.;·])\s/)[0];
    if (seg.trim().length > 3 && !/^(ve|veya|ile|seçenekleri|olarak)\b/i.test(seg.trim())) (out[k] = out[k] || []).push(seg);
  }
  return out;
}

function urunKaydi(it) {
  const aile = urunAilesi(it);
  const kaynakSayfa = it.url;
  // 1) teknik tablo alanları  2) ürün adı  3) açıklama  — öncelik bu sırayla
  const specAttrs = it.specs.filter(s => !ATLA.has(s.k)).map(s => ozellikCikar(s.v, { kaynak: `Teknik tablo: ${s.k}`, aile, alan: s.k }));
  const adAttrs = ozellikCikar(it.name, { kaynak: 'Ürün adı', aile, alan: 'ad' });
  const acAttrs = ozellikCikar(it.desc, { kaynak: 'Açıklama', aile, alan: 'aciklama' });
  const oz = birlestir(...specAttrs, adAttrs, acAttrs);
  // aileye ait olmayan sözlük özelliklerini temizle
  if (aile !== 'salter') { delete oz.pin; delete oz.salter_sinif; }
  if (aile !== 'vana') delete oz.vana_tipi;
  if (aile !== 'fis') delete oz.fis_tipi;
  if (aile !== 'asma') delete oz.cene_malzeme;
  if (aile === 'vana' && /gaz tupu/.test(norm(it.type)) && !oz.vana_tipi) oz.vana_tipi = { deger: ['tup'], kaynak: [{ alan: 'Ürün tipi', ham: it.type }] };
  if (aile === 'salter' && !oz.salter_sinif && /devre kesici|salter|sigorta/.test(norm(it.name))) {
    // ad yalnızca "şalter / devre kesici" diyor: sınıf belirsiz (MCB mi MCCB mi kaynakta yok)
  }
  // renk kodu son eki (BD-G01-RED)
  const suf = it.code.split('-').pop();
  if (RENK_KOD[suf] && !oz.renk) oz.renk = { deger: [RENK_KOD[suf]], kaynak: [{ alan: 'Ürün kodu', ham: it.code }] };

  // varyantlar
  const metinler = [it.desc, ...it.specs.map(s => `${s.k}: ${s.v}`)];
  const varyantlar = [];
  const kodlar = it.variants || [];
  const parca = {};
  for (const t of metinler) {
    const p = varyantParcalari(t, kodlar);
    for (const [k, segs] of Object.entries(p)) {
      // cümlenin bağlam kelimeleri (ör. "kelepçeli", "kablo") varyant parçasına eklenir
      const bag = (norm(t).match(/kelepce\w*|kablo\w*|cene\w*|kilit\w*|kapasite\w*|acikl\w*/g) || []).join(' ');
      for (const s of segs) (parca[k] = parca[k] || []).push([s, bag, t]);
    }
  }
  for (const k of kodlar) {
    const segs = parca[k] || [];
    const vo = birlestir(...segs.map(([s, bag]) => ozellikCikar(s, { kaynak: `Varyant (${k})`, aile, alan: bag })));
    const vsuf = k.split('-').pop();
    if (RENK_KOD[vsuf]) vo.renk = { deger: [RENK_KOD[vsuf]], kaynak: [{ alan: 'Ürün kodu', ham: k }] };
    const notlar = [...new Set(segs.map(s => s[0].replace(/^[’'`\s:,)(\/–-]+(te|de|da|ta|ye|ya)?\s+/i, '').replace(/[\s,;(\/·]+$/, '').trim()).filter(x => x.length > 1))];
    varyantlar.push({ kod: k, ozellik: vo, not: notlar.join(' · ') || null, gorsel: it.variantImgs?.[k] || it.img,
      fark_bilinmiyor: !Object.keys(vo).some(x => x !== 'renk') && !RENK_KOD[vsuf] });
  }
  // Varyanta göre değişen özellik ana kayıtta tek değer olarak durmasın (ör. BD-K45 3 mm / BD-K46 6 mm)
  for (const key of new Set(varyantlar.flatMap(v => Object.keys(v.ozellik)))) if (key !== 'renk' || varyantlar.length > 1) delete oz[key];
  // Ana ürünün kendisi sipariş edilebilir mi? (BD-K45/K46 gibi aile kodları değil, varyantları sipariş edilir)
  const aileKodu = /\/|serisi/i.test(it.code) || (kodlar.length > 0 && kodlar.every(v => !v.startsWith(it.code)) && /\//.test(it.code));

  return {
    kod: it.code, slug: it.slug, ad: it.name, aciklama: it.desc, kategori: it.cat, kategori_slug: it.catSlug, urun_tipi: it.type, aile,
    alt_kategori: altKategori(aile, oz, it),
    kullanim: [it.specs.find(s => s.k === 'Kullanım')?.v, it.specs.find(s => s.k === 'Kullanım Alanı')?.v].filter(Boolean).join(' · ') || null,
    ozellik: oz, varyantlar, aile_kodu: aileKodu, gorsel: it.img, kaynak: kaynakSayfa,
    teknik_tablo: it.specs,
  };
}

function altKategori(aile, oz, it) {
  const d = k => oz[k]?.deger || [];
  if (aile === 'salter') return d('salter_sinif').map(s => SALTER_SINIF.find(x => x[0] === s)?.[1]).join(' / ') || 'Belirtilmemiş';
  if (aile === 'vana') return d('vana_tipi').map(s => VANA_TIPI.find(x => x[0] === s)?.[1]).join(' / ') || 'Belirtilmemiş';
  if (aile === 'fis') return d('fis_tipi').map(s => FIS_TIPI.find(x => x[0] === s)?.[1]).join(' / ') || 'Belirtilmemiş';
  if (aile === 'asma') return d('cene_malzeme').length ? `${d('cene_malzeme').includes('naylon') ? 'Naylon / plastik' : d('cene_malzeme').includes('kablo') ? 'Kablolu' : 'Çelik'} kilit kollu` : 'Belirtilmemiş';
  if (aile === 'hasp') return oz.iletken_degil ? 'İletken olmayan' : (d('malzeme').includes('aluminyum') ? 'Alüminyum' : d('malzeme').some(m => ['celik', 'paslanmaz'].includes(m)) ? 'Çelik' : 'Belirtilmemiş');
  if (aile === 'kutu') return /canta|bag/.test(norm(it.name)) ? 'Çanta' : 'Kutu';
  if (aile === 'istasyon') return /anahtar/.test(norm(it.name)) ? 'Anahtar yönetimi' : 'Kilit istasyonu';
  if (aile === 'etiket') return /iskele/.test(norm(it.name)) ? 'İskele etiketi' : 'EKED uyarı etiketi';
  return AILELER[aile]?.ad || '—';
}

// Eş anlamlı ifadeler (TR / EN): aile + özellik değerleri
function esAnlamlilar(k) {
  const a = AILELER[k.aile] || { tr: [], en: [] };
  const tr = new Set(a.tr), en = new Set(a.en);
  const ekle = (liste, key) => { for (const v of k.ozellik[key]?.deger || []) { const x = liste.find(l => l[0] === v); if (x) { (x[3] || []).forEach(s => tr.add(s)); (x[4] || []).forEach(s => en.add(s)); } } };
  ekle(PIN, 'pin'); ekle(SALTER_SINIF, 'salter_sinif'); ekle(VANA_TIPI, 'vana_tipi'); ekle(FIS_TIPI, 'fis_tipi'); ekle(ANAHTAR, 'anahtar');
  if (k.ozellik.iletken_degil) { tr.add('dielektrik'); tr.add('iletken olmayan'); en.add('non-conductive'); en.add('dielectric'); }
  if (k.aile === 'asma' && k.ozellik.cene_malzeme) {
    const c = k.ozellik.cene_malzeme.deger;
    if (c.includes('celik')) { tr.add('çelik kelepçeli asma kilit'); en.add('steel shackle padlock'); }
    if (c.includes('naylon')) { tr.add('naylon kelepçeli asma kilit'); en.add('nylon shackle padlock'); }
    if (c.includes('kablo')) { tr.add('kablolu asma kilit'); en.add('cable shackle padlock'); }
  }
  return { tr: [...tr], en: [...en] };
}

// Kaynakta bulunamayan beklenen özellikler
function eksikler(k) {
  const p = PROFIL[k.aile];
  if (!p) return [];
  return p.beklenen.filter(grup => !grup.some(key => k.ozellik[key])).map(grup => grup[0]);
}

// Kaynak içinde çelişen tek değerli özellikler (ör. adı "plastik çene", malzeme alanı "çelik kelepçe")
const TEK = ['cene_malzeme', 'pin', 'iletken_degil'];
function celiskiler(k) {
  const out = [];
  const c = k.ozellik.cene_malzeme?.deger || [];
  if (c.includes('naylon') && (c.includes('celik') || c.includes('paslanmaz'))) out.push({ ozellik: 'cene_malzeme', aciklama: 'Kaynakta kilit kolu malzemesi hem plastik/naylon hem çelik olarak geçiyor', kaynak: k.ozellik.cene_malzeme.kaynak });
  // ürün sayfası ile üretici kataloğu arasındaki farklar (hiçbir değer değiştirilmez; manuel inceleme)
  for (const f of k.uretici?.fark || []) out.push({ ozellik: f.ozellik, aciklama: `Ürün sayfası: ${f.site}${f.varyant ? ` (${f.varyant})` : ''} — üretici kataloğu: ${f.uretici}`, kaynak: [{ alan: 'Üretici kataloğu', ham: f.ham || '', url: f.url }], uretici_fark: true });
  if ((k.ozellik.pin?.deger || []).length > 1) out.push({ ozellik: 'pin', aciklama: 'Birden fazla pim tipi geçiyor', kaynak: k.ozellik.pin.kaynak });
  void TEK;
  return out;
}

// Aile içinde ayırt edici özellikler (az ürünün paylaştığı değerler)
function ayirtEdiciler(list) {
  const byAile = {};
  for (const k of list) (byAile[k.aile] = byAile[k.aile] || []).push(k);
  for (const grup of Object.values(byAile)) {
    const sayac = {};
    const anahtar = (key, v) => `${key}=${JSON.stringify(v)}`;
    for (const k of grup) for (const [key, v] of Object.entries(k.ozellik)) {
      if (['renk'].includes(key)) continue;
      const vals = Array.isArray(v.deger) ? v.deger : [v.deger];
      for (const x of vals) sayac[anahtar(key, x)] = (sayac[anahtar(key, x)] || 0) + 1;
    }
    for (const k of grup) {
      const out = [];
      for (const [key, v] of Object.entries(k.ozellik)) {
        if (['renk', 'malzeme'].includes(key)) continue;
        const vals = Array.isArray(v.deger) ? v.deger : [v.deger];
        if (vals.some(x => (sayac[anahtar(key, x)] || 0) <= Math.max(2, grup.length * 0.15))) out.push(key);
      }
      k.ayirt_edici = out.slice(0, 6);
    }
  }
}

let cache = null;
// Otomatik çıkarım (katalogdan) — yönetici düzeltmeleri hariç
export function otomatikTaban() {
  const kat = katalog();
  if (cache && cache.version === kat.version) return cache;
  const urunler = kat.items.map(urunKaydi);
  for (const k of urunler) ureticiUygula(k, { aileTespit, profil: PROFIL[k.aile] || {} });
  for (const k of urunler) { k.es_anlamli = esAnlamlilar(k); k.eksik = eksikler(k); k.celiski = celiskiler(k); }
  ayirtEdiciler(urunler);
  cache = { version: kat.version, urunler, byKod: new Map(urunler.map(u => [u.kod, u])) };
  return cache;
}

// Yönetici düzeltmelerini uygula: override.ozellik[key] = { deger } | null (bilinmiyor olarak işaretle)
export function duzeltmeUygula(k, ov) {
  if (!ov) return k;
  const out = { ...k, ozellik: { ...k.ozellik }, duzeltme: ov };
  for (const [key, v] of Object.entries(ov.ozellik || {})) {
    if (!OZELLIKLER[key]) continue;
    if (v === null) delete out.ozellik[key];
    else out.ozellik[key] = { deger: v.deger, kaynak: [{ alan: 'Yönetici düzeltmesi', ham: v.not || '' }], onayli: true };
  }
  if (ov.varyant) out.varyantlar = out.varyantlar.map(vr => {
    const d = ov.varyant[vr.kod]; if (!d) return vr;
    const oz = { ...vr.ozellik };
    for (const [key, v] of Object.entries(d)) { if (v === null) delete oz[key]; else oz[key] = { deger: v.deger, kaynak: [{ alan: 'Yönetici düzeltmesi', ham: '' }], onayli: true }; }
    return { ...vr, ozellik: oz };
  });
  if (ov.es_anlamli) out.es_anlamli = { tr: [...new Set([...k.es_anlamli.tr, ...(ov.es_anlamli.tr || [])])], en: [...new Set([...k.es_anlamli.en, ...(ov.es_anlamli.en || [])])] };
  if (ov.aile && AILELER[ov.aile]) out.aile = ov.aile;
  out.eksik = eksikler(out);
  out.celiski = (ov.ozellik && Object.keys(ov.ozellik).length) ? celiskiler(out) : k.celiski;
  out.onayli = !!ov.onayli;
  return out;
}

// Eşleştirme için aday listesi: sipariş edilebilir kodlar (ürün kodu ve varyant kodları)
export function adaylar(taban) {
  const out = [];
  for (const k of taban) {
    if (!k.aile_kodu) out.push({ kod: k.kod, urun: k, ozellik: k.ozellik, gorsel: k.gorsel, varyant: false });
    for (const v of k.varyantlar) out.push({ kod: v.kod, urun: k, ozellik: { ...k.ozellik, ...v.ozellik }, gorsel: v.gorsel, varyant: true, varyant_notu: v.not });
  }
  return out;
}

// Karşılaştırma için kararlı özet (değişiklik takibi)
export function ozet(k) {
  const oz = Object.fromEntries(Object.entries(k.ozellik).sort().map(([key, v]) => [key, v.deger]));
  return { ad: k.ad, kategori: k.kategori, urun_tipi: k.urun_tipi, gorsel: k.gorsel, ozellik: oz, varyantlar: k.varyantlar.map(v => v.kod), teknik_tablo: k.teknik_tablo.map(s => `${s.k}: ${s.v}`) };
}
