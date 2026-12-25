// Rakip marka / model kodları. İki katman:
//  1) Marka tanıma: talepteki marka adı ürün kelimesi sayılmaz; "rakip ürün, muadil aranıyor" bilgisi verilir.
//  2) Doğrulanmış model bilgisi: yalnızca üreticinin kendi yayımladığı teknik bilgisi kontrol edilmiş birkaç yaygın model.
//     Buradaki özellikler talepte yazılı olmayan kritik bilgiyi tamamlar ve kaynağıyla gösterilir; talepte açıkça yazan bilgi her zaman önce gelir.
//  Burada olmayan rakip kodlar, yöneticinin talep analizinde yaptığı seçimlerden öğrenilir (öğrenilen eşleştirmeler).
import { norm } from './sozluk.js';

export const MARKALAR = [
  ['Master Lock', /\bmaster ?lock\b/], ['Brady', /\bbrady\b/], ['ABUS', /\babus\b/], ['Zing', /\bzing\b/], ['Panduit', /\bpanduit\b/],
  ['American Lock', /\bamerican lock\b/], ['Honeywell', /\bhoneywell\b/], ['Schneider', /\bschneider\b/], ['LSP (model kodu öneki)', /\blsp-/],
  ['Kenaz', /\bkenaz\b/], ['Loto Safety', /\bloto ?safety\b/], ['Bozzys / Boshi', /\bbozzys\b|\bboshi\b/],
];

const RENK_KOD = { RED: 'kirmizi', YLW: 'sari', BLU: 'mavi', GRN: 'yesil', BLK: 'siyah', WHT: 'beyaz', ORJ: 'turuncu', PRP: 'mor', TEA: 'turkuaz' };
const ML = 'https://www.masterlock.com/products/product/';
export const MODELLER = [
  { marka: 'Master Lock', re: /\b(?:M)?410(?:KA|MK|D|LT)?([A-Z]{3})\b/, ad: 'Master Lock 410 Zenex emniyet asma kilidi', aile: 'asma', url: ML + '410RED',
    ozellik: { cene_malzeme: ['celik'], kelepce_yukseklik: { min: 38, max: 38 }, kelepce_cap: { min: 6, max: 6 } }, ham: '1-1/2in (38mm) tall, 1/4in (6mm) diameter metal shackle', renkKodu: true },
  { marka: 'Master Lock', re: /\bS2394D?\b/, ad: 'Master Lock S2394 evrensel minyatür devre kesici kilidi (aletsiz)', aile: 'salter', url: ML + 'S2394D',
    ozellik: { salter_sinif: ['mcb'], universal: true, montaj: ['aletsiz'] }, ham: 'Locks out virtually all miniature ISO/DIN circuit breakers; tool-free' },
  { marka: 'Master Lock', re: /\bS2393\b/, ad: 'Master Lock S2393 evrensel minyatür devre kesici kilidi (tornavida ile)', aile: 'salter', url: 'https://masterlock.com/products/product/S2393',
    ozellik: { salter_sinif: ['mcb'], universal: true, montaj: ['tornavida'] }, ham: 'Fits on breaker toggles and can be tightened using screwdriver' },
];

export function rakipBul(metin) {
  const n = norm(metin), up = String(metin || '').toUpperCase();
  const markalar = MARKALAR.filter(([, re]) => re.test(n)).map(([m]) => m);
  const modeller = [];
  for (const m of MODELLER) {
    const x = up.match(m.re);
    if (!x) continue;
    const oz = { ...m.ozellik };
    if (m.renkKodu && x[1] && RENK_KOD[x[1]]) oz.renk = [RENK_KOD[x[1]]];
    modeller.push({ marka: m.marka, model: x[0], ad: m.ad, aile: m.aile, url: m.url, ham: m.ham, ozellik: oz });
  }
  return { markalar, modeller };
}
