// Talep listesi satırlarını katalogla eşleştirme — kural tabanlı, ücretsiz, açıklanabilir.
// İlke: teknik uyumluluk hiçbir zaman otomatik kesin kabul edilmez. Her satır yönetici onayı bekler;
// muadil önerilerde ölçü / malzeme / ürün tipi farkları uyarı olarak gösterilir.
import { katalog, kodAnahtar, kodBul } from './katalog.js';

const norm = s => String(s || '').toLocaleLowerCase('tr')
  .replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Ürün tipi aileleri (katalogdaki "Ürün tipi" alanına göre)
export const AILELER = [
  { id: 'asma', ad: 'Emniyet asma kilidi', re: /asma ?kili[td]|padlock|emniyet kili[td]|kisisel kili[td]/, tip: /asma kilid/ },
  { id: 'salter', ad: 'Şalter / sigorta kilidi', re: /salter|sigorta|devre kesici|breaker|\bmcb\b|\bmccb\b|otomat|kacak akim|pako|izolator|\bpin\b ?(out|in)|\bpos\b|\bpis\b|\btbls\b/, tip: /salter|sigorta/ },
  { id: 'vana', ad: 'Vana kilidi', re: /vana|valve|kuresel|kelebek|surgulu|gate|ball ?valve|dn ?\d/, tip: /vana/ },
  { id: 'hasp', ad: 'Çoklandırıcı (hasp)', re: /coklandir|hasp|makas kili[td]/, tip: /coklandirici/ },
  { id: 'istasyon', ad: 'EKED istasyonu', re: /istasyon|station|kilit panosu|eked panosu|loto panosu/, tip: /istasyon/ },
  { id: 'set', ad: 'Hazır EKED seti', re: /\bset(i)?\b|\bkit\b|hazir set/, tip: /seti/ },
  { id: 'kutu', ad: 'Grup kilitleme kutusu / çanta', re: /kutu|\bbox\b|canta|\bbag\b|grup kilitleme/, tip: /kutusu|canta/ },
  { id: 'fis', ad: 'Fiş / pnömatik kilidi', re: /\bfis\b|fis kili[td]|plug|pnomatik|pneumatic|hava baglanti|quick|priz/, tip: /fis|pnomatik/ },
  { id: 'etiket', ad: 'Uyarı etiketi', re: /etiket|\btag\b|uyari kart/, tip: /etiket/ },
  { id: 'kablo', ad: 'Kablolu kilitleme', re: /kablo|cable|celik halat/, tip: /kablo/ },
  { id: 'tup', ad: 'Gaz tüpü kilidi', re: /gaz tupu|tup vana|silindir vana|cylinder/, tip: /tupu/ },
  { id: 'buton', ad: 'Buton / acil stop kilidi', re: /buton|acil stop|emergency|push ?button/, tip: /buton/ },
];
const aileBul = t => { const n = norm(t); return AILELER.filter(a => a.re.test(n)).map(a => a.id); };
const urunAilesi = it => { const n = norm(it.type); return (AILELER.find(a => a.tip.test(n)) || {}).id || null; };

const MALZEME = [
  ['paslanmaz', /paslanmaz|stainless|inox|\bss\b/],
  ['aluminyum', /aluminyum|alumin|aluminium/],
  ['celik', /(?<!paslanmaz )celik|steel/],
  ['naylon', /naylon|nylon|\bpa\b|poliamid/],
  ['pp', /polipropilen|\bpp\b/],
  ['abs', /\babs\b/],
  ['pirinc', /pirinc|brass/],
  ['kaucuk', /kaucuk|rubber/],
  ['plastik', /plastik|plastic|polimer/],
];
const RENK = [
  ['kirmizi', /kirmizi|\bred\b/], ['sari', /sari\b|yellow/], ['mavi', /mavi|blue/], ['yesil', /yesil|green/],
  ['siyah', /siyah|black/], ['turuncu', /turuncu|orange/], ['beyaz', /beyaz|white/], ['mor', /\bmor\b|purple/],
];
const ALT_TIP = [
  ['kelebek vana', /kelebek|butterfly/], ['küresel vana', /kuresel|\bball\b/], ['sürgülü vana', /surgulu|\bgate\b/],
  ['büyük şalter (MCCB)', /mccb|kompakt|buyuk (devre|salter|sigorta)/], ['minyatür sigorta (MCB)', /\bmcb\b|minyatur/],
];
const altTipler = n => ALT_TIP.filter(([, r]) => r.test(n)).map(([k]) => k);
const malzemeler = n => MALZEME.filter(([, r]) => r.test(n)).map(([k]) => k);
const renkler = n => RENK.filter(([, r]) => r.test(n)).map(([k]) => k);
function araliklar(n) {
  const out = [];
  for (const m of n.matchAll(/(?:dn ?)?(\d+(?:[.,]\d+)?)\s*(?:mm)?\s*(?:-|–|ile|~)\s*(?:dn ?)?(\d+(?:[.,]\d+)?)\s*(mm|cm)?/g)) {
    let a = parseFloat(m[1].replace(',', '.')), b = parseFloat(m[2].replace(',', '.'));
    if (m[3] === 'cm') { a *= 10; b *= 10; }
    if (b > a && b < 5000) out.push([a, b]);
  }
  return out;
}
const olcuUyar = (v, c) => c.olcu.some(x => Math.abs(x - v) <= Math.max(1, v * 0.1)) || c.aralik.some(([a, b]) => v >= a * 0.95 && v <= b * 1.05);
function olculer(n) {
  const out = [];
  for (const m of n.matchAll(/(?:o|ø|cap|dn)?\s*(\d+(?:[.,]\d+)?)\s*(mm|cm|inc|inch|")/g)) {
    let v = parseFloat(m[1].replace(',', '.'));
    if (m[2] === 'cm') v *= 10; if (m[2] === 'inc' || m[2] === 'inch' || m[2] === '"') v *= 25.4;
    if (v > 0 && v < 5000) out.push(v);
  }
  for (const m of n.matchAll(/\bdn ?(\d{2,4})\b/g)) out.push(+m[1]);
  return out;
}

const STOP = new Set('ve ile icin tip tipi model urun urunu adet ad pcs set li lu lik luk de da bir the and for with ozellikli uygun ekipman ekipmani'.split(' '));
const kokler = n => new Set(n.replace(/[^a-z0-9]+/g, ' ').split(' ').filter(w => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w)).map(w => w.slice(0, 5)));

// Katalog ürünleri için önceden hesaplanmış metin özellikleri
let idx = null;
function indeks() {
  if (idx) return idx;
  idx = katalog().items.map(it => {
    const txt = norm([it.name, it.type, it.cat, ...it.specs.map(s => s.v)].join(' '));
    return { it, txt, kok: kokler(norm(`${it.name} ${it.type}`)), aile: urunAilesi(it), mal: malzemeler(txt), renk: renkler(norm(it.name + ' ' + it.code)), olcu: olculer(txt), aralik: araliklar(txt), alt: altTipler(norm(it.name + ' ' + it.type + ' ' + it.specs.map(s => s.v).join(' '))) };
  });
  return idx;
}

const KOD_RE = /\b(?:BD[\s-]?)?[A-Z]{1,4}(?:-[A-Z]{1,3})?[\s-]?\d{1,5}[A-Z0-9]*(?:[-/][A-Z0-9]{1,8})*\b/g;

// Satırdaki olası ürün kodları (önce BD- ile başlayanlar)
export function kodlariBul(text) {
  const up = String(text || '').toUpperCase().replace(/[‐‑‒–—]/g, '-');
  const list = [];
  for (const m of up.matchAll(KOD_RE)) {
    const c = m[0].replace(/\s+/g, '');
    if (/^(DN|M|PN|IP|TS|EN|ISO|DIN|KG|MM|CM|V|A|PA|PP|ABS|PVC|PE|SS|AISI|IEC|NFPA|OSHA)-?\d/.test(c) && !c.startsWith('BD')) continue;
    if (!/\d/.test(c) || c.length < 3) continue;
    list.push(c);
  }
  return list.sort((a, b) => (b.startsWith('BD') - a.startsWith('BD')));
}

function farklar(req, c) {
  const w = [];
  const n = norm(req);
  const rAile = aileBul(n);
  if (rAile.length && c.aile && !rAile.includes(c.aile)) {
    w.push(`Ürün tipi farklı: talep "${AILELER.find(a => a.id === rAile[0]).ad}", katalog "${c.it.type}"`);
  }
  const rMal = malzemeler(n);
  if (rMal.length && c.mal.length && !rMal.some(m => c.mal.includes(m))) {
    w.push(`Malzeme farklı olabilir: talep ${rMal.join('/')}, katalog ${c.mal.join('/')}`);
  }
  const rOl = olculer(n);
  if (rOl.length && (c.olcu.length || c.aralik.length) && !rOl.every(v => olcuUyar(v, c))) {
    w.push(`Ölçü farklı olabilir: talep ${rOl.map(v => v + ' mm').join(', ')}, katalog ${[...new Set(c.olcu)].slice(0, 4).map(v => v + ' mm').join(', ')}`);
  } else if (rOl.length && !c.olcu.length && !c.aralik.length) {
    w.push(`Talepte ölçü var (${rOl.map(v => v + ' mm').join(', ')}); katalog sayfasında ölçü bilgisi yok, kontrol edin`);
  }
  const rAlt = altTipler(n);
  if (rAlt.length && c.alt.length && !rAlt.some(a => c.alt.includes(a))) {
    w.push(`Alt tip farklı: talep ${rAlt.join('/')}, katalog ${c.alt.join('/')}`);
  }
  const rRenk = renkler(n);
  if (rRenk.length && c.renk.length && !rRenk.some(r => c.renk.includes(r))) {
    w.push(`Renk farklı: talep ${rRenk.join('/')}, katalog ${c.renk.join('/')}`);
  }
  return w;
}

function aday(c, puan, nedenler, uyarilar, code) {
  return {
    code: code || c.it.code, catalog_code: c.it.code, name: c.it.name, img: (code && c.it.variantImgs?.[code]) || c.it.img, type: c.it.type,
    score: Math.max(0, Math.min(100, Math.round(puan))), reasons: nedenler, warnings: uyarilar,
  };
}

// Tek satır: { raw, code?, desc?, qty? } -> eşleştirme sonucu
export function satirEslestir({ raw, code, desc }) {
  const I = indeks();
  const text = [code, desc].filter(Boolean).join(' ') || raw;
  const n = norm(text);
  const kodlar = [...new Set([...(code ? kodlariBul(code) : []), ...kodlariBul(desc || raw)])];

  // 1) Kod eşleşmesi (birebir aday)
  for (const k of kodlar) {
    let f = kodBul(k), not = null;
    if (!f && !k.startsWith('BD')) { f = kodBul('BD' + k); if (f) not = 'Talepteki kodda "BD-" öneki yok; kodun bize ait olduğunu doğrulayın'; }
    if (!f) continue;
    const c = I.find(x => x.it.code === f.item.code);
    const uy = farklar(desc || raw.replace(k, ''), c);
    if (not) uy.unshift(not);
    if (f.variant) uy.push(`${f.code} kodu ${f.item.code} ürün sayfasının varyantıdır`);
    const guven = uy.length ? (not ? 75 : 85) - (uy.length - (f.variant ? 1 : 0)) * 10 : 98;
    return {
      match_kind: 'birebir', confidence: Math.max(40, guven), suggestion: f.code, req_code: k,
      candidates: [aday(c, guven, ['Ürün kodu katalogda birebir bulundu'], uy, f.code)],
      warnings: uy,
    };
  }

  // 2) Açıklamadan muadil arama
  const rAile = aileBul(n), rKok = kokler(n), rMal = malzemeler(n), rOl = olculer(n), rRenk = renkler(n), rAlt = altTipler(n);
  if (!rKok.size && !rAile.length) {
    return { match_kind: 'yok', confidence: 0, suggestion: null, req_code: kodlar[0] || null, candidates: [], warnings: ['Satırdan ürün bilgisi çıkarılamadı'] };
  }
  const scored = [];
  for (const c of I) {
    let p = 0; const why = [];
    if (rAile.length) {
      if (c.aile && rAile.includes(c.aile)) { p += 40; why.push('Ürün tipi uyumlu'); }
      else p -= 30;
    }
    let ortak = 0; for (const w of rKok) if (c.kok.has(w) || c.txt.includes(w)) ortak++;
    if (rKok.size) { const r = ortak / rKok.size; p += r * 35; if (ortak) why.push(`${ortak}/${rKok.size} anahtar kelime ortak`); }
    if (rMal.length && c.mal.length) { if (rMal.some(m => c.mal.includes(m))) { p += 8; why.push('Malzeme uyumlu'); } else p -= 12; }
    if (rOl.length && (c.olcu.length || c.aralik.length)) { if (rOl.some(v => olcuUyar(v, c))) { p += 10; why.push('Ölçü uyumlu'); } else p -= 10; }
    if (rAlt.length && c.alt.length) { if (rAlt.some(a => c.alt.includes(a))) { p += 12; why.push('Alt tip uyumlu'); } else p -= 20; }
    if (rRenk.length && c.renk.length) { if (rRenk.some(r => c.renk.includes(r))) { p += 5; why.push('Renk uyumlu'); } else p -= 6; }
    if (p > 15) scored.push({ c, p, why });
  }
  scored.sort((a, b) => b.p - a.p);
  const top = scored.slice(0, 5).map(s => {
    const uy = farklar(text, s.c);
    // muadil güveni hiçbir zaman 80'i geçmez; uyarı varsa düşer
    const g = Math.min(80, s.p) - uy.length * 8;
    return aday(s.c, g, s.why, uy);
  }).sort((a, b) => b.score - a.score);
  if (!top.length) {
    return { match_kind: 'yok', confidence: 0, suggestion: null, req_code: kodlar[0] || null, candidates: [], warnings: ['Katalogda uygun ürün bulunamadı; elle seçin'] };
  }
  const best = top[0];
  const kind = best.score >= 45 && rAile.length && !best.warnings.some(w => w.startsWith('Ürün tipi')) ? 'muadil' : 'belirsiz';
  const warn = [...best.warnings];
  if (kodlar.length) warn.unshift(`Talepteki kod (${kodlar[0]}) katalogda yok; muadil önerisi açıklamaya göre yapıldı`);
  return { match_kind: kind, confidence: best.score, suggestion: best.code, req_code: kodlar[0] || null, candidates: top, warnings: warn };
}

// ---- Tablo (satır dizileri) -> talep satırları ----
const BASLIK = {
  code: /^(urun |stok |malzeme |parca )?(kod|kodu|code|item ?no|part ?no|p\/n|referans|ref)\b/,
  desc: /(aciklama|tanim|urun adi|malzeme adi|description|urun|malzeme|item|cins)/,
  qty: /^(adet|miktar|qty|quantity|mik\.?|sayi|ad\.?)\b/,
  unit: /^(birim|unit|olcu birimi|br)\b/,
};
const ATLA = /^(ara ?toplam|toplam|genel toplam|kdv|total|subtotal|tarih|sayfa|imza|not|aciklamalar|teklif no)\b/;

function sayi(s) {
  const t = String(s || '').trim().replace(/\s/g, '');
  if (!/^\d{1,3}([.,]\d{3})*([.,]\d+)?$|^\d+([.,]\d+)?$/.test(t)) return null;
  const v = parseFloat(t.includes(',') && !t.includes('.') ? t.replace(',', '.') : t.replace(/,/g, ''));
  return Number.isFinite(v) ? v : null;
}

export function tablodanSatirlar(sheets) {
  const out = [];
  for (const sh of sheets) {
    const rows = sh.rows;
    // başlık satırı: ilk 20 satırda en az iki sütun başlığı eşleşen satır
    let head = -1, cols = {};
    for (let i = 0; i < Math.min(rows.length, 20); i++) {
      const c = {};
      rows[i].forEach((cell, j) => {
        const n = norm(cell).trim();
        if (!n || n.length > 40) return;
        for (const [k, re] of Object.entries(BASLIK)) if (c[k] === undefined && re.test(n)) { c[k] = j; break; }
      });
      if (Object.keys(c).length >= 2 && (c.code !== undefined || c.desc !== undefined)) { head = i; cols = c; break; }
    }
    const start = head + 1;
    for (let i = start; i < rows.length; i++) {
      const r = rows[i];
      const raw = r.filter(Boolean).join(' | ');
      const n = norm(raw);
      if (!raw || raw.length < 3) continue;
      if (ATLA.test(n.replace(/^[\d\s.)|-]+/, ''))) continue;
      let code = null, desc = null, qty = null;
      if (head >= 0 && r.length >= rows[head].length - 0 && r[cols.code ?? 0] !== undefined && !(cols.code !== undefined && r.length < rows[head].length)) {
        code = cols.code !== undefined ? r[cols.code] || null : null;
        desc = cols.desc !== undefined ? r[cols.desc] || null : null;
        qty = cols.qty !== undefined ? sayi(r[cols.qty]) : null;
        if (!desc) desc = r.filter((x, j) => x && j !== cols.code && j !== cols.qty && j !== cols.unit && sayi(x) === null).join(' ') || null;
      } else {
        // başlıksız: adet = "5 adet" ya da satırdaki son tam sayı; açıklama = sayı olmayan hücreler
        const m = /(\d+(?:[.,]\d+)?)\s*(adet|ad\.?|pcs|pc|takim|tk|set|kutu)\b/.exec(n);
        if (m) qty = parseFloat(m[1].replace(',', '.'));
        else {
          const nums = r.map(sayi).filter(v => v !== null && Number.isInteger(v) && v > 0 && v < 100000);
          if (nums.length && r.length > 1) qty = nums[nums.length > 1 && r.length >= 3 ? 1 : 0];
        }
        const txtCells = r.filter(x => x && sayi(x) === null && !/^(adet|ad\.?|pcs|pc|set|takim|takım|kutu|birim|paket)$/i.test(x.trim()));
        desc = txtCells.join(' ') || null;
      }
      // sıra numarası gibi hücreleri ve fiyat hücrelerini temizle
      if (desc) desc = desc.replace(/^\s*\d{1,3}[).-]?\s+/, '').trim();
      if (!code && !desc) continue;
      if (!code && desc && norm(desc).replace(/[^a-z]/g, '').length < 4 && !kodlariBul(desc).length) continue;
      out.push({ raw: raw.slice(0, 500), code: code ? code.slice(0, 60) : null, desc: desc ? desc.slice(0, 300) : null, qty });
    }
  }
  return out.slice(0, 300);
}
