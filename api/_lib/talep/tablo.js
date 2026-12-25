// Talep tablosu ortak mantığı: başlık / sütun rolü bulma, satır tamamlama, adet ve birim ayrıştırma, tablo dışı bölümler.
// PDF (koordinatlı) ve Excel / CSV (hücreli) aynı kuralları kullanır.
import { norm } from '../bilgi/sozluk.js';

// Sütun rolleri (başlık metnine göre). Sıra önemlidir: önce özel, sonra genel.
const ROLLER = [
  ['sira', /^(sira( no| nr)?|s\.? ?no|no|nr|#|item( no)?|pos\.?|poz\.?|kalem( no)?|line)\.?$/],
  ['gorsel', /gorsel|resim|foto|image|picture|gorunum/],
  ['adet', /^(adet|miktar|mik\.?|qty|quantity|sayi|talep (edilen )?miktar|istenen miktar|order qty)\b/],
  ['birim', /^(birim|unit|uom|olcu birimi|br\.?)$/],
  ['fiyat', /fiyat|tutar|price|amount|bedel|total|toplam/],
  ['teknik', /teknik|ozellik|spesifik|specification|detay|tip\b|tipi|olcu|aciklama.*\/|\/.*(ozellik|model)/],
  ['kod', /kod|model|part ?(no|number)|parca no|referans|\bref\.?\b|katalog|marka|mpn|sku/],
  ['ad', /urun|malzeme|tanim|description|product|item name|aciklama|cins|hizmet/],
  ['not', /^not(lar)?$|remark|aciklama 2/],
];
function rol(text) {
  const n = norm(text).replace(/[:*]+$/, '').trim();
  if (!n || n.length > 60) return null;
  for (const [r, re] of ROLLER) if (re.test(n)) return r;
  return null;
}

// Tablo dışı bölüm başlıkları (koşullar, notlar ...) ve ürün olmayan satırlar
export const BOLUM_RE = /^\W*(teklif ko[sş]ul|ko[sş]ullar|notlar?\b|not:|a[cç][iı]klamalar?:|[sş]artlar|terms|conditions|remarks|notes?:|[oö]deme (ko[sş]|[sş]ekli|vade)|teslim(at)? (ko[sş]|[sş]ekli|yeri|s[uü]resi)|sayg[iı]lar|imza|onaylayan|haz[iı]rlayan)/i;
export const TOPLAM_RE = /^\W*(genel )?toplam\b|^\W*ara toplam|^\W*kdv\b|^\W*yekun|^\W*total\b|^\W*grand total|^\W*sub ?total/;

// Başlık satırı: en az bir tanımlayıcı (ad/teknik/kod) + adet ya da sıra; ya da üç farklı rol
export function basliklariBul(texts, cells, ekCells = []) {
  const dene = hucreList => {
    const roller = hucreList.map(c => rol(c.text));
    const set = new Set(roller.filter(Boolean));
    const tanim = set.has('ad') || set.has('teknik') || set.has('kod');
    if (!(tanim && (set.has('adet') || set.has('sira'))) && set.size < 3) return null;
    if (hucreList.length < 2) return null;
    // aynı rol iki kez: ikinci "ad" teknik açıklamadır
    const kullanilan = new Set();
    const kol = hucreList.map((c, i) => {
      let r = roller[i] || `bilinmeyen${i}`;
      if (kullanilan.has(r)) r = r === 'ad' ? 'teknik' : r === 'teknik' ? 'teknik2' : `${r}${i}`;
      kullanilan.add(r);
      return { rol: r, baslik: c.text, x0c: c.x0, x1c: c.x1, merkez: (c.x0 + c.x1) / 2 };
    });
    // sütun sınırları: komşu başlık hücrelerinin ortası
    kol.forEach((k, i) => {
      k.x0 = i === 0 ? k.x0c - 60 : (kol[i - 1].x1c + k.x0c) / 2;
      k.x1 = i === kol.length - 1 ? k.x1c + 200 : (k.x1c + kol[i + 1].x0c) / 2;
    });
    return kol;
  };
  if (cells) {
    const k1 = dene(cells);
    // iki satıra bölünmüş başlık ("Ürün / Görseli"): alt satır yalnızca başlık hücrelerinin altında, rakamsız kısa metinse birleştir
    const devam = ekCells.length && ekCells.every(e => !/\d/.test(e.text) && e.text.length < 30 && cells.some(c => e.x0 < c.x1 + 4 && e.x1 > c.x0 - 4));
    if (devam) {
      const birlesik = cells.map(c => ({ ...c }));
      for (const e of ekCells) {
        const h = birlesik.find(c => e.x0 < c.x1 + 4 && e.x1 > c.x0 - 4);
        if (h) { h.text = `${h.text} ${e.text}`; h.x0 = Math.min(h.x0, e.x0); h.x1 = Math.max(h.x1, e.x1); }
      }
      const k2 = dene(birlesik);
      if (k2 && (!k1 || new Set(k2.map(k => k.rol.replace(/\d+$/, ''))).size >= new Set(k1.map(k => k.rol.replace(/\d+$/, ''))).size)) return { kolonlar: k2, ikiSatir: true };
    }
    return k1 ? { kolonlar: k1, ikiSatir: false } : null;
  }
  // hücreli (Excel): konum yerine sütun sırası
  const k = dene(texts.map((t, i) => ({ text: t || '', x0: i, x1: i + 0.9 })));
  return k ? { kolonlar: k, ikiSatir: false } : null;
}

const sayi = s => { const m = String(s ?? '').replace(/\s/g, '').match(/^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?$|^(\d+)\.(\d+)$/); if (!m) return null; if (m[3]) return parseFloat(`${m[3]}.${m[4]}`); return parseFloat(`${m[1].replace(/\./g, '')}${m[2] ? '.' + m[2] : ''}`); };
const BIRIM_RE = /^(adet|ad\.?|pcs|pc|piece|pieces|takim|takım|tk|set|kutu|paket|pk|metre|mt|m|rulo|cift|çift|ea|units?)$/i;

// Adet hücresi: "2 Adet", "10 pcs", "1.000", "—" → { adet, birim, ham, kesin }
export function adetOku(hucre, birimHucre) {
  const ham = String(hucre ?? '').trim();
  if (!ham) return { adet: null, birim: birimHucre || null, ham, kesin: false };
  const t = ham.replace(/\s+/g, ' ');
  const m = t.match(/^(\d[\d.,]*)\s*([a-zçğıöşü.]+)?\.?$/i);
  if (m) {
    const v = sayi(m[1]);
    const b = m[2] && BIRIM_RE.test(m[2]) ? m[2] : (birimHucre || null);
    if (v !== null && v > 0 && v < 1e7) return { adet: v, birim: b ? b.replace(/^ad\.?$/i, 'Adet') : null, ham, kesin: !m[2] || BIRIM_RE.test(m[2]) };
  }
  return { adet: null, birim: birimHucre || null, ham, kesin: false };
}

// Ham kayıtları talep satırlarına dönüştür: devam satırlarını birleştir, toplam / başlık tekrarlarını at
export function satirlariTamamla(kayitlar, kolonlar) {
  const basliklar = new Set(kolonlar.map(k => norm(k.baslik)));
  const out = [];
  for (const k of kayitlar) {
    const metin = ['ad', 'teknik', 'kod', 'teknik2'].map(r => k[r]).filter(Boolean).join(' ');
    const tum = Object.values(k).filter(v => typeof v === 'string').join(' ');
    if (!tum.trim()) continue;
    if (kolonlar.every(c => !k[c.rol] || basliklar.has(norm(k[c.rol])))) continue; // tekrar eden başlık
    if (TOPLAM_RE.test(norm(metin || tum)) || (!metin.trim() && TOPLAM_RE.test(norm(tum)))) continue;
    const siraVar = /\d/.test(k.sira || '');
    const adetVar = !!String(k.adet || '').trim();
    const onceki = out[out.length - 1];
    // devam satırı: sıra ve adet yok, yalnızca metin → önceki kalemin parçası.
    // Sıra sütunu yoksa yalnızca açıkça devam gibi görünen satırlar (parantez, küçük harf, ad hücresi boş) birleştirilir.
    const siraSutunu = kolonlar.some(c => c.rol === 'sira');
    const devamGibi = !k.ad || /^[(\-–•·]/.test(String(k.ad).trim()) || /^[a-zçğıöşü]/.test(String(k.ad).trim());
    if (onceki && !siraVar && !adetVar && metin.trim() && !k.kod && (siraSutunu || devamGibi) && !(k.pdf && !siraSutunu)) {
      for (const r of ['ad', 'teknik', 'kod', 'teknik2']) if (k[r]) onceki[r] = [onceki[r], k[r]].filter(Boolean).join('\n');
      onceki.ham += ' | ' + k.ham; onceki.devam = (onceki.devam || 0) + 1;
      continue;
    }
    if (!metin.trim()) continue;
    out.push({ ...k });
  }
  return out.map((k, i) => {
    const a = adetOku(k.adet, k.birim);
    const teknik = [k.teknik, k.teknik2, k.not].filter(Boolean).join('\n') || null;
    return {
      sira: (k.sira || '').match(/\d+/)?.[0] || String(i + 1), ad: (k.ad || '').trim() || null, kod: (k.kod || '').trim() || null, teknik,
      adet: a.adet, birim: a.birim, adet_ham: a.ham, adet_kesin: a.kesin && a.adet !== null,
      sayfa: k.sayfa || null, satir_no: k.satir_no || null, gorsel: k.gorsel || null,
      ham: [k.ad, k.kod, teknik, a.ham].filter(Boolean).join(' | ').replace(/\n/g, ' ').slice(0, 500),
    };
  });
}

// Tablo dışı metinleri bölümlere ayır
export function bolumleriAyir(parcalar) {
  const once = [], sonra = [];
  // konum bilgisi varsa (PDF), yan yana kutuları ayrı bloklar olarak sırala: önce sol sütun, sonra sağ
  const sirala = list => {
    if (!list.some(p => p.x !== undefined)) return list.map(p => p.text);
    const bloklar = [];
    for (const p of list) { const b = bloklar.find(b => Math.abs(b.x - (p.x ?? 0)) < 60 && b.sayfa === p.sayfa); if (b) b.items.push(p); else bloklar.push({ x: p.x ?? 0, sayfa: p.sayfa, items: [p] }); }
    return bloklar.sort((a, b) => a.sayfa - b.sayfa || (b.items[0].y - a.items[0].y > 40 ? 1 : a.items[0].y - b.items[0].y > 40 ? -1 : a.x - b.x)).flatMap(b => b.items.map(p => p.text));
  };
  for (const t of sirala(parcalar.filter(p => !p.sonra))) once.push(t);
  for (const t of sirala(parcalar.filter(p => p.sonra))) sonra.push(t);
  const bolumler = [];
  if (once.length) bolumler.push({ tur: 'giris', baslik: 'Belge başlığı ve giriş', metin: once.join('\n') });
  if (sonra.length) {
    // madde imleriyle başlayan satırları ayrı maddeler yap; devam satırlarını birleştir
    const maddeler = [];
    for (const t of sonra) {
      if (/^[•\-–*·]|^\d+[.)]\s/.test(t) || BOLUM_RE.test(t) || !maddeler.length) maddeler.push(t);
      else maddeler[maddeler.length - 1] += ' ' + t;
    }
    const kosul = maddeler.some(m => BOLUM_RE.test(m) || /kdv|nakliye|odeme|vade|teslim|gecerli|muadil|fiyat/i.test(norm(m)));
    const bas = maddeler.find(m => BOLUM_RE.test(m) && !/^\W*(sayg|imza|onaylayan|haz[iı]rlayan)/i.test(m) && m.length < 60);
    bolumler.push({ tur: kosul ? 'kosullar' : 'notlar', baslik: (bas || (kosul ? 'Teklif koşulları ve notlar' : 'Notlar')).replace(/:\s*$/, ''),
      maddeler: maddeler.filter(m => !(BOLUM_RE.test(m) && m.length < 40)) });
  }
  return bolumler;
}

// Excel / CSV: satır dizilerinden talep satırları ve bölümler
export function hucreliTablo(sheets) {
  for (const sh of sheets) {
    const rows = sh.rows.map(r => r.map(c => (c === null || c === undefined ? '' : String(c))));
    const satirNo = sh.satirNo || rows.map((_, i) => i + 1);
    const idx = new Map(satirNo.map((n, i) => [n, i]));
    const merges = sh.merges || [];
    let bas = -1, kol = null, veriBas = -1;
    for (let i = 0; i < Math.min(rows.length, 30); i++) {
      let s = basliklariBul(rows[i]);
      // iki satırlı başlık (birleştirilmiş üst başlık + alt başlıklar): "Ürün Bilgisi" → "Kod | Açıklama"
      const alt = rows[i + 1];
      if (alt && rows[i].filter(Boolean).length >= 2 && satirNo[i + 1] === satirNo[i] + 1 && alt.filter(Boolean).length && !alt.some(x => /^\d+([.,]\d+)?$/.test(x.trim()))) {
        const birlesik = rows[i].map((h, c) => {
          const ust = h || (merges.find(m => m.r0 === satirNo[i] && c >= m.c0 && c <= m.c1) ? rows[i][merges.find(m => m.r0 === satirNo[i] && c >= m.c0 && c <= m.c1).c0] : '');
          return [ust, alt[c] || ''].filter(Boolean).join(' ').trim();
        });
        for (let c = rows[i].length; c < alt.length; c++) birlesik[c] = alt[c] || '';
        const s2 = basliklariBul(birlesik);
        const rolSay = x => (x ? new Set(x.kolonlar.map(k => k.rol.replace(/\d+$/, '')).filter(r => !r.startsWith('bilinmeyen'))).size : 0);
        if (s2 && rolSay(s2) > rolSay(s)) { s = s2; veriBas = i + 2; }
      }
      if (s) { bas = i; kol = s.kolonlar.map(k => ({ ...k, index: Math.round(k.x0c) })); if (veriBas < 0) veriBas = i + 1; break; }
    }
    if (!kol) continue;
    const rolIndex = r => kol.find(k => k.rol === r)?.index;
    const capaKol = ['sira', 'adet', 'ad'].map(rolIndex).filter(x => x !== undefined);
    // veri alanındaki dikey birleştirmeler: çapa sütununda (sıra / adet / ad) ise satırlar tek kalem; diğer sütunlarda değer aşağı kopyalanır
    const grup = new Map(); // satır index → grup başı index
    for (const m of merges) {
      if (m.r1 <= m.r0 || (idx.get(m.r0) ?? -1) < veriBas) continue;
      const i0 = idx.get(m.r0); if (i0 === undefined) continue;
      const kapsam = satirNo.map((n, i) => [n, i]).filter(([n]) => n >= m.r0 && n <= m.r1).map(([, i]) => i);
      if (capaKol.some(c => c >= m.c0 && c <= m.c1)) { for (const i of kapsam) if (!grup.has(i)) grup.set(i, i0); }
      else for (const i of kapsam) for (let c = m.c0; c <= m.c1; c++) if (!rows[i][c]) rows[i][c] = rows[i0][m.c0] || '';
    }
    const kayitlar = [], parcalar = rows.slice(0, bas).filter(r => r.some(Boolean)).map(r => ({ text: r.filter(Boolean).join(' '), sonra: false }));
    let bitti = false;
    const grupKaydi = new Map();
    for (let i = veriBas; i < rows.length; i++) {
      const r = rows[i];
      const dolu = r.filter(x => x.trim());
      if (bitti) { if (dolu.length) parcalar.push({ text: dolu.join(' '), sonra: true }); continue; }
      if (!dolu.length) continue;
      const t = dolu.join(' ');
      if (BOLUM_RE.test(norm(t)) || BOLUM_RE.test(t)) { bitti = true; parcalar.push({ text: t, sonra: true }); continue; }
      const g = grup.get(i);
      if (g !== undefined && g !== i && grupKaydi.has(g)) {
        const k = grupKaydi.get(g);
        for (const c of kol) { const v = (r[c.index] || '').trim(); if (v && v !== k[c.rol] && !['sira', 'adet', 'birim'].includes(c.rol)) k[c.rol] = k[c.rol] ? `${k[c.rol]}\n${v}` : v; }
        k.ham += ' | ' + dolu.join(' | ');
        continue;
      }
      const k = { satir_no: satirNo[i], ham: dolu.join(' | ') };
      for (const c of kol) k[c.rol] = (r[c.index] || '').trim();
      kayitlar.push(k);
      if (g !== undefined) grupKaydi.set(g, k);
    }
    return { satirlar: satirlariTamamla(kayitlar, kol), bolumler: bolumleriAyir(parcalar), yontem: `tablo başlığı (${sh.name || 'sayfa'})${merges.length ? ' · birleştirilmiş hücreler' : ''}`, kolonlar: kol.map(k => ({ rol: k.rol, baslik: k.baslik })) };
  }
  return null;
}
