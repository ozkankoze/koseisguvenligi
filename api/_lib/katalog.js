// Katalog: yayındaki ürün sayfalarından (urun/*/index.html) çalışma anında üretilir (katalog-uret.js).
// Siteye yeni ürün/varyant sayfası eklenip dağıtıldığında panel kataloğu kendiliğinden güncellenir.
import { fileURLToPath } from 'node:url';
import { katalogUret } from './katalog-uret.js';

export const KOK = fileURLToPath(new URL('../../', import.meta.url));
let cache = null;
export const kodAnahtar = s => String(s || '').toUpperCase()
  .replace(/[İ]/g, 'I').replace(/[‐‑‒–—―]/g, '-').replace(/[^A-Z0-9]/g, '');

export function katalog() {
  if (cache) return cache;
  const data = katalogUret(KOK);
  if (data.count < 1) throw new Error('Katalog boş: ürün sayfaları bulunamadı');
  const byKey = new Map();
  for (const it of data.items) byKey.set(kodAnahtar(it.code), { item: it, code: it.code, variant: false });
  for (const it of data.items) {
    for (const v of it.variants) {
      const k = kodAnahtar(v);
      if (!byKey.has(k)) byKey.set(k, { item: it, code: v, variant: true });
    }
  }
  cache = { items: data.items, byKey, version: data.version, count: data.count };
  return cache;
}

// Kod (veya varyant kodu) ile ürün: { item, code, variant } | null
export function kodBul(code) {
  return katalog().byKey.get(kodAnahtar(code)) || null;
}

export const gorselYolu = f => f ? (f.variant && f.item.variantImgs?.[f.code]) || f.item.img : '';

// Teklife yazılacak sabit kopya (snapshot)
export function urunKopyasi(code) {
  const f = kodBul(code);
  if (!f) return null;
  const it = f.item;
  return {
    product_code: f.code,
    catalog_code: it.code,
    product_name: it.name,
    image: gorselYolu(f),
    category: it.cat,
    specs: it.specs.filter(s => s.k !== 'Kullanım').slice(0, 8),
  };
}

// Panel arama listesi için sade katalog
export function katalogListesi() {
  const k = katalog();
  return {
    version: k.version, count: k.count,
    items: k.items.map(i => ({ code: i.code, name: i.name, img: i.img, cat: i.cat, type: i.type, specs: i.specs, variants: i.variants, variantImgs: i.variantImgs, url: i.url })),
  };
}

export function _sifirla() { cache = null; }
