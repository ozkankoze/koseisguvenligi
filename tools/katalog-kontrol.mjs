// Ürün sayfalarından katalog okunabiliyor mu? (Panel bunu çalışma anında otomatik yapar; bu yalnızca kontrol içindir.)
import { katalogUret } from '../api/_lib/katalog-uret.js';
const k = katalogUret(new URL('../', import.meta.url).pathname);
const v = k.items.reduce((n, i) => n + i.variants.length, 0);
const vi = k.items.reduce((n, i) => n + Object.keys(i.variantImgs).length, 0);
const eksik = k.items.filter(i => !i.img || !i.name).map(i => i.code);
console.log(`${k.count} ürün, ${v} varyant kodu, ${vi} varyanta özel görsel, sürüm ${k.version}`);
if (eksik.length) { console.error('Görseli veya adı okunamayan ürünler:', eksik.join(', ')); process.exit(1); }
