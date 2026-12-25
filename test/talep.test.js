// Talep belgesi ayrıştırma regresyon testleri (PDF, Excel, CSV, metin, taranmış). Veritabanı gerektirmez.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { talepAnaliz, metinTablosu, satirKaydi } from '../api/_lib/talep/analiz.js';
import { otomatikTaban } from '../api/_lib/bilgi/tabani.js';

const taban = otomatikTaban().urunler;
const F = n => fs.readFileSync(new URL(`./fixtures/${n}`, import.meta.url));
const analiz = (n) => talepAnaliz({ buf: F(n), ext: n.split('.').pop() }, taban);
const toplam = a => a.satirlar.reduce((s, x) => s + (x.adet || 0), 0);

test('çizgili tablo, çok satırlı hücreler: 7 kalem, 19 adet; koşullar ürün sayılmaz (Hisar yapısı vekili)', async () => {
  const a = await analiz('hisar-benzeri.pdf');
  assert.equal(a.satirlar.length, 7); assert.equal(toplam(a), 19);
  assert.equal(a.yontem, 'çizgili tablo');
  assert.deepEqual(a.satirlar.map(s => s.sira), ['1', '2', '3', '4', '5', '6', '7']);
  assert.match(a.satirlar[0].ad, /Mini Şalter Kilitleme Aparatı\s+\(Pimleri Dışa Dönük \/ POS\)/, 'iki satıra bölünmüş ad tek kayıtta');
  assert.match(a.satirlar[6].teknik, /Anahtar tipi: KD \(Her kilidin anahtarı\s+farklı\)/);
  assert.ok(a.satirlar.every(s => s.adet_kesin && s.birim === 'Adet'));
  const k = a.bolumler.find(b => b.tur === 'kosullar');
  assert.ok(k && k.maddeler.length === 3, 'teklif koşulları ayrı bölümde');
  assert.ok(!a.satirlar.some(s => /teklif|nakliye|muadili teklif/i.test(s.ham)), 'koşullar ürün satırı değil');
  assert.equal(a.satirlar[0].oneri.adaylar[0].kod, 'BD-D01'); assert.equal(a.satirlar[1].oneri.adaylar[0].kod, 'BD-D02');
  const k1 = satirKaydi(a.satirlar[0]);
  assert.equal(k1.req_code, null, 'yapay kod (TIPI2) üretilmez');
  assert.equal(k1.match_kind, 'tam');
});

test('görselli tablo: görseller satıra bağlanır, eksik adet uydurulmaz, harici kod ayrılır', async () => {
  const a = await analiz('tablo-gorselli.pdf');
  assert.equal(a.satirlar.length, 6);
  assert.ok(a.satirlar.every(s => s.gorsel && s.gorsel.sayfa === 1 && s.gorsel.x1 > s.gorsel.x0), 'her satırın PDF görseli var');
  assert.equal(a.satirlar[5].adet, null, '"—" adet değildir');
  assert.ok(a.uyarilar.some(u => /adet okunamadı/.test(u)));
  assert.equal(satirKaydi(a.satirlar[5]).warnings[0], 'Adet okunamadı — elle girin');
  assert.ok(a.satirlar[0].oneri.kodlar.dis.includes('ABC-PIS-01'));
  assert.equal(a.satirlar[0].oneri.adaylar[0].kod, 'BD-D02');
  assert.ok(a.bolumler.some(b => b.tur === 'giris' && /Örnek Kimya/.test(b.metin)), 'firma / giriş metni ayrı');
  // 120 x 60 x 45 mm gövde ölçüsü adet ya da kapasite sanılmaz
  assert.equal(a.satirlar[4].adet, 2);
});

test('çizgisiz, çok sayfalı tablo: tekrar eden başlık ve toplam satırı ürün sayılmaz', async () => {
  const a = await analiz('cizgisiz-cok-sayfa.pdf');
  assert.equal(a.satirlar.length, 60);
  assert.ok(a.satirlar.some(s => s.sayfa === 2), 'ikinci sayfa okunur');
  assert.deepEqual(a.satirlar.map(s => s.sira), Array.from({ length: 60 }, (_, i) => String(i + 1)));
  assert.ok(!a.satirlar.some(s => /toplam|malzeme adı/i.test(s.ham)));
  assert.ok(a.bolumler.some(b => b.maddeler?.some(m => /15 gün geçerli/.test(m))), 'notlar ayrı bölümde');
  assert.equal(a.satirlar[0].kod, 'BD-G12-YLW'); assert.equal(a.satirlar[0].oneri.adaylar[0].kod, 'BD-G12-YLW');
});

test('İngilizce başlıklar ve "pcs" birimi', async () => {
  const a = await analiz('ingilizce.pdf');
  assert.equal(a.satirlar.length, 4);
  assert.deepEqual(a.satirlar.map(s => s.adet), [25, 6, 4, 2]);
  assert.ok(a.satirlar.every(s => s.birim === 'pcs'));
  assert.equal(a.satirlar[0].kod, 'MSL-410RED');
  assert.equal(a.satirlar[1].oneri.aile, 'vana');
  assert.ok(a.satirlar[2].oneri.adaylar.every(c => !['BD-K01', 'BD-K02', 'BD-K12'].includes(c.kod)), 'metal çoklandırıcı önerilmez');
});

test('başlıklı metin PDF (eski örnek) okunur', async () => {
  const a = await analiz('talep.pdf');
  assert.equal(a.satirlar.length, 5);
  assert.deepEqual(a.satirlar.map(s => s.adet), [12, 4, 3, 2, 1]);
  assert.equal(a.satirlar[4].kod, 'BD-ZZ99');
  assert.ok(a.satirlar[4].oneri.uyarilar.some(u => /BD-ZZ99 katalogda bulunamadı/.test(u)));
});

test('taranmış PDF metinsizdir: 422 ve OCR önerisi', async () => {
  await assert.rejects(analiz('taranmis-talep.pdf'), e => e.status === 422 && /OCR/.test(e.message));
});

test('Excel: alt satıra bölünmüş açıklamalar birleşir, toplam ve notlar ürün sayılmaz', async () => {
  const a = await analiz('cok-satirli.xlsx');
  assert.equal(a.satirlar.length, 4);
  assert.match(a.satirlar[0].ad, /Minyatür şalter kilidi\s+\(POS tipi\)/);
  assert.match(a.satirlar[0].teknik, /Pimleri dışa dönük\s+MCB için/);
  assert.match(a.satirlar[2].teknik, /Kırmızı, KD/);
  assert.equal(a.satirlar[3].adet, null);
  assert.equal(a.satirlar[0].oneri.adaylar[0].kod, 'BD-D01');
  assert.ok(a.bolumler.some(b => b.maddeler?.some(m => /Ödeme 60 gün/.test(m))));
  assert.equal(a.satirlar[1].kod, 'XYZ-BV2');
});

test('CSV: sıra sütunu yokken adetsiz satır ayrı kalem olarak kalır', async () => {
  const a = await analiz('karisik.csv');
  assert.equal(a.satirlar.length, 3);
  assert.equal(a.satirlar[1].adet, null);
  assert.equal(a.satirlar[1].oneri.aile, 'fis');
  assert.equal(a.satirlar[1].oneri.adaylar[0].kod, 'BD-D43');
});

test('mevcut Excel örnekleri: Hisar listesi 7 kalem / 19 adet, toplam satırı atlanır', async () => {
  const a = await analiz('hisar-talep.xlsx');
  assert.equal(a.satirlar.length, 7); assert.equal(toplam(a), 19);
  assert.ok(a.satirlar.every(s => s.oneri.adaylar[0].kod_esles), 'kodlu satırlar birebir');
  const b = await analiz('karisik-talep.xlsx');
  assert.equal(b.satirlar.length, 10);
});

test('yapıştırılan metin: devam satırları birleşir, yalnızca satır sonundaki "N adet" adettir', () => {
  const t = metinTablosu('BD-G01-RED kırmızı asma kilit  10 adet\nKüresel vana kilidi DN25 – 4 adet\n(çelik gövde, 38 mm)\nTeklif koşulları:\nÖdeme peşin');
  assert.equal(t.satirlar.length, 2);
  assert.deepEqual(t.satirlar.map(s => s.adet), [10, 4]);
  assert.match(t.satirlar[1].ad, /çelik gövde, 38 mm/);
  assert.equal(t.bolumler[0].tur, 'kosullar');
  const u = metinTablosu('Emniyet asma kilidi 38 mm kırmızı');
  assert.equal(u.satirlar[0].adet, null, '38 mm adet değildir');
});
