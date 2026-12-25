// Ürün önerme motoru. Sıra:
//  1) gerçek ürün koduyla birebir eşleşme  2) ürün ailesi / tipi  3) kritik teknik özellikler
//  4) ölçü, renk, malzeme, varyant  5) eş anlamlı ifadelerle metin benzerliği (yalnızca sıralamada)  6) aday sıralaması
// Kritik bir özellik uyuşmuyorsa aday elenir (puanı ne olursa olsun). Ortak genel kelimeler uyumluluk sayılmaz.
// Hiçbir sonuç otomatik onaylanmaz; nihai karar kullanıcıdadır.
import { AILELER, norm, GENEL, yazimDuzelt } from './sozluk.js';
import { ozellikCikar, OZELLIKLER, degerYaz } from './ozellik.js';
import { PROFIL, adaylar as adayListesi } from './tabani.js';
import { kodAnahtar } from '../katalog.js';
import { rakipBul } from './rakip.js';
import { katalogDisiBul } from './uretici.js';

// Tanımlayıcı özellik grupları: talep bunlardan birini tam karşılıyorsa "tam uyumlu" olabilir
const YETERLI = {
  asma: [['cene_malzeme', 'kelepce_yukseklik']], salter: [['salter_sinif', 'pin'], ['salter_sinif', 'kol_genislik']],
  vana: [['vana_tipi', 'vana_dn']], hasp: [['iletken_degil', 'kelepce_cap'], ['iletken_degil', 'cene_acikligi'], ['malzeme', 'cene_acikligi']],
  fis: [['fis_tipi', 'fis_olcu'], ['fis_tipi', 'kablo_cap']], kablo: [['kablo_uzunluk', 'kablo_cap']], istasyon: [['kapasite']],
  set: [['parca']], kutu: [['kapasite']], etiket: [],
};
// Her ailede talepte belirtilmesi beklenen bilgiler (eksikse kullanıcıya söylenir)
const TALEPTE_BEKLENEN = {
  asma: ['cene_malzeme', 'kelepce_yukseklik', 'renk', 'anahtar'], salter: ['salter_sinif', 'pin'], vana: ['vana_tipi', 'vana_dn'],
  hasp: ['iletken_degil', 'kelepce_cap', 'kapasite'], fis: ['fis_tipi', 'fis_olcu'], kablo: ['kablo_uzunluk', 'kablo_cap'],
  istasyon: ['kapasite'], set: ['parca'], kutu: ['kapasite'], etiket: [],
};

// ---- aile tespiti
const AILE_KURAL = [
  ['set', /(eked|loto|elektrik(sel)?|mekanik(sel)?|vana|pnomatik|kisisel|grup|mini|universal|elektrikci|kilitleme|istasyon) seti\b|(eked|loto|elektrik(sel)?|mekanik(sel)?|mini|universal) kiti\b|lockout (kit|set)|loto (kit|set)|\b\d+ parca/, 6],
  ['istasyon', /istasyon|station|kilit panosu|golge pano|shadow board|kilit (dolabi|askisi)|aski ekipman|kilit saklama|anahtar (yonetim|dolabi|panosu)|key (cabinet|management)/, 6],
  ['kutu', /grup (kilit(leme)? )?kutu|(?<!(fis|fisi|priz|plug) )kilit(leme)? kutusu(?! seti)|lock ?box|(eked|loto|kilitleme|bel) cantasi|pouch|lockout bag/, 5],
  ['etiket', /uyari etiketi|eked etiketi|kilitleme etiketi|askili (uyari )?etiket|iskele etiketi|\btag\b|levha/, 5],
  ['hasp', /coklandir|coklayici|\bhasp\b|makas(li)? kilit|termik salter kilit/, 5],
  ['vana', /vana|valve|\bdn ?\d|kor flans|blind flange|gaz tupu|tup vana/, 4],
  ['fis', /\bfis\b|fisi\b|fis kilid|plug lock|pnomatik|pneumatic|hava baglanti|quick ?coupl|priz|socket|varil|drum|glad ?hand|guc kablosu|gaz tupu|tup vana/, 4],
  ['salter', /salter|sarter|sigorta|devre kesici|breaker|\bmcb\b|\bmccb\b|\bmcbb\b|otomat|kacak akim|izolator|\btblo\b|pin ?(out|in)|\bpos\b|\bpis\b|\bpow\b|buton|push ?button|acil stop|e-?stop|duvar anahtari|pendant|vinc kumanda|kumanda kilif/, 4],
  ['kablo', /kablo(lu)? kilitleme|kablolu kilit(?!.*asma)|cable lockout|cable lock/, 4],
  ['asma', /asma ?kili[td]|padlock|emniyet kilid|kisisel kilit(?!leme)|guvenlik kilid|loto kilid|safety lock\b/, 3],
];
export function aileTespit(metin) {
  const n = norm(metin);
  const puan = {};
  for (const [a, re, w] of AILE_KURAL) if (re.test(n)) puan[a] = (puan[a] || 0) + w;
  // "asma kilit" başka ürünle birlikte geçiyorsa (istasyon / set / kutu) ana ürün o olur
  if (puan.asma && (puan.set || puan.istasyon || puan.kutu || puan.hasp)) delete puan.asma;
  // "kablolu asma kilit" bir asma kilittir
  if (puan.kablo && /asma ?kili[td]|padlock/.test(n)) delete puan.kablo;
  // şalter kelimesi fiş / vana kilidi tarifinde yan anlamda geçebilir; ürün adının başındaki ifade önceliklidir
  const list = Object.entries(puan).sort((a, b) => b[1] - a[1]);
  if (!list.length) return { aile: null, alternatif: [], puan: {} };
  if (list.length > 1 && list[0][1] === list[1][1]) {
    // eşitlikte ilk geçen ifade (ürün adı genelde başta)
    const yer = a => { const r = AILE_KURAL.find(x => x[0] === a)[1]; const m = n.match(r); return m ? m.index : 1e9; };
    list.sort((x, y) => (y[1] - x[1]) || (yer(x[0]) - yer(y[0])));
  }
  return { aile: list[0][0], alternatif: list.slice(1).map(x => x[0]), puan };
}

// ---- kod ayıklama (boşlukla ayrılmış parçalar asla birleştirilmez)
const STANDART = /^(DN|PN|IP|TS|EN|ISO|DIN|IEC|NFPA|OSHA|AISI|ANSI|BS|CEE|UV|PA|PP|PC|ABS|PVC|PE|HDPE|SS|MCB|MCCB|POS|PIS|POW|TBLO|KD|KA|MK|KAMK|LOTO|EKED|CNC|LED|USB|DC|AC|M\d)$/;
export function kodlariAyikla(metin) {
  const up = String(metin || '').toUpperCase().replace(/[‐‑‒–—―]/g, '-').replace(/(?<![A-Z0-9])BD[\s_.]+(?=[A-Z0-9])/g, 'BD-');
  const ic = [], dis = [];
  for (const m of up.matchAll(/(?<![A-Z0-9-])([A-Z]{1,6}\d{0,6}[A-Z]{0,4}(?:-[A-Z0-9]{1,8}){1,4}|[A-Z]{1,4}\d{2,6}[A-Z]{0,4})(?![A-Z0-9-])/g)) {
    const t = m[1];
    if (!/\d/.test(t) && !/^BD-/.test(t) && !/-[A-Z]{2,}\d|-\d/.test(t)) { if (!/[A-Z]+-[A-Z]+-[A-Z0-9]+/.test(t)) continue; }
    if (STANDART.test(t.split('-')[0]) && !t.startsWith('BD-')) continue;
    if (/^(DN|PN|M)\d+$/.test(t)) continue;
    if (/^BD[A-Z]\d/.test(t)) { ic.push('BD-' + t.slice(2)); continue; } // "BDG52" → BD-G52
    if (t.startsWith('BD-')) ic.push(t); else if (t.length >= 3 && /[A-Z]/.test(t) && /\d|-[A-Z]{2,}/.test(t)) dis.push(t);
  }
  return { ic: [...new Set(ic)], dis: [...new Set(dis)] };
}

// ---- metin benzerliği (eş anlamlılar normalize edilir; genel kelimeler sayılmaz)
const KANON = [
  [/evrensel|universal|univ/g, 'universal'], [/coklandir\w*|coklayici\w*|hasp/g, 'hasp'], [/dielektrik|iletken olmayan|non conductive|nonconductive/g, 'dielektrik'],
  [/minyatur|mini/g, 'mini'], [/sarter|salter|breaker/g, 'salter'], [/padlock|asma kilit\w*/g, 'asmakilit'], [/plug|fis\w*/g, 'fis'],
];
function belirteçler(t) {
  let n = norm(t);
  for (const [re, k] of KANON) n = n.replace(re, k);
  return new Set(n.replace(/[^a-z0-9]+/g, ' ').split(' ').filter(w => w.length > 2 && !GENEL.has(w) && !/^\d+$/.test(w)).map(w => w.slice(0, 6)));
}
const benzerlik = (a, b) => { if (!a.size || !b.size) return 0; let k = 0; for (const x of a) if (b.has(x)) k++; return k / Math.min(a.size, b.size + 2); };

// ---- özellik karşılaştırma: { durum: 'esles'|'farkli'|'kismi'|'bilinmiyor', aciklama }
const yakin = (a, b, tol) => Math.abs(a - b) <= tol;
function karsilastir(key, t, u, aile) {
  const tv = t.deger, uv = u?.deger;
  if (!u) return { durum: 'bilinmiyor' };
  const tanim = OZELLIKLER[key];
  if (key === 'sicaklik') { // ürün aralığı talep aralığını kapsamalı
    const ok = (uv.min ?? -999) <= (tv.min ?? 999) && uv.max >= tv.max;
    return ok ? { durum: 'esles' } : { durum: 'farkli', aciklama: 'Ürünün sıcaklık aralığı talebi karşılamıyor' };
  }
  if (tanim.tur === 'enum') {
    if (key === 'salter_sinif') {
      const hepsi = tv.every(x => uv.includes(x)), biri = tv.some(x => uv.includes(x));
      return hepsi ? { durum: 'esles' } : biri ? { durum: 'kismi', aciklama: `${tv.filter(x => !uv.includes(x)).map(x => degerYaz(key, { deger: [x] })).join(', ')} uyumu kaynakta yok` } : { durum: 'farkli' };
    }
    if (key === 'vana_tipi' && uv.includes('universal')) return { durum: 'esles', aciklama: 'Universal vana kilidi' };
    if (key === 'cene_malzeme') {
      const celik = v => v === 'celik' || v === 'paslanmaz';
      const ok = tv.some(x => uv.includes(x) || (x === 'celik' && uv.some(celik)));
      if (ok && uv.length > 1 && uv.some(x => !tv.includes(x) && !(x === 'paslanmaz' && tv.includes('celik')))) return { durum: 'kismi', aciklama: 'Kaynakta kilit kolu malzemesi çelişkili' };
      return ok ? { durum: 'esles' } : { durum: 'farkli' };
    }
    const ok = tv.some(x => uv.includes(x));
    if (!ok && key === 'renk' && u.secenekli) return { durum: 'kismi', aciklama: 'Farklı renk sipariş üzerine' };
    return ok ? { durum: 'esles' } : { durum: 'farkli' };
  }
  if (tanim.tur === 'bool') return tv === uv ? { durum: 'esles' } : { durum: 'farkli' };
  if (tanim.tur === 'boyut') {
    const a = [...tv].sort((x, y) => x - y), b = [...uv].sort((x, y) => x - y);
    if (a.length !== b.length) return { durum: 'kismi', aciklama: 'Boyut sayısı farklı' };
    const fark = Math.max(...a.map((x, i) => Math.abs(x - b[i]) / Math.max(x, b[i])));
    return fark <= 0.06 ? { durum: 'esles' } : fark <= 0.2 ? { durum: 'kismi', aciklama: `Ölçüler yakın ama aynı değil (en büyük fark %${Math.round(fark * 100)})` } : { durum: 'farkli' };
  }
  // sayısal
  const tmin = tv.min ?? tv.max, tmax = tv.max;
  const umin = uv.min, umax = uv.max;
  switch (key) {
    case 'vana_dn': {
      const lo = umin ?? 0, tol = 3;
      if (tmin >= lo - tol && tmax <= umax + tol) return { durum: 'esles' };
      if (tmax < lo - tol || tmin > umax + tol) return { durum: 'farkli' };
      const ortu = (Math.min(tmax, umax) - Math.max(tmin, lo)) / Math.max(1, tmax - tmin);
      if (ortu < 0.3) return { durum: 'farkli' }; // yalnızca sınırda değiyor
      return { durum: 'kismi', aciklama: 'Çap aralığı kısmen örtüşüyor' };
    }
    case 'kablo_cap':
      // kablolu kilitte ürünün kendi kablo kalınlığı (eşitlik); fiş kilidinde kabul edilen en büyük kablo çapı (≤)
      if (aile === 'kablo') { const tol = Math.max(0.3, tmax * 0.08); return tmax >= (umin ?? umax) - tol && tmax <= umax + tol ? { durum: 'esles' } : { durum: 'farkli' }; }
      return tmax <= umax + 0.3 ? { durum: 'esles' } : { durum: 'farkli' };
    case 'kol_genislik': case 'delik_araligi': case 'fis_olcu': case 'fis_boy': case 'kilit_uyumu': case 'kapasite': case 'parca':
      if (key === 'parca' && umin !== null && umin !== undefined) return yakin(tmax, umax, Math.max(2, umax * 0.15)) ? { durum: 'esles' } : { durum: 'farkli' };
      return tmax <= umax + (key === 'kapasite' || key === 'parca' ? 0 : 0.3) ? { durum: 'esles' } : { durum: 'farkli' };
    case 'kablo_uzunluk':
      return tmax <= umax + 0.05 ? { durum: 'esles' } : { durum: 'farkli' };
    default: { // kelepçe çapı / yüksekliği, çene açıklığı, kilit deliği: değer eşit (tolerans)
      const tol = Math.max(0.6, tmax * 0.05);
      if (umin === null || umin === undefined) return tmax <= umax + tol ? { durum: 'esles' } : { durum: 'farkli' };
      if (tmax >= umin - tol && tmin <= umax + tol) return { durum: 'esles' };
      return { durum: 'farkli' };
    }
  }
}

// ---- ana fonksiyon
// ---- öğrenilen eşleştirmeler (yönetici düzeltmeleri): ücretli servis yok, yalnızca metin / kod benzerliği
export function ogrenmeMetni({ ad = '', teknik = '', model = '', ham = '' }) {
  return [ad, teknik, model].filter(Boolean).join(' · ') || ham || '';
}
export function ogrenmeAnahtari(metin) {
  return norm(metin).replace(/[^a-z0-9]+/g, ' ').trim();
}
// DB satırlarını motorun kullanacağı biçime getirir
export function ogrenmeHazirla(rows) {
  return (rows || []).filter(r => r.active !== false).map(r => ({
    id: r.id, kod: r.code, ifade: r.phrase, anahtar: r.phrase_norm || ogrenmeAnahtari(r.phrase),
    kodlar: (r.ext_codes || []).map(kodAnahtar), bel: belirteçler(r.phrase), kez: r.uses || 1,
  }));
}
function ogrenmeBul(metin, kodlar, ogrenilen) {
  if (!ogrenilen?.length) return [];
  const an = ogrenmeAnahtari(metin), bel = belirteçler(metin), dis = new Set(kodlar.dis.map(kodAnahtar));
  const out = [];
  for (const o of ogrenilen) {
    let b = 0, neden = '';
    if (o.anahtar === an) { b = 1; neden = 'aynı ifade'; }
    else if (o.kodlar.some(k => dis.has(k))) { b = 0.95; neden = 'aynı harici model kodu'; }
    else {
      const kes = [...bel].filter(x => o.bel.has(x)).length, bir = new Set([...bel, ...o.bel]).size;
      const j = bir ? kes / bir : 0;
      if (j >= 0.75 && kes >= 2) { b = j * 0.9; neden = 'benzer ifade'; }
    }
    if (b) out.push({ ...o, benzerlik: Math.round(b * 100) / 100, neden });
  }
  // aynı ürün için en güçlü kayıt
  const enIyi = new Map();
  for (const o of out.sort((x, y) => y.benzerlik - x.benzerlik || y.kez - x.kez)) if (!enIyi.has(o.kod)) enIyi.set(o.kod, o);
  return [...enIyi.values()];
}

export function urunOner({ ad = '', teknik = '', model = '', ham = '' }, taban, { limit = 10, ogrenilen = [] } = {}) {
  const metin = [ad, teknik, model].filter(Boolean).join(' · ') || ham;
  const kodlar = kodlariAyikla([model, ad, teknik, ham].join(' '));
  const adaylar = adayListesi(taban);
  const kodHarita = new Map(adaylar.map(a => [kodAnahtar(a.kod), a]));
  // aile kodları (BD-K45/K46) da yazılabilir
  for (const u of taban) if (u.aile_kodu) kodHarita.set(kodAnahtar(u.kod), adayListesi([u])[0]);
  // yönetici tarafından tanımlanmış harici model kodları
  const harici = new Map();
  for (const a of adaylar) for (const h of a.urun.duzeltme?.harici_kodlar || []) harici.set(kodAnahtar(h), a);

  let birebir = null, kodNotu = null, katalogDisi = null, renkSecenek = null;
  for (const k of kodlar.ic) {
    const a = kodHarita.get(kodAnahtar(k)); if (a) { birebir = a; break; }
    // renk eki eksik yazılmış katalog kodu: BD-G12 → BD-G12-YLW
    const renkli = adaylar.filter(x => kodAnahtar(x.kod.replace(/-(RED|YLW|YEL|BLUE|GRN|BLK|WHITE|ORJ|PRP)$/, '')) === kodAnahtar(k));
    if (renkli.length === 1) { birebir = renkli[0]; kodNotu = `${k} → ${renkli[0].kod} (katalog kodunda renk eki var; talepte yazılmamış)`; break; }
    // birden fazla renk varyantı: otomatik seçim yapılmaz; hepsi aday olur, seçim yöneticide
    if (renkli.length > 1) { renkSecenek = { kod: k, kodlar: renkli.map(x => x.kod) }; kodNotu = null; break; }
    kodNotu = `${k} katalogda yok`;
    // sitemizde ayrı ürün sayfası yok; üretici kataloğunda varsa "katalog dışı orijinal ürün"
    if (!katalogDisi && !renkSecenek) katalogDisi = katalogDisiBul(k, aileTespit);
  }
  // "G01-RED" gibi öneksiz yazılmış katalog kodu
  if (!birebir) for (const k of kodlar.dis) { const a = kodHarita.get(kodAnahtar('BD-' + k)); if (a && /\d/.test(k)) { birebir = a; kodNotu = `${k} → ${a.kod} (BD- öneki eksik yazılmış; kodu teyit edin)`; kodlar.dis = kodlar.dis.filter(x => x !== k); break; } }
  if (!birebir) for (const k of kodlar.dis) { const a = harici.get(kodAnahtar(k)); if (a) { birebir = a; kodNotu = `${k} harici kodu daha önce ${a.kod} ile eşlendi (yönetici tanımı)`; break; } }

  // yazım hataları (sektör sözlüğü ile; kodlar korunur)
  const yd = (() => {
    const ad2 = yazimDuzelt(norm(ad)), tum = yazimDuzelt(norm(metin));
    return { metin: tum.duzeltilen.length ? tum.metin : metin, ad: ad2.duzeltilen.length ? ad2.metin : ad, duzeltilen: tum.duzeltilen };
  })();
  const rakip = rakipBul(metin);
  // ambalaj / satış birimi ifadeleri ürün tipi değildir: "1 AD = 1 SET = 3 PARÇA (KİLİT + 2 ANAHTAR)"
  const AMBALAJ = /\b\d+\s*(ad|adet|pcs|pc)\.?\s*=\s*\d+\s*(set|takim|paket|kutu)\b(\s*=\s*\d+\s*parca)?(\s*\([^)]*\))?/gi;
  if (AMBALAJ.test(norm(yd.metin))) { yd.ambalaj = (norm(yd.metin).match(AMBALAJ) || [])[0]; yd.metin = norm(yd.metin).replace(AMBALAJ, ' '); }
  const tes0 = aileTespit(yd.metin);
  // rakip modelin / katalog dışı orijinal ürünün tipi biliniyorsa ve talepten tip anlaşılamadıysa onu kullan
  const tes = !tes0.aile && renkSecenek ? { ...tes0, aile: kodHarita.get(kodAnahtar(renkSecenek.kodlar[0])).urun.aile, alternatif: [] } : !tes0.aile && rakip.modeller[0] ? { ...tes0, aile: rakip.modeller[0].aile, alternatif: [] } : !tes0.aile && katalogDisi ? { ...tes0, aile: katalogDisi.aile, alternatif: [] } : tes0;
  const aile = birebir ? birebir.urun.aile : tes.aile;
  // model kodları ayrı alandır; özellik çıkarımında kod içindeki harf/sayılar (ör. -RED, Y6) kullanılmaz
  let ozMetin = yd.ambalaj ? yd.metin : yd.metin === metin ? metin : yd.metin.toUpperCase() === metin.toUpperCase() ? metin : yd.metin;
  for (const k of [...kodlar.ic, ...kodlar.dis]) ozMetin = ozMetin.replace(new RegExp(k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/-/g, '[-‐‑‒–—― ]?'), 'gi'), ' ');
  const talep = ozellikCikar(ozMetin, { kaynak: 'talep', aile });
  // Renk çelişkisi: tek renkli ürün tipinde açıklamada birden fazla renk ("SARI ... RENK: KIRMIZI")
  const celiskiler = [];
  if (talep.renk?.deger?.length > 1 && ['asma', 'hasp', 'salter', 'vana', 'fis', 'kablo'].includes(aile)) {
    const etiket = (norm(metin).match(/renk\w*\s*[:=]\s*([a-z]+)/) || [])[1];
    const kdRenk = katalogDisi?.ozellik?.renk ? degerYaz('renk', katalogDisi.ozellik.renk) : (birebir?.ozellik?.renk ? degerYaz('renk', birebir.ozellik.renk) : null);
    const kodAd = katalogDisi?.kod || birebir?.kod;
    celiskiler.push({ ozellik: 'renk', degerler: degerYaz('renk', talep.renk), aciklama: `Renk çelişkisi: açıklamada ${talep.renk.deger.map(x => degerYaz('renk', { deger: [x] })).join(' ve ')} birlikte geçiyor${etiket ? ` ("RENK: ${etiket.toUpperCase()}" alanı ayrıca yazılmış)` : ''}${kodAd && kdRenk ? `; ürün kodu ${kodAd} ${katalogDisi ? 'üretici kataloğunda' : 'katalogumuzda'} ${kdRenk}` : ''}. Renk eşleştirmede kullanılmadı — müşteriden teyit alın.` });
    delete talep.renk;
  }
  // rakip modelin üretici tarafından yayımlanmış bilgisi: talepte yazmayan özellikleri tamamlar (kaynağıyla)
  for (const rm of rakip.modeller) if (!aile || rm.aile === aile) for (const [k, v] of Object.entries(rm.ozellik)) {
    if (talep[k]) continue;
    talep[k] = { deger: v, kaynak: [{ alan: `Rakip model ${rm.marka} ${rm.model} (üretici sayfası)`, ham: rm.ham, url: rm.url }], rakip: true };
  }
  // aileye ait olmayan özellikler talepte yan anlamda geçmiş olabilir
  if (aile !== 'salter') { delete talep.pin; if (!['salter'].includes(aile)) delete talep.salter_sinif; }
  if (aile !== 'vana') delete talep.vana_tipi;
  if (aile !== 'fis') delete talep.fis_tipi;
  if (aile !== 'asma') delete talep.cene_malzeme;
  const boy = /kucuk boy|small size/.test(norm(metin)) ? 'kucuk' : /buyuk boy|large|genis boy/.test(norm(metin)) ? 'buyuk' : null;

  const profil = PROFIL[aile] || { kritik: [], varyant: [], diger: [] };
  const kritikSet = new Set(profil.kritik);
  const talepKeys = Object.keys(talep).filter(k => OZELLIKLER[k]);
  const tBel = belirteçler(yd.ad || yd.metin);
  const sonuc = [], elenen = [];
  // Aday havuzu: ana ürün tipi + talepte geçen diğer tipler (ör. "küresel vana kilitleme çantası": vana ve çanta).
  // Ana tip dışındaki adaylar en fazla "teyit gerekir" olabilir ve sıralamada geride kalır.
  const ikincil = new Set(birebir ? [] : tes.alternatif);
  const havuz = birebir ? [birebir, ...adaylar.filter(a => a !== birebir && a.urun.aile === aile)] : aile ? adaylar.filter(a => a.urun.aile === aile || ikincil.has(a.urun.aile)) : adaylar;
  // yöneticinin daha önce benzer talepte seçtiği ürünler (farklı ürün tipinde olsa bile değerlendirilir)
  if (renkSecenek) for (const kod of renkSecenek.kodlar) { const x = kodHarita.get(kodAnahtar(kod)); if (x && !havuz.includes(x)) havuz.push(x); }
  const ogr = ogrenmeBul(metin, kodlar, ogrenilen);
  // talep, katalogdaki bir ürünün adıyla birebir aynıysa o ürün öne alınır (teknik kontrol yine yapılır)
  const adAnahtar = ad ? ogrenmeAnahtari(ad) : null;
  const ogrHarita = new Map(ogr.map(o => [o.kod, o]));
  for (const o of ogr) { const a = kodHarita.get(kodAnahtar(o.kod)); if (a && !havuz.includes(a)) havuz.push(a); }

  for (const a of havuz) {
    const esles = [], farkli = [], eksik = [], kismi = [];
    for (const key of talepKeys) {
      let r = karsilastir(key, talep[key], a.ozellik[key], aile);
      // "120 mm'ye kadar fiş" gibi bağlamsız ölçü: çap değil fiş boyu olabilir — boya uyuyorsa teyit gerekir
      if (key === 'fis_olcu' && r.durum !== 'esles' && a.ozellik.fis_boy && !talep.fis_boy && karsilastir('fis_boy', talep.fis_olcu, a.ozellik.fis_boy, aile).durum === 'esles')
        r = { durum: 'kismi', aciklama: `Talepteki ölçü fiş boyuna (${degerYaz('fis_boy', a.ozellik.fis_boy)}) uyuyor; çap mı boy mu teyit edin` };
      const satir = { ozellik: key, ad: OZELLIKLER[key].ad, talep: degerYaz(key, talep[key]), urun: a.ozellik[key] ? degerYaz(key, a.ozellik[key]) : 'kaynakta yok', kritik: kritikSet.has(key), aciklama: r.aciklama, kaynak: a.ozellik[key]?.kaynak?.[0]?.alan || null, url: a.ozellik[key]?.kaynak?.[0]?.url, uretici: a.ozellik[key]?.uretici ? true : undefined };
      if (r.durum === 'esles') esles.push(satir);
      else if (r.durum === 'farkli') farkli.push(satir);
      else if (r.durum === 'kismi') kismi.push(satir);
      else eksik.push(satir);
    }
    // iletken olmayan talep, metal ürün: uyuşmazlık
    if (talep.iletken_degil && !a.ozellik.iletken_degil) {
      const metal = (a.ozellik.malzeme?.deger || []).some(m => ['celik', 'paslanmaz', 'aluminyum', 'cinko', 'pirinc'].includes(m));
      const i = eksik.findIndex(x => x.ozellik === 'iletken_degil');
      if (metal && i > -1) { const [x] = eksik.splice(i, 1); farkli.push({ ...x, urun: `İletken (${degerYaz('malzeme', a.ozellik.malzeme)})` }); }
    }
    if (boy) {
      const un = norm(a.urun.ad);
      const ub = /buyuk boy|buyuk |genis/.test(un) ? 'buyuk' : /kucuk|mini/.test(un) ? 'kucuk' : null;
      if (ub && ub !== boy) farkli.push({ ozellik: 'boy', ad: 'Boy', talep: boy === 'kucuk' ? 'Küçük boy' : 'Büyük boy', urun: ub === 'kucuk' ? 'Küçük boy' : 'Büyük boy', kritik: false });
    }
    const kritikFark = farkli.filter(x => x.kritik);
    const kod = a === birebir;
    const og = ogrHarita.get(a.kod);
    const adAyni = adAnahtar && ogrenmeAnahtari(a.urun.ad) === adAnahtar;
    if (kritikFark.length && !kod) {
      if (og) og.elendi = kritikFark.map(x => `${x.ad}: talep ${x.talep}, ürün ${x.urun}`).join('; ');
      elenen.push({ kod: a.kod, ad: a.urun.ad, neden: kritikFark.map(x => `${x.ad}: talep ${x.talep}, ürün ${x.urun}`).join('; '), _p: esles.length * 2 + (a.urun.aile === aile ? 1 : 0) + benzerlik(tBel, belirteçler(a.urun.ad)) });
      continue;
    }
    const kritikEksik = eksik.filter(x => x.kritik).concat(kismi.filter(x => x.kritik));
    const talepteYok = (TALEPTE_BEKLENEN[aile] || []).filter(k => !talep[k]).map(k => OZELLIKLER[k].ad);
    const yeterli = (YETERLI[aile] || []).some(g => g.every(k => esles.some(x => x.ozellik === k)));
    let durum;
    if (kod && !kritikFark.length && !kritikEksik.length) durum = 'tam';
    else if (!kod && yeterli && !farkli.length && !kismi.length && !kritikEksik.length) durum = 'tam';
    else if (kritikEksik.length || (!esles.some(x => x.kritik) && !kod)) durum = 'eksik';
    else durum = 'muadil';
    if (kod && kritikFark.length) durum = 'muadil';
    // Ürün sayfasında olmayıp yalnızca üretici kataloğundan gelen kritik bilgi, yönetici onaylayana kadar kesin uyum sayılmaz
    const ureticiyeDayali = esles.filter(x => x.kritik && x.uretici);
    if (durum === 'tam' && !kod && ureticiyeDayali.length && !a.urun.onayli) durum = 'muadil';
    // rakip ürünün muadili: talepte yazmayan, rakip model sayfasından gelen bilgiyle doğrulanan eşleşme kesin uyum sayılmaz
    const rakibeDayali = esles.filter(x => talep[x.ozellik]?.rakip);
    if (durum === 'tam' && rakibeDayali.length) durum = 'muadil';
    const farkliTip = aile && a.urun.aile !== aile && !kod;
    if (farkliTip) durum = og ? (durum === 'tam' ? 'muadil' : durum) : 'eksik';
    // aile geneli eş anlamlılar herkes için aynıdır; benzerlikte yalnızca ürüne özgü ifadeler sayılır
    const aileEs = new Set([...(AILELER[a.urun.aile]?.tr || []), ...(AILELER[a.urun.aile]?.en || [])]);
    const ozelEs = [...a.urun.es_anlamli.tr, ...a.urun.es_anlamli.en].filter(x => !aileEs.has(x));
    const benz = benzerlik(tBel, belirteçler(`${a.urun.ad} ${ozelEs.join(' ')}`));
    // aralık uyumunda daha dar (talebe yakın) aralık tercih edilir
    let darlik = 0;
    if (talep.vana_dn && a.ozellik.vana_dn) { const s = (a.ozellik.vana_dn.deger.max - (a.ozellik.vana_dn.deger.min ?? 0)) || 1; darlik = Math.min(1, ((talep.vana_dn.deger.max - (talep.vana_dn.deger.min ?? 0)) || 1) / s); }
    // "en fazla" türü değerlerde talebe en yakın ürün öne alınır (13 kilit için 13'lük kutu, 14'lükten önce)
    for (const k of ['kapasite', 'kablo_uzunluk', 'kablo_cap', 'kol_genislik', 'fis_olcu']) {
      if (talep[k] && a.ozellik[k] && esles.some(x => x.ozellik === k)) darlik += Math.min(1, talep[k].deger.max / a.ozellik[k].deger.max);
    }
    // birebir aynı değer (ör. 6 mm = 6 mm), yalnızca kapsayan değerden (≤ 6 kilit ⊇ 4 kilit) daha güçlü kanıttır
    const ayniDeger = esles.filter(x => x.kritik && x.talep === x.urun).length;
    const puan = (kod ? 1000 : 0) + ayniDeger * 6 + esles.filter(x => x.kritik).length * 40 + esles.filter(x => !x.kritik).length * 12
      - eksik.filter(x => x.kritik).length * 18 + kismi.filter(x => x.kritik).length * 14 + kismi.filter(x => !x.kritik).length * 5
      - farkli.length * 15 + benz * 20 - (a.urun.aile !== aile && !kod && !og ? 25 : 0) + (og ? 70 * og.benzerlik + Math.min(og.kez, 5) * 2 : 0) - (esles.some(x => x.aciklama === 'Universal vana kilidi') ? 8 : 0) + darlik * 6 - (a.varyant && a.urun.aile_kodu ? 0 : a.varyant ? 1 : 0) - (a.urun.celiski?.length ? 3 : 0);
    // güven: talepte belirtilen özelliklerin ne kadarı üründe doğrulandı (kelime sayısına dayanmaz)
    const toplam = talepKeys.length + (boy ? 1 : 0);
    const dogru = esles.length;
    let guven = toplam ? Math.round(100 * dogru / toplam) : 0;
    if (!kod && !esles.some(x => x.kritik)) guven = Math.min(guven, 35);
    if (kritikEksik.length) guven = Math.min(guven, 60);
    if (kod) guven = kritikFark.length || farkli.length ? Math.min(Math.max(guven, 30), kritikFark.length ? 50 : 75) : Math.max(guven, kritikEksik.length ? 70 : 95);
    if (!aile) guven = Math.min(guven, 25);
    const gerekce = [];
    if (adAyni) gerekce.push('Talep, katalog ürün adıyla birebir aynı');
    if (renkSecenek?.kodlar.includes(a.kod)) gerekce.push(`Talepteki ${renkSecenek.kod} kodunun renk varyantlarından biri (otomatik seçilmedi)`);
    if (og) gerekce.push(`Öğrenilen eşleştirme (${og.neden}): daha önce "${og.ifade.slice(0, 80)}" talebinde yönetici ${a.kod} seçti${og.kez > 1 ? ` (${og.kez} kez)` : ''}. Teknik kontrol yine de yapıldı.`);
    if (kod) gerekce.push(kodNotu || `Talepteki ürün kodu ${a.kod} ile birebir aynı`);
    if (aile && a.urun.aile !== aile && !kod) gerekce.push(`Ürün tipi farklı: talep ${AILELER[aile].ad}, ürün ${AILELER[a.urun.aile]?.ad || a.urun.aile} — talepte bu tip de geçiyor`);
    else if (aile) gerekce.push(`Ürün tipi: ${AILELER[aile].ad}`);
    if (esles.length) gerekce.push(`Doğrulanan: ${esles.map(x => x.ad.toLocaleLowerCase('tr')).join(', ')}`);
    if (rakibeDayali.length) gerekce.push(`Rakip model bilgisiyle karşılaştırıldı: ${rakibeDayali.map(x => x.ad.toLocaleLowerCase('tr')).join(', ')}`);
    if (ureticiyeDayali.length) gerekce.push(`Üretici kataloğundan doğrulanan (ürün sayfasında yok, yönetici onayı bekliyor): ${ureticiyeDayali.map(x => x.ad.toLocaleLowerCase('tr')).join(', ')}`);
    if (kritikEksik.length) gerekce.push(`Teyit gerekir: ${kritikEksik.map(x => x.ad.toLocaleLowerCase('tr')).join(', ')}`);
    if (a.varyant && a.varyant_notu) gerekce.push(`Varyant: ${a.varyant_notu}`);
    sonuc.push({
      kod: a.kod, aile_kodu: a.urun.kod, ad: a.urun.ad, gorsel: a.gorsel, kategori: a.urun.kategori, kaynak: a.urun.kaynak, varyant: a.varyant,
      _benz: og || adAyni || renkSecenek?.kodlar.includes(a.kod) ? 1 : benz, ad_ayni: adAyni || undefined, renk_secenegi: renkSecenek?.kodlar.includes(a.kod) || undefined, ogrenilen: og ? { id: og.id, benzerlik: og.benzerlik, neden: og.neden, ifade: og.ifade, kez: og.kez } : undefined, durum, kod_esles: kod, puan: Math.round(puan * 10) / 10, guven, dogrulanan: dogru, talep_ozellik_sayisi: toplam,
      eslesen: esles, farkli, eksik: [...kismi, ...eksik], talepte_yok: talepteYok, gerekce, celiski: a.urun.celiski || [],
      varyant_farki_bilinmiyor: a.varyant && !a.varyant_notu ? true : undefined,
    });
  }
  const SIRA = { tam: 0, muadil: 1, eksik: 2 };
  // aynı ifade / aynı harici kod için yöneticinin önceki seçimi (teknik olarak elenmediyse) en üstte gösterilir;
  // durumu yine teknik karşılaştırmadan gelir, yani kesin uyum sayılmaz.
  const ogOnce = x => (x.kod_esles ? 0 : x.renk_secenegi ? 1 : x.ogrenilen?.benzerlik >= 0.95 ? 1 : x.ad_ayni ? 2 : 3);
  sonuc.sort((x, y) => (ogOnce(x) - ogOnce(y)) || (SIRA[x.durum] - SIRA[y.durum]) || (y.puan - x.puan) || x.kod.localeCompare(y.kod));
  // aynı modelin farklı renkleri: renk farkı muadil olarak kalır, en üste talep edilen renk gelir
  const uyarilar = [];
  if (!aile) uyarilar.push('Ürün tipi talepten anlaşılamadı; adaylar yalnızca metin benzerliğine göre sıralandı. Elle seçim yapın.');
  if (tes.alternatif.length && !birebir) uyarilar.push(`Talep başka ürün tiplerini de anıyor (${tes.alternatif.map(a => AILELER[a].ad).join(', ')}); ürün tipini kontrol edin.`);
  if (birebir && kodNotu) uyarilar.push(kodNotu);
  if (renkSecenek) uyarilar.unshift(`${renkSecenek.kod} katalogda birden fazla renkte var (${renkSecenek.kodlar.join(', ')}); talepteki kodda renk eki yok. Otomatik seçim yapılmadı — renk${talep.renk ? '' : ' talepte de belirtilmemiş,'} müşteriden teyit ederek seçin.`);
  for (const c of celiskiler) uyarilar.unshift(c.aciklama);
  let kdKarsilastirma = null;
  if (katalogDisi) {
    uyarilar.unshift(`${katalogDisi.kod} üretici kataloğunda var (${katalogDisi.baslik}) ancak sitemizde ayrı ürün sayfası yok: katalog dışı orijinal ürün. Fiyat, stok ve teslim süresi tedarikçiden teyit edilmeden teklif verilmemeli.`);
    for (const f of katalogDisi.surum_farki) uyarilar.push(`Üretici bilgisi sürümler arasında farklı — ${OZELLIKLER[f.ozellik].ad}: 2015 kataloğunda ${f.eski}, güncel web sayfasında ${f.guncel}. Müşterinin istediği değer ${talep[f.ozellik] ? degerYaz(f.ozellik, talep[f.ozellik]) : 'belirtilmemiş'}; güncel değeri tedarikçiden teyit edin.`);
    kdKarsilastirma = Object.keys({ ...talep, ...(celiskiler.length ? { renk: 1 } : {}) }).filter(k => OZELLIKLER[k] && katalogDisi.ozellik[k]).map(k => {
      if (k === 'renk' && !talep.renk) return { ozellik: k, ad: OZELLIKLER[k].ad, talep: celiskiler.find(c => c.ozellik === 'renk')?.degerler || '—', urun: degerYaz(k, katalogDisi.ozellik[k]), durum: 'celiski' };
      const r = karsilastir(k, talep[k], katalogDisi.ozellik[k], aile);
      return { ozellik: k, ad: OZELLIKLER[k].ad, talep: degerYaz(k, talep[k]), urun: degerYaz(k, katalogDisi.ozellik[k]), durum: r.durum, kaynak: katalogDisi.ozellik[k].kaynak[0]?.alan };
    });
  }
  for (const rm of rakip.modeller) uyarilar.push(`Rakip ürün: ${rm.ad} (${rm.model}). Muadil, üreticinin yayımladığı teknik özelliklere göre arandı; kaynak: ${rm.url}`);
  if (rakip.markalar.length && !rakip.modeller.length) uyarilar.push(`Rakip marka: ${rakip.markalar.join(', ')}. Model bilgisi doğrulanmış listede yok; muadil yalnızca talepte yazan özelliklere göre arandı.`);
  if (yd.duzeltilen.length) uyarilar.push(`Yazım düzeltilerek değerlendirildi: ${yd.duzeltilen.map(([a, b]) => `${a} → ${b}`).join(', ')}`);
  for (const o of ogr) if (o.elendi) uyarilar.push(`Öğrenilen eşleştirme ${o.kod} bu talepte teknik olarak uyuşmuyor (${o.elendi}); geçmiş seçime dayanılarak önerilmedi.`);
  if (kodlar.dis.length) uyarilar.push(`Harici model kodu: ${kodlar.dis.join(', ')} — katalog kodu değil; muadil seçimi teknik özelliklere göre yapıldı.`);
  if (kodlar.ic.length && !birebir && !katalogDisi && !renkSecenek) uyarilar.push(`${kodlar.ic.join(', ')} katalogda bulunamadı.`);
  const talepteYok = (TALEPTE_BEKLENEN[aile] || []).filter(k => !talep[k] && !celiskiler.some(c => c.ozellik === k)).map(k => OZELLIKLER[k].ad);
  if (talepteYok.length && aile && !birebir) uyarilar.push(`Talepte belirtilmemiş: ${talepteYok.join(', ')}.`);
  if (katalogDisi) { const i = uyarilar.findIndex(u => u.startsWith(`${katalogDisi.kod} üretici kataloğunda var`)); if (i > 0) uyarilar.unshift(...uyarilar.splice(i, 1)); }
  // ürün tipi belli değilse yalnızca metin olarak gerçekten benzeyen ürünler aday olur
  if (!aile && !birebir) { for (let i = sonuc.length - 1; i >= 0; i--) if (!(sonuc[i]._benz >= 0.34)) sonuc.splice(i, 1); sonuc.sort((x, y) => y.puan - x.puan); }
  // Birden fazla ürün talebi aynı ölçüde karşılıyorsa bunu açıkça belirt (seçim yöneticide)
  let esdeger = [];
  if (sonuc.length > 1 && !sonuc[0].kod_esles && !renkSecenek) {
    const ilk = sonuc[0];
    const imza = x => `${x.durum}|${x.eslesen.map(e => e.ozellik).sort().join(',')}|${x.farkli.length}|${!!x.ad_ayni}`;
    esdeger = sonuc.filter(x => imza(x) === imza(ilk) && x.aile_kodu !== ilk.aile_kodu || x === ilk).filter((x, i, arr) => arr.findIndex(y => y.aile_kodu === x.aile_kodu) === i);
    if (ilk.ad_ayni) esdeger = sonuc.filter(x => x.ad_ayni);
    if (esdeger.length > 1) {
      const kodlarE = esdeger.slice(0, 8).map(x => x.kod);
      uyarilar.unshift(ilk.ad_ayni
        ? `Katalogda bu adı taşıyan ${esdeger.length} ürün var (${kodlarE.join(', ')}); ayırt edici ölçü / kapasite talepte yok — doğru modeli seçin.`
        : `Birden fazla ürün talepteki teknik özellikleri aynı ölçüde karşılıyor (${kodlarE.join(', ')}${esdeger.length > 8 ? '…' : ''}); aralarındaki fark talepte belirtilmemiş — seçim sizde.`);
    } else esdeger = [];
  }
  let durum = sonuc.length ? sonuc[0].durum : 'yok';
  if (!aile && sonuc.length && !birebir) durum = 'eksik';
  for (const x of sonuc) delete x._benz;
  return {
    aile, aile_ad: aile ? AILELER[aile].ad : null, talep_ozellik: talep, kodlar, durum,
    adaylar: sonuc.slice(0, limit), aday_sayisi: sonuc.length,
    elenen: elenen.sort((x, y) => y._p - x._p).slice(0, 12).map(({ _p, ...e }) => e), elenen_sayisi: elenen.length,
    uyarilar, renk_secenek: renkSecenek, esdeger: esdeger.map(x => x.kod), celiskiler, katalog_disi: katalogDisi ? { ...katalogDisi, karsilastirma: kdKarsilastirma } : null, ogrenilen: ogr.map(o => ({ id: o.id, kod: o.kod, benzerlik: o.benzerlik, neden: o.neden, elendi: o.elendi || null })),
  };
}
