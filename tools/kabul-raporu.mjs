// Katalog geneli eşleştirme kabul raporu: node tools/kabul-raporu.mjs [--json]
import { otomatikTaban } from '../api/_lib/bilgi/tabani.js';
import { kabulOlc } from '../api/_lib/bilgi/kabul.js';
const t0 = Date.now();
const s = kabulOlc(otomatikTaban().urunler);
const yuz = (a, b) => (b ? `${(100 * a / b).toFixed(1)}%` : '—');
if (process.argv.includes('--json')) { console.log(JSON.stringify(s, null, 1)); process.exit(0); }
console.log(`Sipariş kodu: ${s.toplam}  (süre ${((Date.now() - t0) / 1000).toFixed(1)} sn)`);
console.log(`Tam kodla ilk sırada: ${s.kod}/${s.toplam} (${yuz(s.kod, s.toplam)}) · küçük harf / boşluklu kod: ${s.kodKucuk}/${s.toplam}`);
console.log(`Katalog adıyla: ilk sırada ${s.ad.ilk}/${s.toplam} (${yuz(s.ad.ilk, s.toplam)}), ilk 5'te ${s.ad.ilk5}/${s.toplam}`);
console.log(`Türkçe özellik ifadesi: ilk 5'te ${s.tr.ilk5}/${s.tr.n} (${yuz(s.tr.ilk5, s.tr.n)})`);
console.log(`İngilizce özellik ifadesi: ilk 5'te ${s.en.ilk5}/${s.en.n} (${yuz(s.en.ilk5, s.en.n)})`);
console.log(`Ürün elenmeden en iyi aday kümesinde (TR+EN): ${s.kume.icinde}/${s.kume.n} (${yuz(s.kume.icinde, s.kume.n)})`);
console.log(`Yazım hatalı ifade: ilk 5'te ${s.yazim.ilk5}/${s.yazim.n} (${yuz(s.yazim.ilk5, s.yazim.n)})`);
console.log(`Teknik olarak farklı ikiz talepte elenen / teyit gerekir: ${s.ikiz.elendi}/${s.ikiz.n} (${yuz(s.ikiz.elendi, s.ikiz.n)})`);
const kh = s.hatalar.filter(h => h.startsWith('küme')); if (kh.length) { console.log('Küme dışı:'); for (const h of kh) console.log('  ' + h); }
if (s.ikiz.sizan.length) { console.log('Sızan ikizler:'); for (const x of s.ikiz.sizan) console.log(`  ${x.kod} [${x.neden}] → ${x.durum} | ${x.ifade}`); }
for (const d of ['tr', 'en']) if (s[d].bulunamadi.length) { console.log(`Bulunamayan (${d}):`); for (const x of s[d].bulunamadi.slice(0, 60)) console.log(`  ${x.kod} sıra=${x.sira} aday=${x.aday_sayisi}${x.elendi ? ' ELENDİ: ' + x.elendi : ''} | ${x.ifade}`); }
