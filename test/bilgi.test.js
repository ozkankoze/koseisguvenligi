// Teknik ürün bilgi tabanı ve önerme motoru: tüm katalog (347 ürün + varyantlar) için otomatik testler.
// Veritabanı gerektirmez. Çalıştırma: node --test test/bilgi.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { otomatikTaban, adaylar, PROFIL } from '../api/_lib/bilgi/tabani.js';
import { urunOner, aileTespit, kodlariAyikla } from '../api/_lib/bilgi/motor.js';
import { ozellikCikar } from '../yonetim/js/ortak/ozellik.js';

const T = otomatikTaban();
const taban = T.urunler;
const AL = adaylar(taban);
const oner = (ad, teknik = '', model = '') => urunOner({ ad, teknik, model }, taban, { limit: 400 });
const ilk = r => r.adaylar[0]?.kod;
const listede = (r, kod) => r.adaylar.some(a => a.kod === kod);
const elendi = (r, kod) => !listede(r, kod);

// ---------------- 1) Bilgi tabanı kapsamı ----------------
// BD-F41/44 sayfasındaki varyant listesi düzeltildi (BD-F41, BD-44 → BD-F41…BD-F44): 48 → 50 varyant, 371 → 373 kod.
test('bilgi tabanı: 347 ürün ve 50 varyant kodu analiz edildi; her ürünün ailesi ve kaynağı var', () => {
  assert.equal(taban.length, 347);
  assert.equal(taban.reduce((n, u) => n + u.varyantlar.length, 0), 50);
  for (const u of taban) {
    assert.ok(PROFIL[u.aile], `${u.kod}: aile tanımsız (${u.aile})`);
    assert.ok(u.kaynak.startsWith('/urun/'), `${u.kod}: kaynak sayfa yok`);
    assert.ok(u.gorsel, `${u.kod}: görsel yok`);
    assert.ok(u.es_anlamli.tr.length && u.es_anlamli.en.length, `${u.kod}: eş anlamlı ifade yok`);
  }
});

const URETICI = JSON.parse(fs.readFileSync(new URL('../api/_lib/bilgi/uretici.json', import.meta.url)));
const ureticiMetni = new Map(URETICI.kayitlar.map(r => [r.kaynak, [r.baslik, r.ozet, ...(r.secim || []).map(x => x.aciklama)].join(' ')]));
const ESKI = JSON.parse(fs.readFileSync(new URL('../api/_lib/bilgi/uretici-eski.json', import.meta.url)));
for (const r of ESKI.kayitlar) ureticiMetni.set(ESKI.url, (ureticiMetni.get(ESKI.url) || '') + ' ' + r.ham);
test('bilgi tabanı: her özelliğin kaynağı var; kaynakta olmayan özellik uydurulmuyor', () => {
  for (const u of taban) for (const [k, v] of Object.entries(u.ozellik)) {
    assert.ok(v.kaynak?.length && v.kaynak.every(s => s.alan), `${u.kod}.${k}: kaynak yok`);
    if (v.uretici) { // üretici kataloğundan: adres ve metin üretici sayfasında geçmeli
      for (const s of v.kaynak) assert.ok(s.url && (ureticiMetni.get(s.url) || '').replace(/\s+/g, ' ').includes(s.ham.replace(/\s+/g, ' ').slice(0, 25)), `${u.kod}.${k}: üretici kaynağı doğrulanamadı`);
      continue;
    }
    // kaynak metni ürün sayfasında (ad, açıklama, teknik tablo, kod) geçmeli
    const sayfa = [u.ad, u.aciklama, u.kod, ...u.teknik_tablo.map(s => `${s.k} ${s.v}`), ...u.varyantlar.map(x => x.kod)].join(' ');
    for (const s of v.kaynak) if (s.ham && s.alan !== 'Ürün kodu' && s.alan !== 'Ürün tipi') assert.ok(sayfa.includes(s.ham.trim().slice(0, 25)), `${u.kod}.${k}: "${s.ham}" kaynakta yok`);
  }
});

test('bilgi tabanı: aileye ait olmayan özellik yok (ör. vana kilidinde pim tipi)', () => {
  for (const u of taban) {
    if (u.aile !== 'salter') { assert.ok(!u.ozellik.pin, u.kod); assert.ok(!u.ozellik.salter_sinif, u.kod); }
    if (u.aile !== 'vana') assert.ok(!u.ozellik.vana_tipi, u.kod);
    if (u.aile !== 'asma') assert.ok(!u.ozellik.cene_malzeme, u.kod);
  }
});

test('bilgi tabanı: kritik bilinen değerler kaynakla aynı', () => {
  const oz = (kod, k) => T.byKod.get(kod).ozellik[k]?.deger;
  assert.deepEqual(oz('BD-D01', 'pin'), ['POS']); assert.deepEqual(oz('BD-D02', 'pin'), ['PIS']);
  assert.deepEqual(oz('BD-D04', 'pin'), ['POW']); assert.deepEqual(oz('BD-D03', 'pin'), ['TBLO']);
  assert.deepEqual(oz('BD-F01', 'vana_dn'), { min: 8, max: 50 }); assert.deepEqual(oz('BD-F01D', 'vana_dn'), { min: 50, max: 100 });
  assert.deepEqual(oz('BD-F21', 'vana_tipi'), ['kelebek']);
  assert.equal(oz('BD-G01-RED', 'kelepce_yukseklik').max, 38); assert.equal(oz('BD-G21-RED', 'kelepce_yukseklik').max, 76);
  assert.equal(oz('BD-G01-RED', 'kelepce_cap').max, 6); assert.deepEqual(oz('BD-G01-RED', 'renk'), ['kirmizi']);
  assert.ok(oz('BD-G01-RED', 'anahtar').includes('KD'));
  assert.ok(oz('BD-G11-RED', 'cene_malzeme').includes('naylon'));
  assert.equal(oz('BD-K02', 'cene_acikligi').max, 38); assert.equal(oz('BD-K01', 'cene_acikligi').max, 25);
  assert.equal(oz('BD-K42', 'iletken_degil'), true);
  assert.equal(oz('BD-D43', 'kablo_cap').max, 25); assert.deepEqual(oz('BD-D43', 'fis_tipi'), ['elektrik']);
  assert.equal(oz('BD-L01', 'kablo_uzunluk').max, 2.4); assert.equal(oz('BD-L01', 'kablo_cap').max, 3.5);
  assert.equal(oz('BD-X04', 'kapasite').max, 13);
  // varyant bazında
  const k = T.byKod.get('BD-K45/K46');
  assert.equal(k.varyantlar.find(v => v.kod === 'BD-K45').ozellik.kelepce_cap.deger.max, 3);
  assert.equal(k.varyantlar.find(v => v.kod === 'BD-K46').ozellik.kelepce_cap.deger.max, 6);
  assert.ok(!k.ozellik.kelepce_cap, 'varyanta göre değişen ölçü ana kayıtta tek değer olmamalı');
  const l = T.byKod.get('BD-L12');
  assert.equal(l.varyantlar.find(v => v.kod === 'BD-L12-2').ozellik.kablo_cap.deger.max, 5);
});

test('bilgi tabanı: eksik ve çelişkili bilgiler raporlanıyor (tahmin yapılmıyor)', () => {
  const eksik = taban.filter(u => u.eksik.length);
  assert.ok(eksik.length > 0 && eksik.length < taban.length);
  assert.ok(T.byKod.get('BD-D43').ozellik.boyut === undefined, 'D43 boyutu kaynakta yok; tahmin edilmemeli');
  assert.ok(T.byKod.get('BD-G11-RED').celiski.length, 'G11: adı "plastik çene", malzeme alanı "çelik kelepçe" — çelişki işaretlenmeli');
  // ürün sayfasında açıklanmayan varyant farkı üretici kataloğundan (kaynağı belirtilerek) doldurulur
  const d24w = T.byKod.get('BD-D24').varyantlar[0];
  assert.equal(d24w.kod, 'BD-D24W'); assert.match(d24w.not, /Without pedal/); assert.equal(d24w.not_kaynak, 'Üretici kataloğu');
});

// ---------------- 2) Bütün katalog: kod ve ad ile bulma ----------------
test('tüm 373 sipariş kodu (ürün + varyant) kendi koduyla birebir bulunur', () => {
  const hatali = AL.filter(a => { const r = urunOner({ model: a.kod }, taban); return !(r.adaylar[0]?.kod === a.kod && r.adaylar[0].kod_esles); }).map(a => a.kod);
  assert.equal(AL.length, 373);
  assert.deepEqual(hatali, []);
});

test('tüm ürünler kendi katalog adıyla arandığında hiçbir zaman elenmez; %90+ ilk 5 içinde', () => {
  let ilk5 = 0; const elenen = [];
  for (const a of AL) {
    const r = oner(a.urun.ad, a.varyant_notu || '');
    const i = r.adaylar.findIndex(x => x.kod === a.kod || x.aile_kodu === a.urun.kod || x.ad === a.urun.ad);
    if (i < 0) elenen.push(a.kod); else if (i < 5) ilk5++;
  }
  assert.deepEqual(elenen, []);
  assert.ok(ilk5 / AL.length >= 0.9, `ilk 5 oranı %${Math.round(100 * ilk5 / AL.length)}`);
});

// ---------------- 3) Müşteri ifadeleri (TR / EN) ----------------
const IFADELER = [
  // [ad, teknik, beklenen ilk aday (veya liste), açıklama]
  ['Pin out standard MCB lockout', '', 'BD-D01'], ['Pimleri dışa bakan otomat sigorta kilidi', '', 'BD-D01'], ['POS tip minyatür şalter kilidi', '', 'BD-D01'],
  ['Pin in standard breaker lockout', 'MCB', 'BD-D02'], ['Pimleri içe dönük mini şalter kilitleme aparatı', 'MCB', 'BD-D02'],
  ['Pin out wide MCB lock', '', 'BD-D04'], ['Geniş pimli minyatür şalter kilidi (POW)', '', 'BD-D04'], ['Tie bar MCB lockout', '', 'BD-D03'],
  ['Ball valve lockout', 'DN15 - DN50', ['BD-F01', 'BD-F05', 'BD-F05A', 'BD-F03N', 'BD-F38']],
  ['Küresel vana kilidi büyük boy', 'DN100 - DN150', ['BD-F02', 'BD-F07']],
  ['Butterfly valve lockout', 'handle width 40 mm', ['BD-F21', 'BD-F22']], ['Kelebek vana kilidi', 'sap genişliği 30 mm', ['BD-F21', 'BD-F22']],
  ['Steel shackle safety padlock 76 mm green', 'keyed different', 'BD-G24-GRN'], ['Naylon kelepçeli emniyet asma kilidi 38 mm sarı', '', 'BD-G12-YLW'],
  ['Emniyet asma kilidi çelik kelepçe 38 mm mavi', 'KA', 'BD-G03-BLUE'], ['Nylon shackle padlock 76 mm black', '', 'BD-G35-BLK'],
  ['Non-conductive hasp', '6 locks', ['BD-K41', 'BD-K42', 'BD-K43', 'BD-K44', 'BD-K45', 'BD-K46', 'BD-K46-1']],
  ['Dielektrik çoklayıcı', '6 mm kelepçe', 'BD-K46'], ['Çelik çoklandırıcı 38 mm çene', '', ['BD-K02', 'BD-K04', 'BD-K22', 'BD-K24', 'BD-K14', 'BD-K02-1']],
  ['Steel hasp 1.5 inch jaw', '38 mm', ['BD-K02', 'BD-K04', 'BD-K22', 'BD-K24', 'BD-K14', 'BD-K02-1', 'BD-K12']],
  ['Electrical plug lockout', 'cable up to 20 mm', ['BD-D42', 'BD-D43', 'BD-D41A', 'BD-D42A']], ['Büyük elektrik fişi kilitleme kutusu', 'kablo çapı 25 mm', 'BD-D43'],
  ['Pnömatik hızlı bağlantı kilidi', '', 'BD-Q01'], ['Cable lockout', '1.8 m cable, 4.8 mm', ['BD-L22', 'BD-L62']],
  ['Kablolu kilitleme cihazı', '3,5 mm x 2,4 m', 'BD-L01'], ['Grup kilitleme kutusu', '12+1 kilit', 'BD-X04'],
  ['Anahtar yönetim istasyonu', '80 kanca', 'BD-B64'], ['Acil stop butonu kilitleme kapağı', '', ['BD-D67', 'BD-D61', 'BD-D56', 'BD-PB01', 'BD-D60-1', 'BD-D67A']],
  ['Gaz tüpü kilitleme', '', ['BD-Q21', 'BD-Q21T', 'BD-CY01', 'BD-Q31']], ['İskele etiketi', '', ['BD-P31', 'BD-P32', 'BD-P33', 'BD-P34', 'BD-P35', 'BD-P36', 'BD-P37', 'BD-P38', 'BD-P39', 'BD-P40']],
];
test('müşteri ifadeleri (Türkçe ve İngilizce) doğru ürüne gider', () => {
  const hata = [];
  for (const [ad, teknik, bek] of IFADELER) {
    const r = oner(ad, teknik);
    const ok = Array.isArray(bek) ? bek.includes(ilk(r)) : ilk(r) === bek;
    if (!ok) hata.push(`"${ad} | ${teknik}" → ${ilk(r)} (beklenen ${bek})`);
  }
  assert.deepEqual(hata, []);
});

// ---------------- 4) Hatalı eşleşmenin önlenmesi (eleme) ----------------
test('POS ve PIS birbirinin yerine önerilmez; POW / TBLO da elenir', () => {
  const pos = oner('Minyatür şalter kilidi pimleri dışa dönük (POS)', 'MCB');
  assert.equal(ilk(pos), 'BD-D01');
  for (const k of ['BD-D02', 'BD-D03', 'BD-D04']) assert.ok(elendi(pos, k), `${k} POS talebinde aday olmamalı`);
  const pis = oner('Minyatür şalter kilidi pimleri içe dönük (PIS)', 'MCB');
  assert.equal(ilk(pis), 'BD-D02');
  for (const k of ['BD-D01', 'BD-D03', 'BD-D04']) assert.ok(elendi(pis, k), `${k} PIS talebinde aday olmamalı`);
});

test('küresel vana talebine şalter kilidi ya da kelebek vana kilidi önerilmez', () => {
  const r = oner('Küresel vana kilidi', '1/2" - 2"');
  assert.ok(r.adaylar.every(a => T.byKod.get(a.aile_kodu).aile === 'vana'), 'yalnız vana kilitleri');
  for (const k of ['BD-F21', 'BD-F22', 'BD-BVL31', 'BD-D01', 'BD-D24']) assert.ok(elendi(r, k), k);
  for (const k of ['BD-F01D', 'BD-F02', 'BD-F07']) assert.ok(elendi(r, k), `${k}: çap aralığı uymuyor`);
});

test('elektrik fiş kilidi talebine devre kesici kilidi önerilmez', () => {
  const r = oner('Elektrik fiş kilidi', 'kablo çapı 20 mm');
  assert.ok(r.adaylar.every(a => T.byKod.get(a.aile_kodu).aile === 'fis'));
  for (const k of ['BD-D62', 'BD-D63', 'BD-Q01', 'BD-Q11']) assert.ok(elendi(r, k), `${k} farklı fiş/bağlantı tipi`);
  for (const k of ['BD-D41']) assert.ok(elendi(r, k), `${k}: kablo çapı 13 mm < 20 mm`);
});

test('iletken olmayan çoklandırıcı talebinde metal çoklandırıcılar elenir', () => {
  const r = oner('Dielektrik (iletken olmayan) çoklandırıcı', '');
  for (const a of r.adaylar) { const u = T.byKod.get(a.aile_kodu); assert.ok(u.ozellik.iletken_degil || !(u.ozellik.malzeme?.deger || []).some(m => ['celik', 'aluminyum', 'paslanmaz'].includes(m)), a.kod); }
  for (const k of ['BD-K01', 'BD-K02', 'BD-K12', 'BD-K33', 'BD-K71']) assert.ok(elendi(r, k), k);
});

test('kelepçe ölçüsü: 6 mm istenen çoklandırıcıda 3 mm varyant (BD-K45) elenir, 6 mm varyant (BD-K46) önerilir', () => {
  const r = oner('Dielektrik Çoklayıcı (Hasp)', 'LSP-DEH-Y6 (4 Kilit Kapasiteli, 6 mm Kelepçe)');
  assert.ok(listede(r, 'BD-K46')); assert.ok(elendi(r, 'BD-K45'));
  assert.ok(r.elenen.some(e => e.kod === 'BD-K45' && /3 mm/.test(e.neden)), 'eleme gerekçesi gösterilmeli');
});

test('asma kilit: kelepçe yüksekliği ve kilit kolu malzemesi farklıysa elenir; renk farkı muadil kalır', () => {
  const r = oner('Emniyet asma kilidi naylon kelepçe 38 mm', 'kırmızı');
  for (const k of ['BD-G21-RED', 'BD-G31-RED', 'BD-G01-RED']) assert.ok(elendi(r, k), `${k}: 76 mm ya da çelik kelepçe`);
  assert.equal(ilk(r), 'BD-G11-RED');
  const sari = r.adaylar.find(a => a.kod === 'BD-G12-YLW');
  assert.ok(sari && sari.durum !== 'tam' && sari.farkli.some(f => f.ozellik === 'renk'), 'renk farkı açıkça gösterilmeli');
});

test('vana çapı: DN100 talebinde DN8–DN50 vana kilitleri elenir', () => {
  const r = oner('Küresel vana kilidi', 'DN100');
  for (const k of ['BD-F01', 'BD-F05', 'BD-F05A']) assert.ok(elendi(r, k), k);
  assert.ok(['BD-F01D', 'BD-F02', 'BD-F07', 'BD-F08', 'BD-F09', 'BD-F10'].includes(ilk(r)) || r.adaylar[0].ozellik === undefined);
});

test('MCB talebinde buton kapakları ve duvar anahtarı kilitleri elenir', () => {
  const r = oner('MCB şalter kilidi', 'minyatür devre kesici');
  for (const k of ['BD-D51', 'BD-D52', 'BD-D67', 'BD-D23']) assert.ok(elendi(r, k), k);
});

test('ortak genel kelimeler uyumluluk sayılmaz: "kilitleme ekipmanı" tek başına tam uyumlu aday üretmez', () => {
  const r = oner('Kilitleme ekipmanı', '');
  assert.ok(r.durum !== 'tam');
  assert.ok(r.adaylar.every(a => a.guven <= 35));
});

test('güven yüzdesi doğrulanan özellik oranına dayanır, kelime sayısına değil', () => {
  const r = oner('Mini Şalter Kilitleme Aparatı (Pimleri Dışa Dönük / POS)', 'MCB / Minyatür Şalter Tipi');
  const a = r.adaylar[0];
  assert.equal(a.dogrulanan, 2); assert.equal(a.talep_ozellik_sayisi, 2);
  assert.ok(a.eslesen.every(x => x.kaynak), 'her doğrulama kaynak alanını göstermeli');
});

// ---------------- 5) Talep metninden özellik ayrıştırma ----------------
test('ölçü, adet, kapasite ve model kodu birbirinden ayrılır', () => {
  const t1 = ozellikCikar('EKED (LOTO) Asma Kilit 38 mm Kelepçeli, Kırmızı Gövde Anahtar tipi: KD', { kaynak: 'talep', aile: 'asma' });
  assert.equal(t1.kelepce_yukseklik.deger.max, 38); assert.ok(!t1.kapasite, '38 mm adet ya da kapasite değildir');
  assert.deepEqual(t1.anahtar.deger, ['KD']); assert.deepEqual(t1.renk.deger, ['kirmizi']);
  const t2 = ozellikCikar('LSP-SRPL-OM (85 x 50 x 59 mm)', { kaynak: 'talep', aile: 'fis' });
  assert.deepEqual(t2.boyut.deger, [85, 50, 59]);
  const t3 = ozellikCikar('LSP-DEH-Y6 (4 Kilit Kapasiteli, 6 mm Kelepçe)', { kaynak: 'talep', aile: 'hasp' });
  assert.equal(t3.kapasite.deger.max, 4); assert.equal(t3.kelepce_cap.deger.max, 6);
  const t4 = ozellikCikar('1/2" – 2" arası boru çaplarına uygun', { kaynak: 'talep', aile: 'vana' });
  assert.deepEqual([t4.vana_dn.deger.min, t4.vana_dn.deger.max], [15, 50]);
  assert.deepEqual(kodlariAyikla('MCB / Minyatür Şalter Tipi 2 Adet'), { ic: [], dis: [] }, 'TIPI2 gibi yapay kod üretilmez');
  assert.deepEqual(kodlariAyikla('LSP-DEH-Y6 (4 Kilit Kapasiteli, 6 mm Kelepçe)').dis, ['LSP-DEH-Y6']);
  assert.deepEqual(kodlariAyikla('CB-UNI-HT (MCB ve MCBB uyumlu)').dis, ['CB-UNI-HT']);
  assert.deepEqual(kodlariAyikla('85 x 50 x 59 mm').dis, []);
  assert.deepEqual(kodlariAyikla('BD-G01-RED ve DN50').ic, ['BD-G01-RED']);
});

test('ürün tipi tespiti bileşik ifadelerde ana ürünü seçer', () => {
  assert.equal(aileTespit('Fiş kilitleme kutusu').aile, 'fis');
  assert.equal(aileTespit('Grup kilitleme kutusu').aile, 'kutu');
  assert.equal(aileTespit('Kablolu emniyet asma kilidi').aile, 'asma');
  assert.equal(aileTespit('Asma kilit istasyonu 20 kilit').aile, 'istasyon');
  assert.equal(aileTespit('Elektriksel LOTO seti 13 parça').aile, 'set');
  assert.equal(aileTespit('Dielektrik Çoklayıcı (Hasp)').aile, 'hasp');
  assert.equal(aileTespit('Universal Şalter Kilidi').aile, 'salter');
});

// ---------------- 6) Hisar kabul örneği (motor düzeyi) ----------------
test('Hisar örneği: ilk iki kalemde POS/PIS ilk sırada; beklenen modeller aday ya da gerekçeli eleme', () => {
  const R = [
    ['Mini Şalter Kilitleme Aparatı (Pimleri Dışa Dönük / POS)', 'MCB / Minyatür Şalter Tipi', 'BD-D01'],
    ['Mini Şalter Kilitleme Aparatı (Pimleri İçe Dönük / PIS)', 'MCB / Minyatür Şalter Tipi', 'BD-D02'],
    ['Küresel Vana Kilidi (Küçük Boy)', '1/2" – 2" arası boru çaplarına uygun', 'BD-F01'],
    ['Universal Şalter Kilidi (El ile sıkıştırmalı)', 'CB-UNI-HT (MCB ve MCBB uyumlu)', 'BD-D24W'],
    ['Elektrik Fiş Kilidi', 'LSP-SRPL-OM (85 x 50 x 59 mm)', 'BD-D43'],
    ['Dielektrik Çoklayıcı (Hasp)', 'LSP-DEH-Y6 (4 Kilit Kapasiteli, 6 mm Kelepçe)', 'BD-K45'],
    ['EKED (LOTO) Asma Kilit', '38 mm Kelepçeli, Kırmızı Gövde Anahtar tipi: KD (Her kilidin anahtarı farklı)', 'BD-G01-RED'],
  ];
  const r = R.map(([a, t]) => oner(a, t));
  assert.equal(ilk(r[0]), 'BD-D01'); assert.equal(ilk(r[1]), 'BD-D02'); assert.equal(ilk(r[2]), 'BD-F01'); assert.equal(ilk(r[6]), 'BD-G01-RED');
  assert.ok(listede(r[3], 'BD-D24W'), 'D24W aday listesinde');
  assert.ok(r[3].adaylar.find(a => a.kod === 'BD-D24W').eksik.some(x => x.ozellik === 'salter_sinif'), 'D24W için MCCB uyumu kaynakta yok uyarısı');
  assert.ok(listede(r[4], 'BD-D43')); assert.ok(r[4].adaylar.find(a => a.kod === 'BD-D43').eksik.some(x => x.ozellik === 'boyut'), 'D43 ölçüsü kaynakta yok uyarısı');
  assert.ok(listede(r[5], 'BD-K46') && r[5].elenen.some(e => e.kod === 'BD-K45'), 'K45 3 mm → elenir; K46 6 mm önerilir');
  assert.ok(r[6].uyarilar.some(u => /Kilit kolu/.test(u)), 'Talepte kilit kolu malzemesi yok uyarısı');
});
