import test from 'node:test';
import assert from 'node:assert/strict';
import { hesapla, olcekli, paraYaz } from '../yonetim/js/hesap.js';

test('Hisar Makina senaryosu: 7 kalem, 19 adet, 82,50 USD + KDV', () => {
  const k = [[2, '2'], [2, '2'], [2, '6'], [2, '4'], [1, '7,50'], [2, '3,50'], [8, '5']].map(([qty, unit_price]) => ({ qty, unit_price }));
  const s = hesapla(k, { vat_rate: 20, vat_mode: 'haric' });
  assert.equal(s.kalem, 7); assert.equal(s.adet, 19);
  assert.equal(s.matrah, 8250); assert.equal(s.kdv, 1650); assert.equal(s.toplam, 9900);
  assert.equal(paraYaz(s.matrah, 'USD'), '82,50 USD');
});

test('sayı ayrıştırma: TR / EN biçimleri ve yuvarlama', () => {
  assert.equal(olcekli('7,50', 2), 750n);
  assert.equal(olcekli('1.234,56', 2), 123456n);
  assert.equal(olcekli('1,234.56', 2), 123456n);
  assert.equal(olcekli(0.1 + 0.2, 2), 30n);
  assert.equal(olcekli('2,005', 2), 201n);
  assert.equal(olcekli('abc', 2), null);
  assert.equal(olcekli('', 2), null);
});

test('kayan nokta hatası yok: 0,10 x 3', () => {
  const s = hesapla([{ qty: 3, unit_price: '0.1' }], { vat_rate: 0 });
  assert.equal(s.matrah, 30);
});

test('satır ve genel iskonto, KDV hariç', () => {
  const s = hesapla([{ qty: 10, unit_price: '12.345', discount_pct: '10' }, { qty: 1, unit_price: '100' }], { vat_rate: 20, discount_pct: 5 });
  // 10*12,345 = 123,45 -> %10 = 111,105 -> 111,11 ; +100 = 211,11 ; %5 = 10,56 -> 200,55 ; KDV 40,11
  assert.equal(s.satirlar[0].tutar, 11111);
  assert.equal(s.satirToplam, 21111);
  assert.equal(s.genelIskonto, 1056);
  assert.equal(s.matrah, 20055);
  assert.equal(s.kdv, 4011);
  assert.equal(s.toplam, 24066);
});

test('KDV dahil fiyatlarda matrah geriye hesaplanır', () => {
  const s = hesapla([{ qty: 1, unit_price: '120' }], { vat_rate: 20, vat_mode: 'dahil' });
  assert.equal(s.toplam, 12000); assert.equal(s.matrah, 10000); assert.equal(s.kdv, 2000);
});

test('büyük tutarlarda taşma yok (BigInt)', () => {
  const s = hesapla([{ qty: 100000, unit_price: '999999.9999' }], { vat_rate: 20 });
  assert.equal(s.matrah, 9999999999000); // 99.999.999.990,00
});
