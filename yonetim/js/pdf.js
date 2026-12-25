// Teklif PDF'i (pdfmake, MIT) ve canlı önizleme (pdf.js, Apache-2.0) — tamamen tarayıcıda çalışır.
import { hesapla, paraYaz, fiyatYaz, olcekli, PARA_AD } from './hesap.js';
import { tarihYaz } from './ui.js';

const RED = '#C8101C', INK = '#16171A', MUT = '#5D6068', LINE = '#E4E5E9', SOFT = '#F6F6F8';

function scriptYukle(src) {
  return new Promise((res, rej) => {
    if (document.querySelector(`script[src="${src}"]`)) return res();
    const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('PDF kütüphanesi yüklenemedi')); document.head.append(s);
  });
}
let pdfmakeHazir = null;
export function pdfmakeYukle() {
  if (!pdfmakeHazir) pdfmakeHazir = scriptYukle('/yonetim/vendor/pdfmake.min.js').then(() => scriptYukle('/yonetim/vendor/vfs_fonts.js')).then(() => window.pdfMake);
  return pdfmakeHazir;
}

const imgCache = new Map();
async function gorselVeri(path, px = 220) {
  if (!path) return null;
  if (imgCache.has(path)) return imgCache.get(path);
  const p = (async () => {
    try {
      const r = await fetch(path, { credentials: 'same-origin' });
      if (!r.ok) return null;
      const bmp = await createImageBitmap(await r.blob());
      const c = document.createElement('canvas'); c.width = c.height = px;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, px, px);
      const s = Math.min(px / bmp.width, px / bmp.height);
      const w = bmp.width * s, h = bmp.height * s;
      g.imageSmoothingQuality = 'high';
      g.drawImage(bmp, (px - w) / 2, (px - h) / 2, w, h);
      return c.toDataURL('image/jpeg', 0.86);
    } catch { return null; }
  })();
  imgCache.set(path, p);
  return p;
}
let logoSvg = null;
async function logo() {
  if (logoSvg === null) logoSvg = await fetch('/img/kose-is-guvenligi.svg').then(r => r.ok ? r.text() : '').catch(() => '');
  return logoSvg;
}

const yuzde = v => { const n = Number(v) || 0; return n ? `%${String(n).replace('.', ',')}` : ''; };
const adetYaz = v => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(Number(v) || 0);

export async function teklifPdfTanimi(t, ayar) {
  const firma = ayar.firma;
  const c = t.customer_snapshot || {};
  const para = t.currency;
  const sonuc = hesapla(t.items, t);
  const iskVar = t.items.some(i => Number(i.discount_pct) > 0);
  const gorseller = await Promise.all(t.items.map(i => gorselVeri(i.image)));
  const svg = await logo();
  const no = t.label || t.number || 'TASLAK';

  const satirlar = t.items.map((it, i) => {
    const specs = (it.specs || []).filter(s => !/^(ürün tipi|kullanım|kullanım alanı|kişiselleştirme|özellikler|içerik \(özet\))$/i.test(s.k)).slice(0, 3)
      .map(s => `${s.k}: ${s.v.length > 70 ? s.v.slice(0, 68).trim() + '…' : s.v}`).join('  ·  ');
    const urun = [
      { text: [{ text: it.product_code, bold: true, color: INK }, it.match_type === 'muadil' ? { text: '   MUADİL ÖNERİ', bold: true, color: '#A35D00', fontSize: 7 } : ''] , fontSize: 8.5 },
      { text: it.product_name, fontSize: 9, margin: [0, 1, 0, 0] },
    ];
    if (specs) urun.push({ text: specs, fontSize: 7, color: MUT, margin: [0, 2, 0, 0] });
    if (it.note) urun.push({ text: it.note, fontSize: 7, color: '#A35D00', italics: true, margin: [0, 2, 0, 0] });
    const stok = [it.stock_status, it.lead_time].filter(Boolean).join('\n');
    const row = [
      { text: String(i + 1), alignment: 'center', color: MUT },
      gorseller[i] ? { image: gorseller[i], fit: [36, 36], alignment: 'center' } : { text: '—', alignment: 'center', color: '#BBB' },
      { stack: urun },
      { text: `${adetYaz(it.qty)}\n${it.unit || 'Adet'}`, alignment: 'center' },
      { text: fiyatYaz(it.unit_price, para), alignment: 'right', noWrap: true },
    ];
    if (iskVar) row.push({ text: yuzde(it.discount_pct) || '—', alignment: 'center', color: MUT });
    row.push({ text: paraYaz(sonuc.satirlar[i].tutar, para), alignment: 'right', bold: true, noWrap: true });
    row.push({ text: stok || '—', fontSize: 7.5, color: MUT });
    return row;
  });

  const bas = ['#', 'Görsel', 'Ürün kodu / adı / teknik bilgi', 'Adet', 'Birim fiyat', ...(iskVar ? ['İsk.'] : []), 'Tutar', 'Stok / sevkiyat']
    .map(t => ({ text: t, bold: true, color: '#fff', fontSize: 8, fillColor: INK, alignment: ['Adet', 'İsk.', '#'].includes(t) ? 'center' : (['Birim fiyat', 'Tutar'].includes(t) ? 'right' : 'left') }));
  const widths = [14, 44, '*', 34, 56, ...(iskVar ? [26] : []), 62, 62];

  const dahil = t.vat_mode === 'dahil';
  const kdvOran = `%${String(Number(t.vat_rate)).replace('.', ',')}`;
  const toplamSatir = [];
  const ts = (l, v, o = {}) => toplamSatir.push([{ text: l, color: o.c || MUT, bold: o.b, fontSize: o.fs || 9 }, { text: v, alignment: 'right', bold: o.b, fontSize: o.fs || 9, color: o.c || INK, noWrap: true }]);
  if (sonuc.satirIskonto) { ts('Brüt toplam', paraYaz(sonuc.satirToplam + sonuc.satirIskonto, para)); ts('Satır iskontoları', '−' + paraYaz(sonuc.satirIskonto, para)); }
  if (sonuc.genelIskonto) { ts('Ara toplam', paraYaz(sonuc.satirToplam, para)); ts(`Genel iskonto (${yuzde(t.discount_pct)})`, '−' + paraYaz(sonuc.genelIskonto, para)); }
  if (dahil) {
    ts('KDV hariç tutar', paraYaz(sonuc.matrah, para));
    ts(`KDV (${kdvOran}, fiyatlara dahil)`, paraYaz(sonuc.kdv, para));
    ts('GENEL TOPLAM (KDV dahil)', paraYaz(sonuc.toplam, para), { b: true, fs: 11, c: INK });
  } else {
    ts('Toplam (KDV hariç)', paraYaz(sonuc.matrah, para), { b: true, c: INK });
    ts(`KDV (${kdvOran})`, paraYaz(sonuc.kdv, para));
    ts('GENEL TOPLAM (KDV dahil)', paraYaz(sonuc.toplam, para), { b: true, fs: 11, c: INK });
  }

  const kutu = (baslik, satir) => ({
    table: { widths: ['*'], body: [[{ text: baslik, bold: true, fontSize: 7.5, color: RED, characterSpacing: 0.6, margin: [0, 0, 0, 3] }], [{ stack: satir }]] },
    layout: { hLineWidth: () => 0, vLineWidth: () => 0, fillColor: () => SOFT, paddingLeft: () => 10, paddingRight: () => 10, paddingTop: i => i === 0 ? 9 : 0, paddingBottom: i => i === 1 ? 9 : 0 },
  });
  const bilgi = (k, v) => v ? { columns: [{ text: k, width: 74, color: MUT, fontSize: 8 }, { text: v, fontSize: 8.5, width: '*' }], margin: [0, 1.5, 0, 1.5] } : null;

  const musteri = [
    { text: c.company || '—', bold: true, fontSize: 10.5, margin: [0, 0, 0, 3] },
    bilgi('Yetkili', c.contact), bilgi('Telefon', c.phone), bilgi('E-posta', c.email),
    bilgi('Vergi D. / No', [c.tax_office, c.tax_no].filter(Boolean).join(' / ')), bilgi('Adres', c.address),
  ].filter(Boolean);
  const kosul = [
    bilgi('Para birimi', `${PARA_AD[para] || para}`),
    bilgi('Fiyatlar', dahil ? `KDV dahil (${kdvOran})` : `KDV hariç (KDV ${kdvOran})`),
    bilgi('Ödeme', t.payment_terms), bilgi('Kargo', t.shipping_terms), bilgi('Sevkiyat', t.delivery_terms),
    bilgi('Geçerlilik', tarihYaz(t.valid_until)),
  ].filter(Boolean);

  const icerik = [
    {
      columns: [
        svg ? { svg, width: 178 } : { text: firma.unvan, bold: true, fontSize: 16, color: RED },
        { width: '*', stack: [
          { text: 'FİYAT TEKLİFİ', alignment: 'right', bold: true, fontSize: 17, color: INK, characterSpacing: 0.5 },
          { margin: [0, 6, 0, 0], alignment: 'right', table: { widths: ['*', 'auto'], body: [
            [{ text: 'Teklif no', color: MUT, fontSize: 8.5, alignment: 'right' }, { text: no, bold: true, fontSize: 9.5 }],
            [{ text: 'Teklif tarihi', color: MUT, fontSize: 8.5, alignment: 'right' }, { text: tarihYaz(t.quote_date), fontSize: 9.5 }],
            [{ text: 'Geçerlilik', color: MUT, fontSize: 8.5, alignment: 'right' }, { text: tarihYaz(t.valid_until), fontSize: 9.5, bold: true, color: RED }],
          ] }, layout: { hLineWidth: () => 0, vLineWidth: () => 0, paddingTop: () => 1, paddingBottom: () => 1, paddingLeft: () => 6, paddingRight: () => 0 } },
        ] },
      ],
    },
    { canvas: [{ type: 'rect', x: 0, y: 0, w: 523, h: 2.5, color: RED }], margin: [0, 12, 0, 12] },
    { columns: [kutu('MÜŞTERİ', musteri), kutu('TEKLİF KOŞULLARI', kosul)], columnGap: 12 },
    { text: `Sayın ${c.contact || 'yetkili'}, talebiniz doğrultusunda hazırladığımız fiyat teklifimizi bilgilerinize sunarız.`, fontSize: 9, color: '#3B3E45', margin: [0, 12, 0, 8] },
    {
      table: { headerRows: 1, dontBreakRows: true, widths, body: [bas, ...satirlar] },
      layout: {
        hLineWidth: (i, n) => (i === 0 || i === 1 || i === n.table.body.length) ? 0 : 0.6,
        vLineWidth: () => 0, hLineColor: () => LINE,
        fillColor: (i) => i > 0 && i % 2 === 0 ? '#FBFBFC' : null,
        paddingTop: () => 4, paddingBottom: () => 4, paddingLeft: () => 4, paddingRight: () => 4,
      },
      fontSize: 8.5,
    },
    {
      unbreakable: true, margin: [0, 10, 0, 0],
      columns: [
        { width: '*', stack: [{ text: `${sonuc.kalem} kalem · toplam ${adetYaz(sonuc.adet)} adet`, fontSize: 8.5, color: MUT, margin: [0, 4, 0, 0] }] },
        { width: 250, table: { widths: ['*', 'auto'], body: toplamSatir },
          layout: { hLineWidth: (i, n) => i === n.table.body.length - 1 ? 1 : 0, hLineColor: () => INK, vLineWidth: () => 0, paddingTop: () => 3, paddingBottom: () => 3, paddingLeft: () => 0, paddingRight: () => 0 } },
      ],
    },
  ];
  if (t.conditions) icerik.push({ unbreakable: true, margin: [0, 16, 0, 0], stack: [{ text: 'TEKLİF KOŞULLARI', bold: true, fontSize: 8, color: RED, characterSpacing: 0.6, margin: [0, 0, 0, 4] }, { text: t.conditions, fontSize: 8.5, color: '#3B3E45', lineHeight: 1.25 }] });
  if (t.notes) icerik.push({ unbreakable: true, margin: [0, 12, 0, 0], stack: [{ text: 'NOTLAR', bold: true, fontSize: 8, color: RED, characterSpacing: 0.6, margin: [0, 0, 0, 4] }, { text: t.notes, fontSize: 8.5, color: '#3B3E45', lineHeight: 1.25 }] });
  icerik.push({ unbreakable: true, margin: [0, 18, 0, 0], stack: [
    { text: 'Saygılarımızla,', fontSize: 9 },
    { text: firma.unvan, bold: true, fontSize: 10, margin: [0, 2, 0, 0] },
    { text: [firma.telefon, firma.eposta, firma.web].filter(Boolean).join('  ·  '), fontSize: 8.5, color: MUT, margin: [0, 2, 0, 0] },
  ] });

  return {
    pageSize: 'A4', pageMargins: [36, 40, 36, 58],
    info: { title: `${no} – ${c.company || ''}`, author: firma.unvan, subject: 'Fiyat teklifi', creator: 'Köse İş Güvenliği Yönetim Paneli' },
    defaultStyle: { font: 'Roboto', fontSize: 9, color: INK, lineHeight: 1.15 },
    header: (cur) => cur > 1 ? { margin: [36, 18, 36, 0], columns: [
      { text: firma.unvan, fontSize: 7.5, color: MUT, bold: true },
      { text: `${no} · ${c.company || ''}`, fontSize: 7.5, color: MUT, alignment: 'right' },
    ] } : null,
    footer: (cur, n) => ({ margin: [36, 14, 36, 0], stack: [
      { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 523, y2: 0, lineWidth: 0.6, lineColor: LINE }] },
      { margin: [0, 6, 0, 0], columns: [
        { width: '*', fontSize: 7, color: MUT, text: [
          { text: firma.unvan, bold: true, color: INK }, `  ·  ${firma.adres || ''}\n`,
          [firma.telefon && `Tel/WhatsApp: ${firma.telefon}`, firma.eposta, firma.web, firma.vergi_no && `VKN: ${firma.vergi_no}`].filter(Boolean).join('  ·  '),
        ] },
        { width: 60, text: `Sayfa ${cur} / ${n}`, alignment: 'right', fontSize: 7.5, color: MUT },
      ] },
    ] }),
    content: icerik,
  };
}

export async function teklifPdfBlob(t, ayar) {
  const pm = await pdfmakeYukle();
  const dd = await teklifPdfTanimi(t, ayar);
  return new Promise((res, rej) => {
    try { pm.createPdf(dd).getBlob(b => res(b)); } catch (e) { rej(e); }
  });
}

export const pdfDosyaAdi = t => `${(t.label || t.number || 'teklif').replace(/[^\w-]+/g, '_')}_${String(t.customer_snapshot?.company || '').replace(/[^\wçğıöşüÇĞİÖŞÜ]+/g, '_').slice(0, 40)}.pdf`;

let pdfjs = null;
export async function pdfSayfalariCiz(blob, kap) {
  if (!pdfjs) {
    pdfjs = await import('../vendor/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = '/yonetim/vendor/pdf.worker.min.mjs';
  }
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
  const kanvaslar = [];
  const gen = Math.min(kap.clientWidth - 36, 820) || 700;
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const vp0 = page.getViewport({ scale: 1 });
    const olcek = (gen / vp0.width) * (window.devicePixelRatio || 1);
    const vp = page.getViewport({ scale: olcek });
    const cv = document.createElement('canvas');
    cv.width = vp.width; cv.height = vp.height; cv.style.width = `${gen}px`;
    cv.setAttribute('aria-label', `Sayfa ${p}`);
    await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
    kanvaslar.push(cv);
  }
  kap.replaceChildren(...kanvaslar);
  await doc.destroy();
  return doc.numPages;
}

// WhatsApp ve e-posta metinleri (gönderim kullanıcının elinde; otomatik gönderilmez)
export function mesajMetinleri(t, ayar) {
  const s = hesapla(t.items, t); const p = t.currency; const c = t.customer_snapshot || {};
  const hitap = c.contact ? `Merhaba ${c.contact}` : 'Merhaba';
  const tutar = t.vat_mode === 'dahil' ? `${paraYaz(s.toplam, p)} (KDV dahil)` : `${paraYaz(s.matrah, p)} + KDV (KDV dahil ${paraYaz(s.toplam, p)})`;
  const no = t.label || t.number;
  const wa = `${hitap},\n\n${c.company || ''} için hazırladığımız ${no} numaralı fiyat teklifimizi PDF olarak iletiyoruz.\n\n• ${s.kalem} kalem, ${adetYaz(s.adet)} adet\n• Toplam: ${tutar}\n${t.payment_terms ? `• Ödeme: ${t.payment_terms}\n` : ''}${t.delivery_terms ? `• Sevkiyat: ${t.delivery_terms}\n` : ''}• Geçerlilik: ${tarihYaz(t.valid_until)}\n\nSorularınız için buradan yazabilirsiniz.\n\n${ayar.firma.unvan}\n${ayar.firma.telefon || ''}`;
  const konu = `${no} numaralı fiyat teklifimiz – ${ayar.firma.unvan}`;
  const eposta = `${hitap},\n\n${c.company || ''} için hazırladığımız ${no} numaralı fiyat teklifimizi ekte bilgilerinize sunarız.\n\nTeklif özeti:\n- Kalem sayısı: ${s.kalem} (toplam ${adetYaz(s.adet)} adet)\n- Toplam tutar: ${tutar}\n${t.payment_terms ? `- Ödeme: ${t.payment_terms}\n` : ''}${t.shipping_terms ? `- Kargo: ${t.shipping_terms}\n` : ''}${t.delivery_terms ? `- Sevkiyat: ${t.delivery_terms}\n` : ''}- Geçerlilik tarihi: ${tarihYaz(t.valid_until)}\n\nOnayınız veya revizyon talebiniz için bu e-postayı yanıtlamanız yeterlidir.\n\nİyi çalışmalar,\n${ayar.firma.unvan}\n${[ayar.firma.telefon, ayar.firma.eposta, ayar.firma.web].filter(Boolean).join(' · ')}`;
  return { wa, konu, eposta, waNo: String(c.whatsapp || c.phone || '').replace(/\D/g, '').replace(/^0/, '90') };
}

export { olcekli };
