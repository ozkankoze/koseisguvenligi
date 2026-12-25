// PDF'ten metin çıkarma (pdf.js, Apache-2.0). Tarama (görüntü) PDF'lerde metin yoktur;
// bu durumda kullanıcıya bildirilir — ücretli OCR / yapay zekâ servisi kullanılmaz.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as worker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import { HttpError } from './valid.js';

globalThis.pdfjsWorker = worker;

const MAX_PAGES = 30;

// Satırlar: aynı y koordinatındaki parçalar birleştirilir; büyük x boşlukları sütun ayırıcıdır.
export async function readPdf(buf) {
  let doc;
  try {
    doc = await pdfjs.getDocument({
      data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true,
      useSystemFonts: false, verbosity: 0,
    }).promise;
  } catch (e) {
    throw new HttpError(400, e?.name === 'PasswordException' ? 'PDF şifreli; şifresiz bir kopya yükleyin.' : 'PDF dosyası okunamadı.');
  }
  const rows = [];
  const pages = Math.min(doc.numPages, MAX_PAGES);
  for (let p = 1; p <= pages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const items = tc.items.filter(i => i.str && i.str.trim()).map(i => ({
      s: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: Math.abs(i.transform[3]) || 8,
    }));
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const lines = [];
    for (const it of items) {
      const ln = lines.find(l => Math.abs(l.y - it.y) <= Math.max(2, it.h * 0.4));
      if (ln) ln.items.push(it); else lines.push({ y: it.y, items: [it] });
    }
    lines.sort((a, b) => b.y - a.y);
    for (const l of lines) {
      l.items.sort((a, b) => a.x - b.x);
      const cells = [];
      let cur = null, end = 0;
      for (const it of l.items) {
        const gap = it.x - end;
        if (!cur || gap > Math.max(10, it.h * 1.2)) { cur = { t: it.s }; cells.push(cur); }
        else cur.t += (gap > it.h * 0.15 && !cur.t.endsWith(' ') && !it.s.startsWith(' ') ? ' ' : '') + it.s;
        end = it.x + it.w;
      }
      const row = cells.map(c => c.t.replace(/\s+/g, ' ').trim()).filter(Boolean);
      if (row.length) rows.push(row);
    }
    page.cleanup();
  }
  await doc.destroy();
  if (!rows.length) throw new HttpError(422, 'PDF içinde okunabilir metin bulunamadı (taranmış görüntü olabilir). Ürünleri elle ekleyin veya Excel olarak yükleyin.');
  return [{ name: 'PDF', rows }];
}
