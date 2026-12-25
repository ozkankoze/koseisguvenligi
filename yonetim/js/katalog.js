// Tarayıcı tarafı katalog: sunucu, yayındaki ürün sayfalarından üretir (otomatik senkron).
import { api, norm } from './ui.js';

let yuk = null;
export function katalogYukle() {
  if (!yuk) {
    yuk = api('katalog').then(d => {
      const list = [];
      for (const it of d.items) {
        const base = { item: it, name: it.name, cat: it.cat };
        list.push({ ...base, code: it.code, img: it.img, variant: false });
        for (const v of it.variants) list.push({ ...base, code: v, img: it.variantImgs?.[v] || it.img, variant: true });
      }
      for (const e of list) {
        e._k = norm(e.code).replace(/[^a-z0-9]/g, '');
        e._t = norm(`${e.code} ${e.name} ${e.cat} ${e.item.type}`);
      }
      const byKey = new Map(list.map(e => [e._k, e]));
      // Görsel seçici için tekil görsel listesi
      const gorseller = [];
      const gor = new Set();
      for (const e of list) if (e.img && !gor.has(e.img)) { gor.add(e.img); gorseller.push({ img: e.img, code: e.code, name: e.name, _t: e._t }); }
      return { items: d.items, list, byKey, gorseller, version: d.version };
    }).catch(e => { yuk = null; throw e; });
  }
  return yuk;
}

export function katalogAra(kat, q, limit = 12) {
  const n = norm(q).trim();
  if (!n) return [];
  const k = n.replace(/[^a-z0-9]/g, '');
  const toks = n.split(/\s+/).filter(Boolean);
  const out = [];
  for (const e of kat.list) {
    let s = 0;
    if (k && e._k === k) s = 1000;
    else if (k && e._k === 'bd' + k) s = 900;
    else if (k.length >= 2 && (e._k.startsWith(k) || e._k.startsWith('bd' + k))) s = 600 - e._k.length;
    else if (toks.every(t => e._t.includes(t))) s = 200 - e.name.length / 10;
    else continue;
    if (e.variant) s -= 1;
    out.push([s, e]);
  }
  return out.sort((a, b) => b[0] - a[0]).slice(0, limit).map(x => x[1]);
}

export const kodBul = (kat, code) => kat.byKey.get(norm(code).replace(/[^a-z0-9]/g, '')) || null;
