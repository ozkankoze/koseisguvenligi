// Müşteri hitabı: PDF, WhatsApp ve e-posta metinlerinde aynı kural
import test from 'node:test';
import assert from 'node:assert/strict';
import { hitapBelirle, hitapMetni } from '../yonetim/js/ortak/hitap.js';
import { mesajMetinleri } from '../yonetim/js/pdf.js';

test('otomatik hitap: bilinen adlarda Bey / Hanım, belirsizde tahmin yok, ad yoksa "Merhabalar,"', () => {
  const ornek = [
    ['Yusuf', 'otomatik', 'Merhaba Yusuf Bey,'],
    ['Yusuf Kaya', 'otomatik', 'Merhaba Yusuf Bey,'],
    ['Gül', 'otomatik', 'Merhaba Gül Hanım,'],
    ['Gül ÜREMİŞ', 'otomatik', 'Merhaba Gül Hanım,'],
    ['  YUSUF   KAYA ', 'otomatik', 'Merhaba Yusuf Bey,'],
    ['Mehmet Ali Kaya', 'otomatik', 'Merhaba Mehmet Ali Bey,'],
    ['Mert Yalçın', 'otomatik', 'Merhaba Mert Bey,'],
    ['Ece Demir', 'otomatik', 'Merhaba Ece Hanım,'],
    ['Barış Ak', 'otomatik', 'Merhaba Barış Bey,'],
    ['Sn. Yusuf Kaya', 'otomatik', 'Merhaba Yusuf Bey,'],
    ['Yusuf Kaya / Satın Alma', 'otomatik', 'Merhaba Yusuf Bey,'],
    // cinsiyeti addan belirlenemeyenler: tahmin yürütülmez
    ['Deniz Aksoy', 'otomatik', 'Merhaba Deniz Aksoy,'],
    ['Umut', 'otomatik', 'Merhaba Umut,'],
    ['John Smith', 'otomatik', 'Merhaba John Smith,'],
    ['Malik Kaya', 'otomatik', 'Merhaba Malik Kaya,'],
    // yetkili adı yok / kişi adı değil
    ['', 'otomatik', 'Merhabalar,'],
    [null, 'otomatik', 'Merhabalar,'],
    ['Satın Alma', 'otomatik', 'Merhabalar,'],
    ['Satınalma Departmanı', 'bey', 'Merhabalar,'],
    ['info@firma.com', 'otomatik', 'Merhabalar,'],
    ['', 'hanim', 'Merhabalar,'],
    // kayıtta hitap varsa olduğu gibi; tekrar eklenmez
    ['Yusuf Bey', 'otomatik', 'Merhaba Yusuf Bey,'],
    ['Yusuf Bey', 'bey', 'Merhaba Yusuf Bey,'],
    ['yusuf bey', 'hitapsiz', 'Merhaba Yusuf Bey,'],
    ['Ayşe Hanım', 'otomatik', 'Merhaba Ayşe Hanım,'],
    // müşteri kaydındaki seçim
    ['Deniz Aksoy', 'hanim', 'Merhaba Deniz Hanım,'],
    ['Deniz Aksoy', 'bey', 'Merhaba Deniz Bey,'],
    ['Yusuf Kaya', 'hitapsiz', 'Merhaba Yusuf Kaya,'],
    ['Yusuf Kaya', 'gecersiz', 'Merhaba Yusuf Bey,'],
  ];
  for (const [c, m, beklenen] of ornek) assert.equal(hitapMetni(c, m), beklenen, `${c} / ${m}`);
  assert.equal(hitapBelirle('Deniz Aksoy').kaynak, 'belirsiz');
  for (const c of ['Yusuf Bey Bey', 'Yusuf Bey']) assert.ok(!/Bey Bey/.test(hitapMetni(c)), 'çift "Bey" yok');
});

test('WhatsApp ve e-posta metinleri aynı hitapla başlar; metnin geri kalanı değişmez', () => {
  const ayar = { firma: { unvan: 'Köse İş Güvenliği', telefon: '0542', eposta: 'a@b.c', web: 'w' } };
  const t = { label: 'TKL-1', currency: 'USD', vat_rate: '20', vat_mode: 'haric', valid_until: '2027-01-01', items: [{ qty: 1, unit_price: '2' }] };
  for (const [snap, bas] of [
    [{ company: 'Hisar', contact: 'Yusuf' }, 'Merhaba Yusuf Bey,\n\nHisar için'],
    [{ company: 'Hisar', contact: 'Yusuf Bey' }, 'Merhaba Yusuf Bey,\n\nHisar için'],
    [{ company: 'Spimex', contact: 'Gül ÜREMİŞ' }, 'Merhaba Gül Hanım,\n\nSpimex için'],
    [{ company: 'X', contact: '' }, 'Merhabalar,\n\nX için'],
    [{ company: 'X', contact: 'Deniz Aksoy', salutation: 'hanim' }, 'Merhaba Deniz Hanım,\n\nX için'],
    [{ company: 'X', contact: 'Deniz Aksoy', salutation: 'hitapsiz' }, 'Merhaba Deniz Aksoy,\n\nX için'],
  ]) {
    const m = mesajMetinleri({ ...t, customer_snapshot: snap }, ayar);
    assert.ok(m.wa.startsWith(bas), m.wa.slice(0, 40)); assert.ok(m.eposta.startsWith(bas), m.eposta.slice(0, 40));
    assert.ok(!/,,/.test(m.wa + m.eposta));
  }
});

test('PDF resmî hitap: "Sayın Yusuf Bey," — ad yoksa "Sayın yetkili,"', async () => {
  const { pdfHitapMetni } = await import('../yonetim/js/ortak/hitap.js');
  for (const [c, m, b] of [['Yusuf', 'otomatik', 'Sayın Yusuf Bey,'], ['Yusuf Bey', 'otomatik', 'Sayın Yusuf Bey,'], ['Gül ÜREMİŞ', 'otomatik', 'Sayın Gül Hanım,'],
    ['Deniz Aksoy', 'otomatik', 'Sayın Deniz Aksoy,'], ['Deniz Aksoy', 'hanim', 'Sayın Deniz Hanım,'], ['', 'otomatik', 'Sayın yetkili,'], ['Satın Alma', 'bey', 'Sayın yetkili,']])
    assert.equal(pdfHitapMetni(c, m), b, `${c} / ${m}`);
});
