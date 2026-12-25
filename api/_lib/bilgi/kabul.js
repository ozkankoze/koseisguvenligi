// Katalog geneli kabul testi: her sipariş kodu için doğal müşteri ifadeleri üretir (TR / EN, kodla, adla, özelliklerle,
// yazım hatalı), motorun doğru ürünü bulduğunu ve teknik olarak farklı "ikiz" taleplerde ürünü elediğini ölçer.
// Hem otomatik testte (test/kabul.test.js) hem rapor aracında (tools/kabul-raporu.mjs) kullanılır.
import { adaylar } from './tabani.js';
import { urunOner } from './motor.js';
import { OZELLIKLER } from './ozellik.js';

const TR_AD = { asma: 'emniyet asma kilidi', salter: 'şalter kilidi', vana: 'vana kilidi', hasp: 'çoklandırıcı', fis: 'fiş kilidi', kablo: 'kablolu kilitleme cihazı', istasyon: 'kilit istasyonu', set: 'LOTO seti', kutu: 'grup kilitleme kutusu', etiket: 'uyarı etiketi' };
const EN_AD = { asma: 'safety padlock', salter: 'circuit breaker lockout', vana: 'valve lockout', hasp: 'lockout hasp', fis: 'plug lockout', kablo: 'cable lockout', istasyon: 'lockout station', set: 'lockout kit', kutu: 'group lock box', etiket: 'warning tag' };
const RENK_TR = { kirmizi: 'kırmızı', sari: 'sarı', mavi: 'mavi', yesil: 'yeşil', siyah: 'siyah', beyaz: 'beyaz', turuncu: 'turuncu', mor: 'mor', seffaf: 'şeffaf' };
const RENK_EN = { kirmizi: 'red', sari: 'yellow', mavi: 'blue', yesil: 'green', siyah: 'black', beyaz: 'white', turuncu: 'orange', mor: 'purple', seffaf: 'transparent' };
const PIN_TR = { POS: 'pimleri dışa dönük (POS)', PIS: 'pimleri içe dönük (PIS)', POW: 'geniş pimli (POW)', TBLO: 'bağlantı çubuklu (TBLO)' };
const PIN_EN = { POS: 'pin out standard', PIS: 'pin in standard', POW: 'pin out wide', TBLO: 'tie bar' };
const VANA_TR = { kuresel: 'küresel', kelebek: 'kelebek', surgulu: 'sürgülü', flans: 'flanş', universal: 'universal' };
const VANA_EN = { kuresel: 'ball', kelebek: 'butterfly', surgulu: 'gate', flans: 'flange', universal: 'universal' };
const CENE_TR = { celik: 'çelik kelepçeli', paslanmaz: 'paslanmaz çelik kelepçeli', naylon: 'naylon kelepçeli', kablo: 'kablolu', aluminyum: 'alüminyum kelepçeli' };
const CENE_EN = { celik: 'steel shackle', paslanmaz: 'stainless steel shackle', naylon: 'nylon shackle', kablo: 'cable shackle', aluminyum: 'aluminum shackle' };
const say = v => String(v).replace('.', ',');
const tek = v => (Array.isArray(v) && v.length === 1 ? v[0] : null);
const etiket = (k, v) => (OZELLIKLER[k].liste.find(x => x[0] === v)?.[1] || v).toLocaleLowerCase('tr');

// Ürün özelliklerinden doğal talep ifadesi (yalnızca tek değerli, ayırt edici bilgiler)
export function ifadeUret(a, dil = 'tr') {
  const o = a.ozellik, aile = a.urun.aile, p = [];
  const g = k => o[k]?.deger;
  const tr = dil === 'tr';
  if (aile === 'salter') { const pin = tek(g('pin')); if (pin) p.push(tr ? PIN_TR[pin] : PIN_EN[pin]); const s = tek(g('salter_sinif')); if (s) p.push(['mcb', 'mccb'].includes(s) ? s.toUpperCase() : (tr ? etiket('salter_sinif', s) : s)); }
  if (aile === 'vana') { const t = tek(g('vana_tipi')); if (t) p.unshift(tr ? VANA_TR[t] : VANA_EN[t]); const d = g('vana_dn'); if (d?.max) p.push(d.min ? `DN${d.min}-DN${d.max}` : `DN${d.max}`); }
  if (aile === 'asma') { const c = tek(g('cene_malzeme')); if (c) p.push(tr ? CENE_TR[c] : CENE_EN[c]); const h = g('kelepce_yukseklik'); if (h?.max) p.push(`${say(h.max)} mm`); }
  if (aile === 'hasp') { if (g('iletken_degil')) p.push(tr ? 'iletken olmayan' : 'non-conductive'); const k = g('kapasite'); if (k?.max) p.push(tr ? `${k.max} kilit kapasiteli` : `${k.max} padlocks`); const j = g('cene_acikligi'); if (j?.max) p.push(tr ? `${say(j.max)} mm çene` : `${j.max} mm jaw`); const kc = g('kelepce_cap'); if (kc?.max) p.push(tr ? `${say(kc.max)} mm kelepçe` : `${kc.max} mm shackle`); }
  if (aile === 'fis') { const c = g('kablo_cap'); if (c?.max) p.push(tr ? `kablo çapı ${say(c.max)} mm` : `cable diameter ${c.max} mm`); const t = tek(g('fis_tipi')); if (t && t !== 'elektrik') p.unshift(tr ? etiket('fis_tipi', t) : ({ pnomatik: 'pneumatic', tup: 'gas cylinder', kablo: 'power cable', varil: 'drum', priz: 'socket', hortum: 'hose' }[t] || t)); }
  if (aile === 'kablo') { const c = g('kablo_cap'), u = g('kablo_uzunluk'); if (c?.max && u?.max) p.push(tr ? `${say(c.max)} mm x ${say(u.max)} m kablo` : `${c.max} mm x ${u.max} m cable`); }
  if (aile === 'kutu' || aile === 'istasyon') { const k = g('kapasite'); if (k?.max) p.push(tr ? `${k.max} kilit kapasiteli` : `${k.max} padlocks`); }
  const r = tek(g('renk')); if (r) p.push(tr ? RENK_TR[r] : RENK_EN[r]);
  const ad = tr ? TR_AD[aile] : EN_AD[aile];
  return { ad: aile === 'vana' && p.length && VANA_TR[tek(g('vana_tipi'))] ? `${p.shift()} ${ad}` : ad, teknik: p.join(', '), ozellik_sayisi: p.length };
}

// Teknik olarak farklı "ikiz" talep: kritik bir özelliği değiştirir; ürün elenmeli
export function ikizUret(a) {
  const o = a.ozellik, aile = a.urun.aile, g = k => o[k]?.deger;
  const pin = tek(g('pin'));
  if (aile === 'salter' && pin) { const diger = { POS: 'PIS', PIS: 'POS', POW: 'PIS', TBLO: 'POS' }[pin]; return { ad: 'minyatür şalter kilidi', teknik: PIN_TR[diger], neden: `pim ${pin} → ${diger}` }; }
  const vt = tek(g('vana_tipi'));
  if (aile === 'vana' && (vt === 'kuresel' || vt === 'kelebek')) { const d = vt === 'kuresel' ? 'kelebek' : 'küresel'; return { ad: `${d} vana kilidi`, teknik: '', neden: `vana ${vt} → ${d}` }; }
  if (aile === 'vana' && g('vana_dn')?.max && g('vana_dn').max <= 60) return { ad: `${vt ? VANA_TR[vt] + ' ' : ''}vana kilidi`, teknik: 'DN250-DN300', neden: 'vana çapı DN250–300' };
  const h = g('kelepce_yukseklik')?.max;
  if (aile === 'asma' && h) { const d = h <= 40 ? 76 : 25; return { ad: 'emniyet asma kilidi', teknik: `${d} mm kelepçe`, neden: `kelepçe ${h} → ${d} mm` }; }
  const c = tek(g('cene_malzeme'));
  if (aile === 'asma' && (c === 'celik' || c === 'naylon')) { const d = c === 'celik' ? 'naylon' : 'çelik'; return { ad: 'emniyet asma kilidi', teknik: `${d} kelepçe`, neden: `kilit kolu ${c} → ${d}` }; }
  if (aile === 'hasp' && !g('iletken_degil') && (g('malzeme')?.deger || g('malzeme') || []).some?.(m => ['celik', 'aluminyum', 'paslanmaz'].includes(m))) return { ad: 'iletken olmayan çoklandırıcı', teknik: '', neden: 'metal → iletken olmayan' };
  const k = g('kapasite')?.max;
  if ((aile === 'hasp' || aile === 'kutu' || aile === 'istasyon') && k && k < 60) return { ad: TR_AD[aile], teknik: `${k * 3 + 10} kilit kapasiteli`, neden: `kapasite ${k} → ${k * 3 + 10}` };
  const kc = g('kablo_cap')?.max;
  if (aile === 'fis' && kc && kc < 80) return { ad: 'elektrik fişi kilidi', teknik: `kablo çapı ${kc * 2 + 20} mm`, neden: `kablo çapı ${kc} → ${kc * 2 + 20} mm` };
  return null;
}

// Tüm katalog üzerinde ölçüm
export function kabulOlc(taban) {
  const al = adaylar(taban);
  const sonuc = { toplam: al.length, kod: 0, kodKucuk: 0, ad: { ilk: 0, ilk5: 0 }, tr: { n: 0, ilk5: 0, bulunamadi: [] }, en: { n: 0, ilk5: 0, bulunamadi: [] },
    yazim: { n: 0, ilk5: 0 }, kume: { n: 0, icinde: 0 }, ikiz: { n: 0, elendi: 0, sizan: [] }, hatalar: [] };
  const bulundu = (r, a) => {
    const i = r.adaylar.findIndex(x => x.kod === a.kod || x.aile_kodu === a.urun.kod);
    if (i > -1 && i < 5) return true;
    return (r.esdeger || []).includes(a.kod);
  };
  const bozuk = s => s.replace(/(kilidi|kilit)/, 'klit').replace(/çoklandırıcı/, 'çoklandırcı').replace(/emniyet/, 'emnyet');
  for (const a of al) {
    const rk = urunOner({ model: a.kod }, taban, { limit: 3 });
    if (rk.adaylar[0]?.kod === a.kod && rk.adaylar[0].kod_esles) sonuc.kod++; else sonuc.hatalar.push(`kod ${a.kod}`);
    const rk2 = urunOner({ model: a.kod.toLowerCase().replace('bd-', 'bd ') }, taban, { limit: 3 });
    if (rk2.adaylar[0]?.kod === a.kod) sonuc.kodKucuk++; else sonuc.hatalar.push(`kodKucuk ${a.kod} → ${rk2.adaylar[0]?.kod}`);
    const ra = urunOner({ ad: a.urun.ad, teknik: a.varyant_notu || '' }, taban, { limit: 400 });
    const ia = ra.adaylar.findIndex(x => x.kod === a.kod || x.aile_kodu === a.urun.kod);
    if (ia === 0 || (ia > -1 && (ra.esdeger || []).includes(ra.adaylar[0].kod) && ra.adaylar[0].ad === a.urun.ad)) sonuc.ad.ilk++;
    if (ia > -1 && ia < 5) sonuc.ad.ilk5++;
    for (const dil of ['tr', 'en']) {
      const f = ifadeUret(a, dil);
      if (f.ozellik_sayisi < 1) continue;
      sonuc[dil].n++;
      const r = urunOner({ ad: f.ad, teknik: f.teknik }, taban, { limit: 400 });
      const kumeKontrol = () => {
      // uygun aday kümesi: ürün elenmedi ve en iyi durumdaki adaylarla aynı durumda (talep ürünü ayırt etmeye yetmiyorsa bile)
      sonuc.kume.n++;
      { const x = r.adaylar.find(c => c.kod === a.kod || c.aile_kodu === a.urun.kod); if (x && x.durum === r.adaylar[0].durum) sonuc.kume.icinde++; else sonuc.hatalar.push(`küme ${dil} ${a.kod}: ${f.ad} | ${f.teknik} → ${x ? x.durum + ' (ilk: ' + r.adaylar[0].durum + ')' : 'listede yok'}`); }
      };
      kumeKontrol();
      if (bulundu(r, a)) sonuc[dil].ilk5++;
      else {
        // ürün aday listesinde mi, elendi mi?
        const el = r.elenen.find(e => e.kod === a.kod);
        const i = r.adaylar.findIndex(x => x.kod === a.kod || x.aile_kodu === a.urun.kod);
        sonuc[dil].bulunamadi.push({ kod: a.kod, ifade: `${f.ad} | ${f.teknik}`, sira: i, elendi: el?.neden || null, aday_sayisi: r.aday_sayisi });
      }
      if (dil === 'tr') {
        sonuc.yazim.n++;
        const ry = urunOner({ ad: bozuk(f.ad), teknik: f.teknik }, taban, { limit: 400 });
        if (bulundu(ry, a)) sonuc.yazim.ilk5++;
      }
    }
    const ik = ikizUret(a);
    if (ik) {
      sonuc.ikiz.n++;
      const r = urunOner({ ad: ik.ad, teknik: ik.teknik }, taban, { limit: 400 });
      const listede = r.adaylar.find(x => x.kod === a.kod);
      if (!listede || listede.durum === 'eksik') sonuc.ikiz.elendi++;
      else sonuc.ikiz.sizan.push({ kod: a.kod, neden: ik.neden, durum: listede.durum, ifade: `${ik.ad} | ${ik.teknik}` });
    }
  }
  return sonuc;
}
