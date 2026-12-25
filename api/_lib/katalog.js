// Mevcut 347 ürünlük katalog (tools/yonetim_katalog.py ile ürün sayfalarından üretilir).
import fs from 'node:fs';

let cache = null;
export const kodAnahtar = s => String(s || '').toUpperCase()
  .replace(/[İ]/g, 'I').replace(/[‐‑‒–—―]/g, '-').replace(/[^A-Z0-9]/g, '');

export function katalog() {
  if (cache) return cache;
  const file = new URL('../../yonetim/data/katalog.json', import.meta.url);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const byKey = new Map();
  for (const it of data.items) {
    byKey.set(kodAnahtar(it.code), { item: it, code: it.code, variant: false });
  }
  for (const it of data.items) {
    for (const v of it.variants) {
      const k = kodAnahtar(v);
      if (!byKey.has(k)) byKey.set(k, { item: it, code: v, variant: true });
    }
  }
  cache = { items: data.items, byKey };
  return cache;
}

// Kod (veya varyant kodu) ile ürün: { item, code, variant } | null
export function kodBul(code) {
  return katalog().byKey.get(kodAnahtar(code)) || null;
}

// Teklife yazılacak sabit kopya (snapshot)
export function urunKopyasi(code) {
  const f = kodBul(code);
  if (!f) return null;
  const it = f.item;
  return {
    product_code: f.code,
    catalog_code: it.code,
    product_name: it.name,
    image: it.img,
    category: it.cat,
    specs: it.specs.filter(s => s.k !== 'Kullanım').slice(0, 8),
  };
}

export function _sifirla() { cache = null; }
