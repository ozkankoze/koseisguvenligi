// Yerel OCR (Tesseract.js, Apache-2.0): taranmış PDF veya fotoğraf tamamen tarayıcıda okunur.
// Hiçbir harici/ücretli servis kullanılmaz; dil verisi ve motor bu sitenin kendi dosyalarındandır.
// Okunan metin kesin veri sayılmaz: kullanıcı belgeyle karşılaştırıp düzeltir, satırlar tek tek onaylanır.
const V = '/yonetim/vendor/ocr/';
const MAKS_SAYFA = 10;

function scriptYukle(src) {
  return new Promise((res, rej) => {
    if (window.Tesseract) return res();
    const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('OCR motoru yüklenemedi')); document.head.append(s);
  });
}

async function sayfaGorselleri(file, onDurum) {
  const out = [];
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    const pdfjs = await import('../vendor/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = '/yonetim/vendor/pdf.worker.min.mjs';
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
    const n = Math.min(doc.numPages, MAKS_SAYFA);
    for (let p = 1; p <= n; p++) {
      onDurum?.(`Sayfa ${p}/${n} hazırlanıyor…`);
      const page = await doc.getPage(p);
      const vp0 = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: Math.min(3, 2200 / Math.max(vp0.width, vp0.height)) });
      const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: g, viewport: vp }).promise;
      out.push(c);
    }
    await doc.destroy();
    return { sayfalar: out, toplam: doc.numPages };
  }
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, 2600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  return { sayfalar: [c], toplam: 1 };
}

// Ürün kodlarında sık görülen OCR karışıklığı: rakam yanındaki "O" harfi -> "0" (BD-GO1-RED -> BD-G01-RED).
// Yalnızca BD- ile başlayan kodlarda uygulanır; sonuç yine kullanıcı kontrolünden geçer.
export const kodDuzelt = t => t.replace(/\bBD\s?-\s?[A-Z0-9O]+(?:-[A-Z0-9O]+)*/g, k => k.replace(/\s/g, '').replace(/O(?=\d)|(?<=\d)O/g, '0'));

export async function ocrOku(file, onDurum) {
  await scriptYukle(V + 'tesseract.min.js');
  const { sayfalar, toplam } = await sayfaGorselleri(file, onDurum);
  onDurum?.('OCR motoru başlatılıyor…');
  const worker = await window.Tesseract.createWorker('tur', 1, {
    workerPath: V + 'worker.min.js', corePath: V, langPath: V, gzip: true, workerBlobURL: false,
    logger: m => { if (m.status === 'recognizing text') onDurum?.(`Okunuyor… %${Math.round((m.progress || 0) * 100)}`); },
  });
  try {
    await worker.setParameters({ preserve_interword_spaces: '1', tessedit_pageseg_mode: '6' });
    const sonuc = [];
    for (let i = 0; i < sayfalar.length; i++) {
      onDurum?.(`Sayfa ${i + 1}/${sayfalar.length} okunuyor…`);
      const { data } = await worker.recognize(sayfalar[i]);
      sonuc.push({ metin: kodDuzelt((data.text || '').replace(/[ \t]{3,}/g, '    ').trim()), guven: Math.round(data.confidence || 0), gorsel: sayfalar[i].toDataURL('image/jpeg', 0.72) });
    }
    return { sayfalar: sonuc, atlanan: Math.max(0, toplam - sayfalar.length) };
  } finally { await worker.terminate(); }
}
