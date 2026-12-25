// V1.3 kabul testleri: 371 sipariş kodunun tamamı, doğal müşteri ifadeleri (TR / EN / yazım hatalı), karıştırılabilir ürünler,
// üretici kataloğu karşılaştırması, rakip model kodları, öğrenilen eşleştirmeler ve (varsa) gerçek Hisar belgesi.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { otomatikTaban } from '../api/_lib/bilgi/tabani.js';
import { urunOner, ogrenmeHazirla } from '../api/_lib/bilgi/motor.js';
import { kabulOlc } from '../api/_lib/bilgi/kabul.js';
import { talepAnaliz, satirKaydi } from '../api/_lib/talep/analiz.js';

const T = otomatikTaban(); const taban = T.urunler;
const oner = (ad, teknik = '', model = '', ek = {}) => urunOner({ ad, teknik, model }, taban, { limit: 400, ...ek });
const ilk = r => r.adaylar[0]?.kod;

test('katalog geneli: 371 kodun tamamı; kod, ad, TR / EN / yazım hatalı ifadeler ve teknik ikizler', () => {
  const s = kabulOlc(taban);
  assert.equal(s.toplam, 371);
  assert.equal(s.kod, 371, 'tam kodla her ürün ilk sırada');
  assert.equal(s.kodKucuk, 371, 'küçük harf / boşluklu kod ("bd d01") ilk sırada');
  assert.ok(s.ad.ilk >= 368, `benzersiz katalog adıyla ilk sırada: ${s.ad.ilk}`);
  assert.equal(s.ad.ilk5, 371);
  assert.ok(s.kume.icinde / s.kume.n >= 0.97, `özellik ifadesiyle ürün elenmeden en iyi aday kümesinde: ${s.kume.icinde}/${s.kume.n}`);
  assert.ok(s.tr.ilk5 / s.tr.n >= 0.9 && s.en.ilk5 / s.en.n >= 0.9, 'TR ve EN ifadelerde ilk 5 oranı %90+');
  assert.ok(s.yazim.ilk5 / s.yazim.n >= 0.9, 'yazım hatalı ifadelerde ilk 5 oranı %90+');
  assert.ok(s.ikiz.n >= 120);
  assert.deepEqual(s.ikiz.sizan, [], 'kritik özelliği farklı ikiz talepte ürün tam / muadil önerilmemeli');
});

test('karıştırılabilir ürünler: pim yönü, vana tipi ve aralığı, çene malzemesi, kapasite, anahtar, şalter uyumu', () => {
  // pim yönü
  for (const [ifade, bek, yasak] of [['POS', 'BD-D01', ['BD-D02', 'BD-D04', 'BD-D03']], ['PIS', 'BD-D02', ['BD-D01', 'BD-D04', 'BD-D03']], ['POW', 'BD-D04', ['BD-D01', 'BD-D02']], ['TBLO', 'BD-D03', ['BD-D01', 'BD-D02']]]) {
    const r = oner(`minyatür şalter kilidi ${ifade}`);
    assert.equal(ilk(r), bek, ifade); for (const y of yasak) assert.ok(!r.adaylar.some(a => a.kod === y), `${ifade} talebinde ${y}`);
  }
  // vana tipi ve ölçü aralığı
  const kel = oner('kelebek vana kilidi'); assert.ok(kel.adaylar.every(a => !['BD-F01', 'BD-F02', 'BD-F05'].includes(a.kod)));
  const kur = oner('küresel vana kilidi', 'DN200'); assert.ok(kur.adaylar.every(a => !['BD-F01', 'BD-F05', 'BD-F05A'].includes(a.kod)));
  // çene malzemesi: naylon ↔ çelik
  const nay = oner('emniyet asma kilidi', 'naylon kelepçe 38 mm kırmızı');
  assert.ok(!nay.adaylar.some(a => a.kod === 'BD-G01-RED' && a.durum !== 'eksik'));
  // kapasite: 13 kilitlik kutu talebine 12'lik kutu uygun değil
  const kap = oner('grup kilitleme kutusu', '20 kilit kapasiteli');
  assert.ok(!kap.adaylar.some(a => a.kod === 'BD-X04' && a.durum !== 'eksik'));
  // anahtar sistemi: KA talebinde yalnızca KD sunan ürün kesin uyum sayılmaz
  const ka = oner('emniyet asma kilidi', 'aynı anahtarlı (KA), çelik kelepçe 38 mm, kırmızı');
  assert.ok(ka.adaylar[0].eslesen.some(x => x.ozellik === 'anahtar') || ka.adaylar[0].durum !== 'tam');
  // şalter uyumu: MCCB talebinde yalnızca MCB'ye uygun ürün tam uyumlu değildir
  const mccb = oner('kompakt şalter (MCCB) kilidi');
  assert.ok(!mccb.adaylar.some(a => a.kod === 'BD-D01' && a.durum === 'tam'));
});

test('üretici kataloğu: varyant farkları ve eksikler kaynağıyla tamamlanır, site değerleri değiştirilmez, onaysız bilgi kesin uyum sayılmaz', () => {
  const d24 = T.byKod.get('BD-D24');
  assert.equal(d24.varyantlar.find(v => v.kod === 'BD-D24W').not, 'Üretici: Without pedal');
  assert.ok(d24.uretici.kaynaklar[0].url.startsWith('https://www.oshalock.com/'));
  // K45: üretici "Shackle Dia.: 3mm, 4 padlocks" → 6 mm talepte elenir
  const k = oner('Dielektrik Çoklayıcı (Hasp)', 'LSP-DEH-Y6 (4 Kilit Kapasiteli, 6 mm Kelepçe)');
  assert.ok(k.elenen.some(e => e.kod === 'BD-K45')); assert.equal(ilk(k), 'BD-K46');
  // yalnızca üreticiden gelen kritik bilgiyle doğrulanan aday "tam" değil "muadil"
  const k42 = k.adaylar.find(a => a.kod === 'BD-K42');
  assert.ok(k42 && k42.durum !== 'tam' && k42.eslesen.some(x => x.uretici));
  // ürün sayfası değeri asla üretici değeriyle ezilmez; fark manuel incelemeye düşer
  for (const u of taban) for (const f of u.uretici?.fark || []) {
    const site = f.varyant ? u.varyantlar.find(v => v.kod === f.varyant)?.ozellik?.[f.ozellik] || u.ozellik[f.ozellik] : u.ozellik[f.ozellik];
    assert.ok(site && !site.uretici, `${u.kod}.${f.ozellik}`);
    assert.ok(u.celiski.some(c => c.uretici_fark), `${u.kod} fark çelişki listesinde`);
  }
  // G11–G18 çelişkisi: üretici "Insulated" başlığı naylon kilit kolunu doğruluyor → düzeltme ÖNERİSİ (uygulanmaz)
  const g11 = T.byKod.get('BD-G11-RED');
  assert.ok(g11.uretici.oneriler.some(o => o.ozellik === 'cene_malzeme' && o.deger[0] === 'naylon'));
  assert.deepEqual([...g11.ozellik.cene_malzeme.deger].sort(), ['celik', 'naylon'], 'öneri onaylanmadan değer değişmez');
});

test('rakip marka / model kodları: doğrulanmış model bilgisi kaynağıyla kullanılır, muadil kesin uyum sayılmaz', () => {
  const r = oner('Thermoplastic safety padlock red', 'Master Lock 410RED');
  assert.equal(ilk(r), 'BD-G01-RED'); assert.equal(r.adaylar[0].durum, 'muadil');
  assert.ok(r.talep_ozellik.kelepce_yukseklik.kaynak[0].url.includes('masterlock.com'));
  assert.ok(r.uyarilar.some(u => /Rakip ürün: Master Lock 410/.test(u)));
  const b = oner('Breaker lockout', 'Brady model X123');
  assert.ok(b.uyarilar.some(u => /Rakip marka: Brady/.test(u)));
  // talepte açıkça yazan bilgi rakip bilgisinden önce gelir
  const n = oner('Master Lock 410RED benzeri asma kilit', 'naylon kelepçe');
  assert.deepEqual(n.talep_ozellik.cene_malzeme.deger, ['naylon']);
});

test('yazım hataları ve çekim ekleri: anlam değiştirilmeden düzeltilir', () => {
  const r = oner('emnyet asma klit', 'çelik kelepçe 38 mm kırmzı');
  assert.equal(ilk(r), 'BD-G01-RED'); assert.ok(r.uyarilar.some(u => /Yazım düzeltilerek/.test(u)));
  const e = oner('Elektrik fiş kilidi'); assert.ok(!e.talep_ozellik.iletken_degil, '"elektrik" kelimesi "dielektrik" yapılmaz');
  const g = oner('Güç kablosu kilitleme ekipmanı'); assert.equal(g.aile, 'fis', '"kablosu" çekim ekidir, "kablolu" yapılmaz');
});

test('birden fazla ürün aynı özellikleri karşılıyorsa açıkça belirtilir', () => {
  const r = oner('Ayarlanabilir Kablo Kilitleme Ekipmanı');
  assert.ok(r.esdeger.length >= 2); assert.ok(r.uyarilar.some(u => /bu adı taşıyan/.test(u)));
  const v = oner('küresel vana kilidi', 'DN25');
  assert.ok(v.esdeger.length >= 2 && v.uyarilar.some(u => /aynı ölçüde karşılıyor/.test(u)));
});

test('öğrenilen eşleştirme: aynı ifade / rakip kodda öne çıkar, teknik uyuşmazlıkta geçmiş seçime dayanılmaz', () => {
  const og = ogrenmeHazirla([
    { id: 1, phrase: 'Dielektrik Çoklayıcı (Hasp) · LSP-DEH-Y6 (4 Kilit Kapasiteli, 6 mm Kelepçe)', ext_codes: ['LSP-DEH-Y6'], code: 'BD-K43', uses: 2 },
    { id: 2, phrase: 'Hasp XYZ-77', ext_codes: ['XYZ-77'], code: 'BD-K45', uses: 1 },
  ]);
  const r = oner('Dielektrik Çoklayıcı (Hasp)', 'LSP-DEH-Y6 (4 Kilit Kapasiteli, 6 mm Kelepçe)', '', { ogrenilen: og });
  // K43 kelepçesi 6,5 mm (6 mm talebe göre fark) — elenmediyse öne çıkar, durum teknik karşılaştırmadan gelir
  const k43 = r.adaylar.find(a => a.kod === 'BD-K43');
  if (k43) { assert.equal(ilk(r), 'BD-K43'); assert.ok(k43.gerekce.some(g => /Öğrenilen eşleştirme/.test(g))); assert.notEqual(k43.durum, 'tam'); }
  else assert.ok(r.uyarilar.some(u => /Öğrenilen eşleştirme BD-K43 bu talepte teknik olarak uyuşmuyor/.test(u)));
  // aynı rakip kod, ama teknik olarak uyuşmayan geçmiş seçim (K45: 3 mm) → önerilmez, uyarı verilir
  const r2 = oner('Hasp 6 mm kelepçeli dielektrik', 'XYZ-77', '', { ogrenilen: og });
  assert.ok(!r2.adaylar.some(a => a.kod === 'BD-K45'));
  assert.ok(r2.uyarilar.some(u => /BD-K45 bu talepte teknik olarak uyuşmuyor/.test(u)));
  // pasif kayıt kullanılmaz
  assert.equal(ogrenmeHazirla([{ id: 3, phrase: 'x', code: 'BD-K45', active: false }]).length, 0);
});

test('gerçek Hisar Makina belgesi (yalnızca yerelde; müşteri belgesi depoya konmaz)', { skip: !process.env.HISAR_PDF && 'HISAR_PDF tanımlı değil' }, async () => {
  const a = await talepAnaliz({ buf: fs.readFileSync(process.env.HISAR_PDF), ext: 'pdf' }, taban);
  assert.equal(a.satirlar.length, 7);
  assert.equal(a.satirlar.reduce((s, x) => s + x.adet, 0), 19);
  assert.deepEqual(a.satirlar.map(s => s.adet), [2, 2, 2, 2, 1, 2, 8]);
  assert.ok(a.satirlar.every(s => s.gorsel), 'her kalemin görseli satıra bağlı');
  assert.ok(a.bolumler.some(b => b.tur === 'kosullar' && b.maddeler.length === 3));
  const k = a.satirlar.map(satirKaydi);
  assert.equal(k[0].suggestion, 'BD-D01'); assert.equal(k[1].suggestion, 'BD-D02'); assert.equal(k[2].suggestion, 'BD-F01');
  assert.ok(k.every(x => !/TIPI2|X50/.test(x.req_code || '')));
  assert.ok(a.satirlar[3].oneri.adaylar.some(c => c.kod === 'BD-D24W'));
  assert.ok(a.satirlar[4].oneri.adaylar.some(c => c.kod === 'BD-D43'));
  assert.equal(k[5].suggestion, 'BD-K46'); assert.ok(a.satirlar[5].oneri.elenen.some(e => e.kod === 'BD-K45'));
  assert.equal(k[6].suggestion, 'BD-G01-RED');
});

// Gerçek müşteri talebi: belge ve beklenen değerler depoya konmaz; yerelde ortam değişkenleriyle çalışır.
//   GERCEK_TALEP_PDF=/yol/belge.pdf GERCEK_TALEP_BEKLENEN=/yol/beklenen.json
test('gerçek tedarikçi talebi (yalnızca yerelde; müşteri belgesi ve bilgileri depoya konmaz)', { skip: !(process.env.GERCEK_TALEP_PDF && process.env.GERCEK_TALEP_BEKLENEN) && 'GERCEK_TALEP_PDF / GERCEK_TALEP_BEKLENEN tanımlı değil' }, async () => {
  const b = JSON.parse(fs.readFileSync(process.env.GERCEK_TALEP_BEKLENEN, 'utf8'));
  const a = await talepAnaliz({ buf: fs.readFileSync(process.env.GERCEK_TALEP_PDF), ext: 'pdf' }, taban);
  assert.equal(a.belge.talep_no, b.talep_no); assert.equal(a.belge.firma, b.firma); assert.equal(a.belge.tarih, b.tarih);
  assert.equal(a.satirlar.length, b.kalem, 'yalnızca ürün kalemleri; yanıt süresi ve ticari koşullar ürün değil');
  assert.equal(a.satirlar[0].adet, b.adet); assert.match(a.satirlar[0].birim, /adet/i);
  assert.ok(a.bolumler.some(x => x.baslik === 'Ticari koşullar (ürün değil)'));
  assert.ok(a.belge.orijinal.istendi); assert.equal(a.belge.orijinal.marka, b.marka);
  assert.ok(a.belge.istenenler.includes('nakliye') && a.belge.istenenler.includes('moq') && a.belge.istenenler.includes('indirim'));
  assert.deepEqual(a.belge.standartlar, b.standartlar);
  const o = a.satirlar[0].oneri, k = satirKaydi(a.satirlar[0]);
  assert.equal(o.katalog_disi.kod, b.kod); assert.equal(k.match_kind, 'katalog_disi'); assert.equal(k.suggestion, null);
  assert.deepEqual(o.talep_ozellik.cene_malzeme.deger, [b.cene]); assert.equal(o.talep_ozellik.kelepce_yukseklik.deger.max, b.kelepce_mm);
  assert.ok(o.uyarilar.some(u => /Renk çelişkisi/.test(u) && b.renkler.every(r => u.includes(r))));
  assert.ok(o.uyarilar.some(u => /sürümler arasında farklı/.test(u)), 'eski / güncel üretici bilgisi farkı');
  assert.ok(o.adaylar.every(c => c.durum !== 'tam'), 'orijinal istendiği için muadiller kesin uyum sayılmaz');
  assert.ok(o.adaylar.some(c => c.kod === b.seri_muadil), 'aynı serinin katalogdaki modeli aday olarak görünür');
  assert.ok(a.uyarilar.some(u => /garantisi verilmez/.test(u)));
});

test('renk eki yazılmamış kod: tek renk varsa eşleşir, birden fazla renk varsa otomatik seçim yapılmaz', () => {
  const g = T.byKod.get('BD-G01-RED');
  const kopya = (kod, renk) => ({ ...g, kod, ad: `Test kilidi ${renk}`, ozellik: { ...g.ozellik, renk: { deger: [renk], kaynak: [{ alan: 'test', ham: renk }] } }, varyantlar: [], uretici: null });
  const t2 = [...taban, kopya('BD-T01-RED', 'kirmizi'), kopya('BD-T01-YLW', 'sari')];
  const r = urunOner({ model: 'BDT01' }, t2, { limit: 5 });
  assert.ok(!r.adaylar.some(a => a.kod_esles), 'kod eşleşmesi sayılmaz');
  assert.ok(r.renk_secenek && r.renk_secenek.kodlar.length === 2);
  assert.ok(r.uyarilar[0].includes('birden fazla renkte') && r.uyarilar[0].includes('Otomatik seçim yapılmadı'));
  assert.ok(r.adaylar.slice(0, 2).every(a => a.kod.startsWith('BD-T01-')));
  assert.ok(r.adaylar.every(a => a.durum !== 'tam'));
  const k = satirKaydi({ ad: '', teknik: '', kod: 'BDT01', adet: 1, adet_kesin: true, oneri: r });
  assert.equal(k.suggestion, null, 'renk belirtilmemişse öneri boş; yönetici seçer');
  // talepte renk yazıyorsa o renk öne çıkar ama yine kod eşleşmesi sayılmaz
  const r2 = urunOner({ model: 'BD-T01', ad: 'emniyet asma kilidi sarı' }, t2, { limit: 5 });
  assert.equal(r2.adaylar[0].kod, 'BD-T01-YLW'); assert.ok(!r2.adaylar[0].kod_esles);
  // tek renk: eşleşir, uyarıyla (toplu onaya girmez)
  const r3 = urunOner({ model: 'BD-G01' }, taban, { limit: 3 });
  assert.equal(r3.adaylar[0].kod, 'BD-G01-RED'); assert.ok(r3.uyarilar.some(u => /renk eki var/.test(u)));
});
