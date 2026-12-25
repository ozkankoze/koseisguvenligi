// Özellik çıkarıcı: bir metinden (katalog alanı, ürün adı, açıklama ya da müşteri talebi) yapılandırılmış teknik
// özellikleri çıkarır. Bulunamayan özellik "bilinmiyor" kalır; tahmin yapılmaz.
import { norm, PIN, SALTER_SINIF, VANA_TIPI, FIS_TIPI, ANAHTAR, RENK, MALZEME, ILETKEN_DEGIL, incDN } from './sozluk.js';

// Özellik tanımları: ad, tür, birim, karşılaştırma biçimi
export const OZELLIKLER = {
  pin: { ad: 'Pim tipi (POS/PIS/POW/TBLO)', tur: 'enum', liste: PIN },
  salter_sinif: { ad: 'Şalter sınıfı', tur: 'enum', liste: SALTER_SINIF },
  vana_tipi: { ad: 'Vana tipi', tur: 'enum', liste: VANA_TIPI },
  fis_tipi: { ad: 'Fiş / bağlantı tipi', tur: 'enum', liste: FIS_TIPI },
  anahtar: { ad: 'Anahtar sistemi', tur: 'enum', liste: ANAHTAR },
  renk: { ad: 'Renk', tur: 'enum', liste: RENK },
  malzeme: { ad: 'Malzeme', tur: 'enum', liste: MALZEME },
  cene_malzeme: { ad: 'Kilit kolu (çene / kelepçe) malzemesi', tur: 'enum', liste: [['celik', 'Çelik'], ['paslanmaz', 'Paslanmaz çelik'], ['naylon', 'Naylon / plastik'], ['kablo', 'Çelik kablo'], ['aluminyum', 'Alüminyum']] },
  iletken_degil: { ad: 'İletken olmayan (dielektrik)', tur: 'bool' },
  universal: { ad: 'Universal / evrensel tasarım', tur: 'bool' },
  montaj: { ad: 'Montaj / sabitleme', tur: 'enum', liste: [['aletsiz', 'Aletsiz / elle sıkıştırmalı'], ['tornavida', 'Tornavida ile'], ['gecmeli', 'Geçmeli (snap-on)'], ['yapiskan', 'Yapışkanlı'], ['duvar', 'Duvara montaj'], ['tasinabilir', 'Taşınabilir']] },
  kapak: { ad: 'Kapak', tur: 'enum', liste: [['kapakli', 'Kapaklı'], ['kapaksiz', 'Kapaksız']] },
  kelepce_cap: { ad: 'Kelepçe (kilit kolu) çapı', tur: 'sayi', birim: 'mm' },
  kelepce_yukseklik: { ad: 'Kelepçe (kilit kolu) yüksekliği', tur: 'sayi', birim: 'mm' },
  kilit_uyumu: { ad: 'Takılabilen kilit kolu çapı (en fazla)', tur: 'sayi', birim: 'mm' },
  kilit_deligi: { ad: 'Kilit deliği çapı', tur: 'sayi', birim: 'mm' },
  cene_acikligi: { ad: 'Çene açıklığı / iç çap', tur: 'sayi', birim: 'mm' },
  kol_genislik: { ad: 'Şalter / vana kolu genişliği', tur: 'sayi', birim: 'mm' },
  delik_araligi: { ad: 'Pim / delik aralığı', tur: 'sayi', birim: 'mm' },
  vana_dn: { ad: 'Vana / boru çapı', tur: 'sayi', birim: 'DN' },
  kablo_cap: { ad: 'Kablo çapı', tur: 'sayi', birim: 'mm' },
  kablo_uzunluk: { ad: 'Kablo uzunluğu', tur: 'sayi', birim: 'm' },
  fis_olcu: { ad: 'Fiş ölçüsü (çap)', tur: 'sayi', birim: 'mm' },
  fis_boy: { ad: 'Fiş boyu (uzunluk)', tur: 'sayi', birim: 'mm' },
  boyut: { ad: 'Boyutlar', tur: 'boyut', birim: 'mm' },
  kapasite: { ad: 'Kilit kapasitesi', tur: 'sayi', birim: 'kilit' },
  kanca: { ad: 'Kanca sayısı', tur: 'sayi', birim: 'adet' },
  parca: { ad: 'Set parça sayısı', tur: 'sayi', birim: 'parça' },
  gerilim: { ad: 'Gerilim', tur: 'sayi', birim: 'V' },
  sicaklik: { ad: 'Çalışma sıcaklığı', tur: 'sayi', birim: '°C' },
};

const sayi = s => parseFloat(String(s).replace(',', '.'));
const KESIR = { '½': '1/2', '¼': '1/4', '¾': '3/4', '⅛': '1/8' };
function inc(s) { // "1-1/4", "1 1/4", "1/2", "2", "1.25"
  s = String(s).trim().replace(/[½¼¾⅛]/g, m => ' ' + KESIR[m]).trim();
  let m = s.match(/^(\d+)[\s-]+(\d+)\/(\d+)$/); if (m) return +m[1] + m[2] / m[3];
  m = s.match(/^(\d+)\/(\d+)$/); if (m) return m[1] / m[2];
  return sayi(s);
}

// Eklenecek özellik kaydı
function ekle(out, key, deger, kaynak, ham, ek = {}) {
  if (deger === undefined || deger === null || (Array.isArray(deger) && !deger.length)) return;
  const cur = out[key];
  const kay = { alan: kaynak, ham: String(ham || '').slice(0, 160) };
  if (!cur) { out[key] = { deger, kaynak: [kay], ...ek }; return; }
  if (Array.isArray(cur.deger) && Array.isArray(deger) && key !== 'boyut') {
    for (const d of deger) if (!cur.deger.includes(d)) cur.deger.push(d);
  }
  if (!cur.kaynak.some(k => k.alan === kay.alan)) cur.kaynak.push(kay);
}
const enumBul = (liste, n) => liste.filter(x => x[2].test(n)).map(x => x[0]);

// Sayısal değer: { min, max } (tek değerde min=max; "en fazla" ifadesinde min=null)
const aralik = (min, max, yaklasik) => ({ min, max, ...(yaklasik ? { yaklasik: true } : {}) });

// Bağlama göre ölçü sınıflandırma
function olcuTuru(once, sonra, aile, deger, birim) {
  const c = `${once} | ${sonra}`;
  // fiş kilitlerinde fiş boyu (uzunluk) ile çap ayrı özelliklerdir
  if (aile === 'fis' && /(plug|fis)[^|]{0,20}(range|aralig)?[^|]{0,6}(length|uzunlu|boy)\W*(<=)?\s*$/.test(once)) return 'fis_boy';
  if (aile === 'fis' && /(^|\W)(length|uzunlugu?|boyu?)\W*(<=)?\s*$/.test(once) && /(plug|fis)/.test(c)) return 'fis_boy';
  if (aile === 'fis' && /(plug|fis)[^|]{0,30}(dia\.?|cap)\W*(<=)?\s*$/.test(once)) return 'fis_olcu';
  // çoklandırıcıda üreticinin "lock shackle dia." ifadesi çene (kilit kolu) açıklığıdır (ör. 25 mm / 38 mm)
  if (aile === 'hasp' && /shackle dia\.?\W*$/.test(once) && deger >= 15) return 'cene_acikligi';
  if (birim === 'm') return /kablo|cable|uzunlu|boy/.test(c) ? 'kablo_uzunluk' : null;
  if (/kablo (cap|olcu|deligi)|cable dia|kablo cap|kablo icin|kablo deligi/.test(c) || (birim === 'mm' && (/(kablo|cable)[^|]{0,32}$/.test(once) || /^\s*(cap|capi|dia)/.test(sonra)) && /kablo|cable/.test(once)) || (/^[^|]{0,30}kablo/.test(sonra) && birim === 'mm') || /kablo (malzeme|olcu)/.test(once)) return 'kablo_cap';
  // başka ürünle kullanılan asma kilidin kolu (uyumluluk) — şalter, vana, fiş, kablo vb. için
  if (aile !== 'asma' && aile !== 'hasp' && /asma kilit|kilitler(le|iyle)|kilit(ler)? ile|padlock|kelepce|kilit kollu|kilit kolu|kilit uyumu|ve alti/.test(c)) return 'kilit_uyumu';
  if (/kelepce (cap|kalinlig)|kilit kolu (cap|kalinlig)|shackle dia|kelepce capli|kilit kollu/.test(c)) return 'kelepce_cap';
  if (/kelepce (yuksekli|boy)|kilit kolu (yuksekli|boy)|shackle (height|clearance|length)|ic yukseklik|kelepce ic bosluk|ic boslug|vertical clearance/.test(c)) return 'kelepce_yukseklik';
  if (/kelepce|shackle|kilit kolu/.test(c)) {
    if (aile === 'asma') return deger >= 15 ? 'kelepce_yukseklik' : 'kelepce_cap';
    return deger <= 12 ? 'kelepce_cap' : 'kelepce_yukseklik';
  }
  if (/cene (acikligi|ic cap)|jaw|cene ic/.test(c) || (aile === 'hasp' && /^\s*(cene|ceneli)\b/.test(sonra))) return 'cene_acikligi';
  if (/(kol|sap|tetik) (genislig|kalinlig)|handle width|handle thickness|lever|kol genis|maks\.? kol|thickness/.test(c)) return 'kol_genislik';
  if (/delik araligi|pin araligi/.test(c)) return 'delik_araligi';
  if (/kilit deligi|delik cap|lock hole|kilitleme deligi/.test(c)) return 'kilit_deligi';
  if (/vana|boru|valve|pipe|\bdn\b|volan/.test(c)) return 'vana_dn';
  if (/\bfis\b|fisi|plug|fis:/.test(c)) return 'fis_olcu';
  if (/asma kilit|kilitle(rle|riyle)? (kullan|uyum)|<= ?\d|kelepce capli/.test(c) && deger <= 12) return 'kilit_uyumu';
  // asma kilitte bağlamsız "38 mm" / "76 mm": sektörde kilit kolu (kelepçe) yüksekliğidir
  if (aile === 'asma' && birim === 'mm' && deger >= 20 && deger <= 110 && !/(govde|body) (olcu|boyut|genislik)|genislik|width|boyut|x\s*$|^\s*x/.test(c)) return 'kelepce_yukseklik';
  return null;
}

// Metinden özellikleri çıkar. kaynak: hangi alandan geldiği ("Malzeme", "ad", "aciklama", "talep" ...)
export function ozellikCikar(metin, { kaynak = 'metin', aile = null, alan = null } = {}) {
  const out = {};
  const ham = String(metin || '');
  const n = norm(ham).replace(/[½¼¾⅛]/g, m => ' ' + KESIR[m]);
  if (!n) return out;
  const al = norm(alan || '');

  // --- sözlüklü özellikler
  ekle(out, 'pin', enumBul(PIN, n), kaynak, ham);
  const sinif = enumBul(SALTER_SINIF, n);
  if (sinif.length && (aile === 'salter' || !aile)) ekle(out, 'salter_sinif', sinif, kaynak, ham);
  const vt = enumBul(VANA_TIPI, n).filter(v => v !== 'universal' || /vana|valve/.test(n));
  if (vt.length && (aile === 'vana' || /vana|valve|flans|tup/.test(n))) ekle(out, 'vana_tipi', vt, kaynak, ham);
  const ft = enumBul(FIS_TIPI, n);
  if (ft.length && (aile === 'fis' || (!aile && /fis|plug|pnomatik|pneumatic|priz|varil|tup/.test(n)))) ekle(out, 'fis_tipi', ft, kaynak, ham);
  const an = enumBul(ANAHTAR, n);
  if (/anahtar/.test(n)) {
    if (/farkli\s*(\/|,|veya|ya da)/.test(n) && !an.includes('KD')) an.push('KD');
    if (/ayni\s*(\/|,|veya|ya da)/.test(n) && !an.includes('KA')) an.push('KA');
  }
  if (an.length) ekle(out, 'anahtar', an, kaynak, ham);
  if (!/renk (secenek|ozellestir)|renkler sipari|diger renk|renk secenekleri|\d+ renk/.test(n) || /^renk$/.test(al)) {
    const rk = enumBul(RENK, n);
    if (rk.length) ekle(out, 'renk', rk, kaynak, ham);
  } else {
    const rk = enumBul(RENK, n);
    if (rk.length) ekle(out, 'renk', rk, kaynak, ham, { secenekli: true });
  }
  if (ILETKEN_DEGIL.test(n)) ekle(out, 'iletken_degil', true, kaynak, ham);
  if (/\buniversal|evrensel|\buni-|\buni\b/.test(n) && (aile === 'salter' || aile === 'kablo')) ekle(out, 'universal', true, kaynak, ham);

  // malzeme: yalnızca malzeme bağlamında (ürün adında "çelik çene" gibi ifadeler ayrı ele alınır)
  if (/malzeme|govde|material|^kablo$|yapi|^ad$/.test(al) || kaynak === 'talep') {
    const m = enumBul(MALZEME, n.replace(/paslanmaz celik/g, 'paslanmaz'));
    if (m.length) ekle(out, 'malzeme', m, kaynak, ham);
  }
  // kilit kolu (çene) malzemesi — asma kilitler
  if (aile === 'asma' || aile === null) {
    let cm = null;
    if (/cene malzeme/.test(al)) cm = /celik|steel/.test(n) ? 'celik' : /plastik|naylon|nylon/.test(n) ? 'naylon' : null;
    else {
      // "çelik çene", "naylon kelepçeli", "kilit kolu: Ø3,2 mm paslanmaz çelik kablo"
      const once = n.match(/(paslanmaz celik|celik|steel|paslanmaz|stainless|naylon|nylon|plastik|plastic|aluminyum)\s*(cene|kelepce(li)?|kilit kolu|shackle|kanca)/);
      // "kelepçe iç boşluğu: 25 mm, ... kanca tipi: çelik" — malzeme geçen ilk kilit kolu ifadesi
      const MALZ = /kablo|cable|naylon|nylon|plastik|plastic|paslanmaz|stainless|celik|steel|aluminyum/;
      const sonra = [...n.matchAll(/(cene|kelepce|kilit kolu|shackle|kanca( tipi)?)\b[^.;,]{0,32}/g)].map(m => m[0]).find(x => MALZ.test(x));
      const w = once ? once[1] : sonra || '';
      cm = /kablo|cable/.test(w) ? 'kablo' : /naylon|nylon|plastik|plastic/.test(w) ? 'naylon' : /paslanmaz|stainless/.test(w) ? 'paslanmaz' : /celik|steel/.test(w) ? 'celik' : /aluminyum/.test(w) ? 'aluminyum' : null;
    }
    if (cm) ekle(out, 'cene_malzeme', [cm], kaynak, ham);
  }
  // montaj
  const mt = [];
  if (/aletsiz|alet (gerektirmez|kullanmadan)|el ile sik|elle sik|basparmak|thumb|kelebek vida|sikistirmali|clamp|tool ?free/.test(n)) mt.push('aletsiz');
  if (/tornavida|screwdriver/.test(n)) mt.push('tornavida');
  if (/snap|gecmeli|clap-on/.test(n)) mt.push('gecmeli');
  if (/yapiskan|3m bant|adhesive/.test(n)) mt.push('yapiskan');
  if (/duvar(a)? (monte|montaj|asil)|wall ?mount/.test(n)) mt.push('duvar');
  if (/tasinabilir|portable/.test(n)) mt.push('tasinabilir');
  if (mt.length) ekle(out, 'montaj', mt, kaynak, ham);
  if (/kapaksiz/.test(n)) ekle(out, 'kapak', ['kapaksiz'], kaynak, ham);
  else if (/kapakli|kapak(i)? ile|seffaf kapak|kilitlenebilir kapak/.test(n) && aile === 'istasyon') ekle(out, 'kapak', ['kapakli'], kaynak, ham);

  // --- sayısal özellikler
  // DN aralığı / tek DN
  for (const m of n.matchAll(/dn ?(\d{1,4})\s*(?:-|ile|~|to|\/)\s*dn ?(\d{1,4})/g)) ekle(out, 'vana_dn', aralik(+m[1], +m[2]), kaynak, ham);
  if (!out.vana_dn) for (const m of n.matchAll(/\bdn ?(\d{1,4})\b/g)) { ekle(out, 'vana_dn', aralik(+m[1], +m[1]), kaynak, ham); break; }
  // inç aralığı: 1/2" - 2", 1-1/4" – 3", ½ inç – 8 inç
  const INC = '(\\d+(?:[.,]\\d+)?(?:[\\s-]+\\d+\\/\\d+)?|\\d+\\/\\d+)';
  const incRe = new RegExp(`${INC}\\s*(?:"|''|inc|inch|in\\b)?\\s*(?:-|ile|~|to)\\s*${INC}\\s*(?:"|''|inc|inch)`, 'g');
  for (const m of n.matchAll(incRe)) {
    const a = inc(m[1]), b = inc(m[2]);
    if (a > 0 && b > a && b <= 48) {
      const bag = n.slice(Math.max(0, m.index - 40), m.index + m[0].length + 30);
      const kb = /vana|boru|valve|pipe|cap|tapa|volan/.test(bag) || aile === 'vana';
      if (kb && !out.vana_dn) ekle(out, 'vana_dn', aralik(incDN(a), incDN(b), true), kaynak, ham);
    }
  }
  // boyut: a x b x c (mm/cm/inç); "3,5 mm x 2,4 m" kablo
  for (const m of n.matchAll(/(\d+(?:[.,]\d+)?)\s*(mm|cm|m|")?\s*(?:\([a-z]+\)\s*)?x\s*(\d+(?:[.,]\d+)?)\s*(mm|cm|m|")?\s*(?:\([a-z]+\)\s*)?(?:x\s*(\d+(?:[.,]\d+)?)\s*(mm|cm|")?)?/g)) {
    const u1 = m[2], u2 = m[4], u3 = m[6];
    if (u2 === 'm' && (u1 === 'mm' || !u1) && !m[5]) { // kablo: 4 mm x 2 m
      ekle(out, 'kablo_cap', aralik(sayi(m[1]), sayi(m[1])), kaynak, ham);
      ekle(out, 'kablo_uzunluk', aralik(sayi(m[3]), sayi(m[3])), kaynak, ham);
      continue;
    }
    const birim = u3 || u2 || u1;
    if (!birim && !/mm|cm/.test(n.slice(m.index + m[0].length, m.index + m[0].length + 6))) continue;
    const k = birim === 'cm' ? 10 : birim === '"' ? 25.4 : 1;
    const dims = [m[1], m[3], m[5]].filter(Boolean).map(x => Math.round(sayi(x) * k * 10) / 10);
    if (dims.length >= 2 && dims.every(x => x > 0 && x < 3000)) {
      const once = n.slice(Math.max(0, m.index - 30), m.index);
      if (/delik olcusu|montaj alani|ic olcu|taban/.test(once)) continue;
      if (/kol:|maks\.? kol/.test(once)) { ekle(out, 'kol_genislik', aralik(null, dims[0]), kaynak, ham); continue; }
      ekle(out, 'boyut', dims, kaynak, ham);
    }
  }
  // mm aralıkları: 8-16 mm, 13 mm - 70 mm
  for (const m of n.matchAll(/(\d+(?:[.,]\d+)?)\s*(mm)?\s*(?:-|ile|~|to)\s*(\d+(?:[.,]\d+)?)\s*(mm|cm)\b/g)) {
    const k = m[4] === 'cm' ? 10 : 1; const a = sayi(m[1]) * k, b = sayi(m[3]) * k;
    if (!(b > a)) continue;
    const once = n.slice(Math.max(0, m.index - 40), m.index) + ' ' + al, sonra = n.slice(m.index + m[0].length, m.index + m[0].length + 25);
    const yakin = n.slice(Math.max(0, m.index - 24), m.index);
    const tur = olcuTuru(yakin, '', aile, b, 'mm') || olcuTuru(once, sonra, aile, b, 'mm') || (/vana|boru/.test(al) ? 'vana_dn' : /sap|kol/.test(al) ? 'kol_genislik' : null);
    if (tur === '_atla') continue;
    if (tur === 'vana_dn') { if (!out.vana_dn) ekle(out, 'vana_dn', aralik(a, b, true), kaynak, ham); }
    else if (tur) ekle(out, tur, aralik(a, b), kaynak, ham);
  }
  // tek ölçüler: 38 mm, ≤ 7 mm, 12 mm'ye kadar, Ø8,6 mm, 1.8 m
  for (const m of n.matchAll(/(<=|maks\.?|max\.?|en fazla|en cok)?\s*(?:cap\s*)?(\d+(?:[.,]\d+)?)\s*(mm|cm|metre|m)\b(?:'?\s*(ye|ya|e|a) kadar)?/g)) {
    const birim = m[3] === 'cm' ? 'mm' : m[3] === 'metre' ? 'm' : m[3];
    let v = sayi(m[2]) * (m[3] === 'cm' ? 10 : 1);
    if (!(v > 0)) continue;
    const ust = !!(m[1] || m[4]);
    const once = n.slice(Math.max(0, m.index - 40), m.index) + ' ' + al, sonra = n.slice(m.index + m[0].length, m.index + m[0].length + 28);
    // aralık veya boyutun parçasıysa atla
    const cevre = n.slice(Math.max(0, m.index - 3), m.index + m[0].length + 3);
    if (/\d\s*(-|x)\s*$/.test(n.slice(Math.max(0, m.index - 4), m.index + (m[1] ? m[1].length : 0) + 1)) || /^\s*(-|x)\s*\d/.test(n.slice(m.index + m[0].length, m.index + m[0].length + 4))) continue;
    void cevre;
    const yakin = n.slice(Math.max(0, m.index - 24), m.index);
    let tur = olcuTuru(yakin, '', aile, v, birim) || olcuTuru(once, sonra, aile, v, birim);
    if (tur === '_atla') continue;
    if (!tur) {
      if (/kelepce cap/.test(al)) tur = 'kelepce_cap';
      else if (/kelepce yuksek|olcu \(urun adindaki\)/.test(al) && aile === 'asma') tur = 'kelepce_yukseklik';
      else if (/cene acikligi/.test(al)) tur = 'cene_acikligi';
      else if (/kilit deligi/.test(al)) tur = 'kilit_deligi';
      else if (/delik araligi/.test(al)) tur = 'delik_araligi';
      else if (/kilit uyumu/.test(al)) tur = 'kilit_uyumu';
      else if (/kablo capi/.test(al)) tur = 'kablo_cap';
      else if (/kablo uzunlugu/.test(al)) tur = 'kablo_uzunluk';
      else if (/sap genisligi|kol genisligi/.test(al)) tur = 'kol_genislik';
      else if (aile === 'asma' && birim === 'mm' && al === 'ad' && v >= 20 && v <= 100) tur = 'kelepce_yukseklik';
      else if (aile === 'asma' && birim === 'mm' && kaynak === 'talep' && v >= 20 && v <= 100 && /kelepce|kilit/.test(n)) tur = 'kelepce_yukseklik';
    }
    if (!tur) continue;
    if (tur === 'kablo_uzunluk' && birim !== 'm') continue;
    if (birim === 'm' && tur !== 'kablo_uzunluk') continue;
    if (tur === 'vana_dn') { if (!out.vana_dn && v >= 6) ekle(out, 'vana_dn', aralik(ust ? null : v, v, true), kaynak, ham); continue; }
    ekle(out, tur, aralik(ust || tur === 'kilit_uyumu' || tur === 'kol_genislik' || tur === 'delik_araligi' ? null : v, v), kaynak, ham);
  }
  // çalışma sıcaklığı: "-57 +177 derece", "-30°C~+120°C", "-57℃ to +177℃"
  {
    const sm = n.match(/(-\s?\d{1,3})\s*(?:°\s*c|℃|derece|c\b)?\s*(?:~|to|ile|\/|–|-|\.\.\.)?\s*\+\s?(\d{2,3})\s*(?:°\s*c|℃|derece|c\b)?/);
    if (sm && (/sicaklik|temperat|derece|°|℃/.test(n))) ekle(out, 'sicaklik', aralik(+sm[1].replace(/\s/g, ''), +sm[2]), kaynak, ham);
  }
  // kapasite: "4 kilit kapasiteli", "en fazla 6 asma kilit", "6 delikli", "12+1", "2–4 asma kilit"
  const kap = [];
  for (const m of n.matchAll(/(\d+)\s*(?:-|~)\s*(\d+)\s*(?:adet\s*)?(?:emniyet\s*)?(?:asma\s*)?kilit/g)) kap.push([+m[1], +m[2], m[0]]);
  for (const m of n.matchAll(/(?:en fazla|maksimum|max\.?|up to)?\s*(\d+)\s*(?:adet(e kadar)?\s*|adede kadar\s*)?(?:emniyet\s*)?(?:asma\s*)?(kilit|padlock|lock)(?:e kadar)?\s*(kapasite|takil|ile kilitlen|icin|ayni anda|\(|$|,|;|\+|\))/g)) {
    if (!kap.some(k => k[2].includes(m[0].trim()))) kap.push([null, +m[1], m[0]]);
  }
  for (const m of n.matchAll(/(\d+)\s*(?:\+\s*(\d+)\s*)?(delikli|gozlu|kisilik|kullaniciya kadar)/g)) kap.push([null, +m[1] + (m[2] ? +m[2] : 0), m[0]]);
  for (const m of n.matchAll(/(\d+)\s*kilitli\b/g)) kap.push([null, +m[1], m[0]]);
  for (const m of n.matchAll(/(?:accommodat\w*|allow\w*|hold\w*|up to|maximum of)\s*(?:with\s*)?(\d+)\s*(?:pcs\.?\s*|pieces\s*)?padlocks?/g)) {
    if (/(each|per|her bir|her)\b[^.;]{0,40}$/.test(n.slice(Math.max(0, m.index - 45), m.index))) continue; // kanca / delik başına kapasite toplam değil
    kap.push([null, +m[1], m[0]]);
  }
  for (const m of n.matchAll(/(\d+)\s*(?:adet\s*)?(?:asma\s*)?kilit\s*\+\s*(\d+)\s*(?:yetkili|kilit|delik)/g)) kap.push([null, +m[1] + +m[2], m[0]]);
  for (const m of n.matchAll(/(\d+)\s*\+\s*(\d+)\b/g)) if (/kapasite|kilit/.test(al) || /kilit|delik/.test(n)) kap.push([null, +m[1] + +m[2], m[0]]);
  if (/kapasite|kilit kapasitesi/.test(al)) { const m = n.match(/^(\d+)\b/); if (m && !kap.length) kap.push([null, +m[1], m[0]]); }
  const kapOk = kap.filter(k => k[1] > 0 && k[1] < 400);
  if (kapOk.length) { const b = kapOk.sort((a, c) => c[1] - a[1])[0]; ekle(out, 'kapasite', aralik(b[0], b[1]), kaynak, ham); }
  for (const m of n.matchAll(/(\d+)\s*(?:adet\s*|ayarlanabilir\s*|ic\s*)?kanca/g)) { ekle(out, 'kanca', aralik(+m[1], +m[1]), kaynak, ham); break; }
  for (const m of n.matchAll(/(\d+)\s*parca/g)) { ekle(out, 'parca', aralik(+m[1], +m[1]), kaynak, ham); break; }
  for (const m of n.matchAll(/(\d{2,3})\s*v?\s*(?:-|\/)\s*(\d{2,3})\s*v\b/g)) { ekle(out, 'gerilim', aralik(+m[1], +m[2]), kaynak, ham); break; }
  return out;
}

// İki özellik kümesini birleştir (öncelik: ilk)
export function birlestir(...kumeler) {
  const out = {};
  for (const k of kumeler) for (const [key, v] of Object.entries(k || {})) {
    if (!out[key]) out[key] = JSON.parse(JSON.stringify(v));
    else if (Array.isArray(out[key].deger) && Array.isArray(v.deger) && key !== 'boyut') {
      for (const d of v.deger) if (!out[key].deger.includes(d)) out[key].deger.push(d);
      for (const s of v.kaynak) if (!out[key].kaynak.some(x => x.alan === s.alan)) out[key].kaynak.push(s);
    }
  }
  return out;
}

// Görünen değer
export function degerYaz(key, v) {
  const t = OZELLIKLER[key];
  if (!t || !v) return '—';
  const d = v.deger;
  if (t.tur === 'enum') return (d || []).map(x => (t.liste.find(l => l[0] === x) || [x, x])[1]).join(', ');
  if (t.tur === 'bool') return d ? 'Evet' : 'Hayır';
  if (t.tur === 'boyut') return d.join(' × ') + ' mm';
  const f = x => String(Math.round(x * 100) / 100).replace('.', ',');
  if (key === 'sicaklik') return `${d.min ?? '?'} / +${d.max} °C`;
  if (d.min === null || d.min === undefined) return `≤ ${f(d.max)} ${t.birim}`;
  if (d.min === d.max) return `${t.birim === 'DN' ? 'DN' : ''}${f(d.min)}${t.birim === 'DN' ? '' : ' ' + t.birim}${d.yaklasik ? ' (yaklaşık)' : ''}`;
  return t.birim === 'DN' ? `DN${f(d.min)}–DN${f(d.max)}${d.yaklasik ? ' (yaklaşık)' : ''}` : `${f(d.min)}–${f(d.max)} ${t.birim}`;
}
