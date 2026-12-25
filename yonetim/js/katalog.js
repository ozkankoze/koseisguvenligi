// Tarayıcı tarafı katalog: mevcut 347 ürün + varyant kodları (yonetim/data/katalog.json)
import { norm } from './ui.js';

let yuk = null;
export function katalogYukle() {
  if (!yuk) {
    yuk = fetch('/yonetim/data/katalog.json', { credentials: 'same-origin' }).then(r => r.json()).then(d => {
      const list = [];
      for (const it of d.items) {
        const base = { item: it, img: it.img, name: it.name, cat: it.cat };
        list.push({ ...base, code: it.code, variant: false });
        for (const v of it.variants) list.push({ ...base, code: v, variant: true });
      }
      for (const e of list) {
        e._k = norm(e.code).replace(/[^a-z0-9]/g, '');
        e._t = norm(`${e.code} ${e.name} ${e.cat} ${e.item.type}`);
      }
      const byKey = new Map(list.map(e => [e._k, e]));
      return { items: d.items, list, byKey };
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
