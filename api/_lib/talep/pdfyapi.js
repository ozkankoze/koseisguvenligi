// PDF talep listesi: yapısal tablo çözümleme (pdf.js metin koordinatları + çizgi / dikdörtgen + görsel konumları).
// Metin satırları bağımsız ürün sayılmaz: tablo başlığı ve sütunlar bulunur, satır sınırları çizgilerden ya da
// sıra no / adet sütunundaki "çapa" hücrelerden çıkarılır, çok satırlı hücreler aynı kayıtta birleştirilir.
// Tablo dışındaki metin (giriş, firma bilgisi, teklif koşulları, notlar) ayrı bölümlerde tutulur; ürün sayılmaz.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as worker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import { HttpError } from '../valid.js';
import { basliklariBul, BOLUM_RE, TOPLAM_RE, satirlariTamamla } from './tablo.js';
import { norm } from '../bilgi/sozluk.js';

globalThis.pdfjsWorker = worker;
const MAX_PAGES = 30;
const { OPS } = pdfjs;

const carp = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const uygula = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

// Sayfadaki çizgi parçaları ve görsel kutuları
export { cizimler as _cizimler };
async function cizimler(page) {
  const ops = await page.getOperatorList();
  const yatay = [], dikey = [], gorseller = [];
  let ctm = [1, 0, 0, 1, 0, 0];
  const yigin = [];
  const kenar = (x1, y1, x2, y2) => {
    if (Math.abs(y1 - y2) < 1.2 && Math.abs(x2 - x1) > 8) yatay.push({ y: (y1 + y2) / 2, x0: Math.min(x1, x2), x1: Math.max(x1, x2) });
    else if (Math.abs(x1 - x2) < 1.2 && Math.abs(y2 - y1) > 6) dikey.push({ x: (x1 + x2) / 2, y0: Math.min(y1, y2), y1: Math.max(y1, y2) });
  };
  const dikdortgen = (x, y, w, h) => {
    const p = [uygula(ctm, x, y), uygula(ctm, x + w, y), uygula(ctm, x + w, y + h), uygula(ctm, x, y + h)];
    const xs = p.map(q => q[0]), ys = p.map(q => q[1]);
    const X0 = Math.min(...xs), X1 = Math.max(...xs), Y0 = Math.min(...ys), Y1 = Math.max(...ys);
    if (Y1 - Y0 < 2.5) kenar(X0, (Y0 + Y1) / 2, X1, (Y0 + Y1) / 2);
    else if (X1 - X0 < 2.5) kenar((X0 + X1) / 2, Y0, (X0 + X1) / 2, Y1);
    else { kenar(X0, Y0, X1, Y0); kenar(X0, Y1, X1, Y1); kenar(X0, Y0, X0, Y1); kenar(X1, Y0, X1, Y1); }
  };
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i], a = ops.argsArray[i];
    if (fn === OPS.save) yigin.push(ctm);
    else if (fn === OPS.restore) ctm = yigin.pop() || [1, 0, 0, 1, 0, 0];
    else if (fn === OPS.transform) ctm = carp(ctm, a);
    else if (fn === OPS.constructPath) {
      const [alt, args] = a; let k = 0, cx = 0, cy = 0, sx = 0, sy = 0;
      for (const op of alt) {
        if (op === OPS.rectangle) { dikdortgen(args[k], args[k + 1], args[k + 2], args[k + 3]); k += 4; }
        else if (op === OPS.moveTo) { [cx, cy] = uygula(ctm, args[k], args[k + 1]); sx = cx; sy = cy; k += 2; }
        else if (op === OPS.lineTo) { const [x, y] = uygula(ctm, args[k], args[k + 1]); kenar(cx, cy, x, y); cx = x; cy = y; k += 2; }
        else if (op === OPS.curveTo) k += 6; else if (op === OPS.curveTo2 || op === OPS.curveTo3) k += 4;
        else if (op === OPS.closePath) { kenar(cx, cy, sx, sy); cx = sx; cy = sy; }
      }
    } else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintImageMaskXObject || fn === OPS.paintJpegXObject) {
      const p = [uygula(ctm, 0, 0), uygula(ctm, 1, 1)];
      const b = { x0: Math.min(p[0][0], p[1][0]), x1: Math.max(p[0][0], p[1][0]), y0: Math.min(p[0][1], p[1][1]), y1: Math.max(p[0][1], p[1][1]) };
      if (b.x1 - b.x0 > 6 && b.y1 - b.y0 > 6) gorseller.push(b);
    }
  }
  // hücre hücre çizilmiş kenarlar (ör. HTML'den üretilen PDF'ler): aynı hizadaki bitişik parçaları tek çizgide birleştir
  return { yatay: birlestirCizgi(yatay, 'y', 'x0', 'x1'), dikey: birlestirCizgi(dikey, 'x', 'y0', 'y1'), gorseller };
}

function birlestirCizgi(liste, eksen, a, b) {
  const sirali = [...liste].sort((p, q) => p[eksen] - q[eksen] || p[a] - q[a]);
  const out = [];
  for (const c of sirali) {
    const son = out.find(o => Math.abs(o[eksen] - c[eksen]) < 1.2 && c[a] <= o[b] + 3 && c[b] >= o[a] - 3);
    if (son) { son[a] = Math.min(son[a], c[a]); son[b] = Math.max(son[b], c[b]); }
    else out.push({ ...c });
  }
  return out;
}

// Metin parçalarını görsel satırlara grupla
function satirlaraAyir(items) {
  items.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const it of items) {
    const ln = lines.find(l => Math.abs(l.y - it.y) <= Math.max(2, Math.min(l.h, it.h) * 0.45));
    if (ln) { ln.items.push(it); ln.h = Math.max(ln.h, it.h); } else lines.push({ y: it.y, h: it.h, items: [it] });
  }
  for (const l of lines) {
    l.items.sort((a, b) => a.x - b.x);
    l.text = l.items.map(i => i.s).join(' ').replace(/\s+/g, ' ').trim();
    l.x0 = Math.min(...l.items.map(i => i.x)); l.x1 = Math.max(...l.items.map(i => i.x + i.w));
  }
  return lines.sort((a, b) => b.y - a.y);
}

// Bir satırdaki başlık hücreleri: yakın parçalar tek hücre
function hucreler(line) {
  const out = []; let cur = null;
  for (const it of line.items) {
    if (cur && it.x - cur.x1 < Math.max(6, it.h * 0.9)) { cur.text += (it.x - cur.x1 > it.h * 0.15 ? ' ' : '') + it.s; cur.x1 = it.x + it.w; }
    else { cur = { text: it.s, x0: it.x, x1: it.x + it.w }; out.push(cur); }
  }
  return out.map(c => ({ ...c, text: c.text.trim() }));
}

// Tablo dışı satır: yan yana duran ayrı kutular (adres kutusu, açıklama kutusu) birbirine karışmasın
function parcala(l) {
  const out = []; let cur = null;
  for (const it of l.items) {
    if (cur && it.x - cur.x1 < Math.max(24, it.h * 2.5)) { cur.text += (it.x - cur.x1 > it.h * 0.15 ? ' ' : '') + it.s; cur.x1 = it.x + it.w; }
    else { cur = { text: it.s, x0: it.x, x1: it.x + it.w }; out.push(cur); }
  }
  return out.map(c => ({ ...c, text: c.text.replace(/\s+/g, ' ').trim() })).filter(c => c.text);
}

export async function pdfTalepOku(buf) {
  let doc;
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 }).promise;
  } catch (e) {
    throw new HttpError(400, e?.name === 'PasswordException' ? 'PDF şifreli; şifresiz bir kopya yükleyin.' : 'PDF dosyası okunamadı.');
  }
  const sayfalar = [];
  const n = Math.min(doc.numPages, MAX_PAGES);
  let metinVar = false;
  for (let p = 1; p <= n; p++) {
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const items = tc.items.filter(i => i.str && i.str.trim()).map(i => ({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: Math.hypot(i.transform[2], i.transform[3]) || 8 }));
    if (items.length) metinVar = true;
    const c = await cizimler(page);
    sayfalar.push({ no: p, w: vp.width, h: vp.height, satirlar: satirlaraAyir(items), ...c });
    page.cleanup();
  }
  await doc.destroy();
  if (!metinVar) throw new HttpError(422, 'PDF içinde okunabilir metin bulunamadı (taranmış görüntü olabilir). Yerel OCR ile okuyabilirsiniz.');
  return tabloCoz(sayfalar, n < (doc.numPages || n) ? doc.numPages - n : 0);
}

// Tablo çözümü (sayfalar arası)
function tabloCoz(sayfalar, atlanan) {
  let kolonlar = null;           // [{rol, x0, x1, baslik}]
  const kayitlar = [];           // ham satır kayıtları
  const bolumler = [];           // tablo dışı metin
  let tabloBitti = false, tabloBulundu = false, yontem = null;
  const uyarilar = [];
  if (atlanan) uyarilar.push(`PDF'in ilk ${sayfalar.length} sayfası okundu; ${atlanan} sayfa okunmadı.`);

  for (const s of sayfalar) {
    const lines = s.satirlar;
    let bas = -1, govdeUst = null, cols = null;
    // başlık satırı (bu sayfada tekrar ediyor olabilir)
    for (let i = 0; i < lines.length && !tabloBitti; i++) {
      const hc = hucreler(lines[i]);
      // başlık iki satıra bölünmüş olabilir: alttaki satırla birlikte dene
      const ek = lines[i + 1] && lines[i].y - lines[i + 1].y < lines[i].h * 1.6 ? hucreler(lines[i + 1]) : [];
      const sonuc = basliklariBul(hc.map(h => h.text), hc, ek);
      if (sonuc) { bas = i; cols = sonuc; govdeUst = Math.min(lines[i].y, ...(sonuc.ikiSatir ? [lines[i + 1].y] : [])) - 1; if (sonuc.ikiSatir) bas = i + 1; break; }
    }
    if (cols) { kolonlar = cols.kolonlar; tabloBulundu = true; }
    const aktif = kolonlar && !tabloBitti;
    // tablo dışı metin: başlıktan önceki satırlar
    const onceki = cols ? lines.slice(0, cols ? bas - (cols.ikiSatir ? 1 : 0) : 0) : (!aktif ? lines : []);
    if (onceki.length && !(!cols && tabloBulundu && !tabloBitti)) bolumler.push(...onceki.flatMap(l => parcala(l).map(c => ({ sayfa: s.no, y: l.y, x: c.x0, text: c.text }))));
    if (!aktif) continue;

    // sütun sınırları: dikey çizgiler varsa onlara hizala
    // yalnızca tablo başlığı hizasından geçen dikey çizgiler (sayfadaki başka kutuların kenarları sütun sınırı değildir)
    const basY = govdeUst ?? null;
    const cizgiX = [...new Set(s.dikey.filter(d => d.y1 - d.y0 > 20 && (basY === null || (d.y0 <= basY + 1 && d.y1 >= basY - 2))).map(d => Math.round(d.x)))].sort((a, b) => a - b);
    const kol = kolonlar.map((k, i) => ({ ...k }));
    if (cizgiX.length >= 2) {
      for (const k of kol) {
        const sol = cizgiX.filter(x => x <= k.merkez + 1).pop(), sag = cizgiX.find(x => x >= k.merkez - 1);
        if (sol !== undefined && sag !== undefined && sag > sol) { k.x0 = sol; k.x1 = sag; }
      }
    }
    // gövde satırları
    const ustY = govdeUst ?? (s.h - 20);
    let govde = lines.filter(l => l.y < ustY);
    // tablo sonu: bölüm başlığı / toplam satırı / tablo çizgilerinin altı
    let altY = -Infinity;
    const yataylar = s.yatay.filter(h => h.x1 - h.x0 > (kol[kol.length - 1].x1 - kol[0].x0) * 0.6).map(h => h.y).sort((a, b) => b - a);
    const cizgili = yataylar.filter(y => y < ustY + 30).length >= 2;
    if (cizgili) altY = Math.min(...yataylar.filter(y => y < ustY + 30)) - 0.5;
    // sütun çizgileri bir yerde bitiyorsa tablo orada biter (altındaki sayfa çerçevesi / alt bilgi kutusu tablo değildir)
    const sutunCizgi = s.dikey.filter(d => d.y1 - d.y0 > 20 && basY !== null && d.y0 <= basY + 1 && d.y1 >= basY - 2 && d.x > kol[0].x0 + 5 && d.x < kol[kol.length - 1].x1 - 5);
    if (cizgili && sutunCizgi.length >= 2) altY = Math.max(altY, Math.min(...sutunCizgi.map(d => d.y0)) - 1.5);
    for (const l of govde) {
      const t = l.text;
      if (BOLUM_RE.test(t) && (!cizgili || l.y < altY + 2) || (!cizgili && /^(genel )?toplam\b|^ara toplam|^kdv\b/i.test(t.replace(/^\W+/, '')) && l.x0 > kol[0].x0 + 40)) {
        if (!cizgili) altY = l.y + 0.5; tabloBitti = true; break;
      }
    }
    if (cizgili) {
      const sonra = govde.filter(l => l.y < altY);
      if (sonra.length) tabloBitti = true;
    }
    const ici = govde.filter(l => l.y > altY);
    const disi = govde.filter(l => l.y <= altY);
    bolumler.push(...disi.flatMap(l => parcala(l).map(c => ({ sayfa: s.no, y: l.y, x: c.x0, text: c.text, sonra: true }))));
    // satır sınırları
    let sinirlar;
    if (cizgili) {
      yontem = yontem || 'çizgili tablo';
      const ys = [...new Set(yataylar.filter(y => y < ustY + 3 && y >= altY - 1).map(y => Math.round(y * 2) / 2))].sort((a, b) => b - a);
      sinirlar = [];
      for (let i = 0; i < ys.length - 1; i++) if (ys[i] - ys[i + 1] > 4) sinirlar.push([ys[i], ys[i + 1]]);
      // satırlar arasında çizgi olmayan çerçeveli tablolar: bir bant içinde birden fazla sıra / adet değeri varsa bandı böl
      const capaK = kol.find(k => k.rol === 'sira') || kol.find(k => k.rol === 'adet');
      if (capaK) {
        const bolunmus = [];
        for (const [ust, alt] of sinirlar) {
          const capalar = ici.filter(l => l.y < ust && l.y > alt && l.items.some(it => it.x + it.w / 2 >= capaK.x0 - 2 && it.x + it.w / 2 <= capaK.x1 + 2 && /\d/.test(it.s)));
          if (capalar.length < 2) { bolunmus.push([ust, alt]); continue; }
          let u = ust;
          for (let i = 1; i < capalar.length; i++) { const sinir = capalar[i].y + capalar[i].h * 1.3; bolunmus.push([u, sinir]); u = sinir; }
          bolunmus.push([u, alt]);
        }
        sinirlar = bolunmus;
      }
    } else {
      yontem = yontem || 'çizgisiz tablo (sütun hizası)';
      // çapa satırları: sıra no veya adet sütununda değer olan satırlar
      const rolX = r => kol.find(k => k.rol === r);
      const capaRol = rolX('sira') ? 'sira' : rolX('adet') ? 'adet' : null;
      const capa = ici.filter(l => {
        const k = capaRol && rolX(capaRol);
        return k && l.items.some(it => it.x + it.w / 2 >= k.x0 - 2 && it.x + it.w / 2 <= k.x1 + 2 && /\d/.test(it.s));
      });
      if (!capa.length) { sinirlar = ici.map(l => [l.y + l.h, l.y - 2]); }
      else {
        sinirlar = capa.map((l, i) => {
          const ust = i === 0 ? ustY : (capa[i - 1].y + l.y) / 2 + l.h * 0.1;
          const alt = i === capa.length - 1 ? -Infinity : (l.y + capa[i + 1].y) / 2 + l.h * 0.1;
          return [ust, alt];
        });
        // son satırdan sonra uzak metin varsa tablo bitmiştir
        const son = capa[capa.length - 1];
        const fazla = ici.filter(l => l.y < son.y - son.h * 2.6);
        if (fazla.length) { sinirlar[sinirlar.length - 1][1] = son.y - son.h * 2.6; bolumler.push(...fazla.flatMap(l => parcala(l).map(c => ({ sayfa: s.no, y: l.y, x: c.x0, text: c.text, sonra: true })))); tabloBitti = true; }
      }
    }
    for (const [ust, alt] of sinirlar) {
      const icinde = ici.filter(l => l.y < ust && l.y > alt);
      if (!icinde.length) continue;
      // tablonun altındaki ayrı çerçeveli kutu (koşullar, notlar, toplamlar): ürün satırı değil, tablo burada biter
      if (BOLUM_RE.test(icinde[0].text) || TOPLAM_RE.test(norm(icinde[0].text))) {
        const kalan = ici.filter(l => l.y < ust);
        bolumler.push(...kalan.flatMap(l => parcala(l).map(c => ({ sayfa: s.no, y: l.y, x: c.x0, text: c.text, sonra: true }))));
        tabloBitti = true; break;
      }
      const hucre = {};
      for (const k of kol) hucre[k.rol] = [];
      for (const l of icinde) for (const it of l.items) {
        const cx = it.x + Math.min(it.w, 40) / 2;
        let k = kol.find(c => cx >= c.x0 - 1 && cx <= c.x1 + 1) || kol.reduce((a, c) => (Math.abs(c.merkez - cx) < Math.abs(a.merkez - cx) ? c : a));
        hucre[k.rol].push(it);
      }
      const yaz = arr => satirlaraAyir(arr.map(x => ({ ...x }))).map(l => l.text).join('\n').trim();
      const kayit = { sayfa: s.no, ust, alt: Number.isFinite(alt) ? alt : Math.min(...icinde.map(l => l.y)) - 4, ham: icinde.map(l => l.text).join(' | ') };
      for (const k of kol) kayit[k.rol] = yaz(hucre[k.rol]);
      // görsel: satır aralığında ve görsel sütununda
      const g = s.gorseller.find(b => (b.y0 + b.y1) / 2 < ust && (b.y0 + b.y1) / 2 > kayit.alt && (!kol.find(k => k.rol === 'gorsel') || ((b.x0 + b.x1) / 2 >= kol.find(k => k.rol === 'gorsel').x0 - 4 && (b.x0 + b.x1) / 2 <= kol.find(k => k.rol === 'gorsel').x1 + 4)));
      if (g) kayit.gorsel = { sayfa: s.no, x0: g.x0, y0: g.y0, x1: g.x1, y1: g.y1, sayfa_w: s.w, sayfa_h: s.h };
      kayitlar.push(kayit);
    }
  }
  if (!tabloBulundu) return null; // çağıran sezgisel yönteme geçer
  return { kayitlar, bolumler, yontem, uyarilar, kolonlar };
}

export { satirlariTamamla };
