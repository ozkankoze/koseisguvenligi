// Katalog senkronu: ürün kataloğu, yayındaki ürün sayfalarından (urun/<slug>/index.html) okunur.
// Panel ve API her açılışta bu sayfaları okuduğu için siteye yeni ürün veya varyant eklendiğinde
// ayrıca bir komut çalıştırmak gerekmez; bir sonraki dağıtımla katalog kendiliğinden güncellenir.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const CODE_RE = /\bBD-[A-Z0-9][A-Z0-9-]*[A-Z0-9]\b/g;
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', '#39': "'" };

function unescape(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENT[e.toLowerCase()] ?? m;
  });
}
function txt(s) {
  s = String(s || '').replace(/<span class="note">[\s\S]*?<\/span>/g, '').replace(/<[^>]+>/g, '');
  return unescape(s).replace(/\s+/g, ' ').trim();
}

const kodDosyaAdi = c => c.toLowerCase().replace(/\//g, '-').replace(/[^a-z0-9-]/g, '');

function varyantlar(base, specVariants, desc) {
  const out = [];
  const push = c => {
    c = String(c).trim().toUpperCase();
    if (c && c !== base && !out.includes(c) && /^BD-[A-Z]/.test(c)) out.push(c);
  };
  if (base.includes('/')) { // BD-K45/K46 -> BD-K45, BD-K46 ; BD-F41/44 -> BD-F41, BD-F44
    const [head, ...rest] = base.split('/');
    push(head);
    const prefix = head.match(/^(BD-[A-Z]+)/);
    for (const r of rest) {
      if (r.startsWith('BD-')) push(r);
      else if (/^[A-Z]+\d/.test(r)) push('BD-' + r);
      else if (prefix) push(prefix[1] + r);
    }
  }
  for (const c of (specVariants || '').match(CODE_RE) || []) push(c);
  const stem = base.split('/')[0].replace('-SERISI', '');
  for (const c of (desc || '').match(CODE_RE) || []) if (c.startsWith(stem) && c !== stem) push(c);
  return out;
}

export function katalogUret(kok) {
  const urunDir = path.join(kok, 'urun');
  const gorselDir = path.join(kok, 'urunler');
  const gorseller = new Set(fs.existsSync(gorselDir) ? fs.readdirSync(gorselDir) : []);
  const slugs = fs.readdirSync(urunDir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort();
  const items = [];
  const hash = crypto.createHash('sha256');
  for (const slug of slugs) {
    const p = path.join(urunDir, slug, 'index.html');
    if (!fs.existsSync(p)) continue;
    const h = fs.readFileSync(p, 'utf8');
    const rows = [...h.matchAll(/<tr><th scope="row">([\s\S]*?)<\/th><td>([\s\S]*?)<\/td><\/tr>/g)].map(m => [m[1], m[2]]);
    const spec = rows.map(([k, v]) => [txt(k), txt(v)]);
    const d = Object.fromEntries(spec);
    const rawCat = (rows.find(([k]) => txt(k) === 'Kategori') || [])[1] || '';
    const code = d['Ürün kodu'] || slug.toUpperCase();
    const catM = rawCat.match(/<a class="lnk" href="\/([^/"]+)\/">/);
    const img = h.match(/<img src="(\/urunler\/[^"]+)"[^>]*fetchpriority="high"/) || h.match(/<img src="(\/urunler\/[^"]+)"/);
    const name = txt((h.match(/<h1>([\s\S]*?)<\/h1>/) || [])[1]);
    const desc = txt((h.match(/class="lead2">([\s\S]*?)<\/p>/) || [])[1]);
    const specs = spec.filter(([k]) => !['Ürün kodu', 'Kategori', 'Kod varyantları'].includes(k)).map(([k, v]) => ({ k, v }));
    items.push({
      code, slug, name, desc,
      img: img ? img[1] : '',
      cat: d['Kategori'] || '', catSlug: catM ? catM[1] : '',
      type: d['Ürün tipi'] || '',
      specs,
      variants: varyantlar(code, d['Kod varyantları'] || '', desc),
      url: `/urun/${slug}/`,
    });
    hash.update(slug).update('\0').update(h);
  }
  const codes = new Set(items.map(i => i.code));
  for (const i of items) {
    i.variants = i.variants.filter(v => !codes.has(v)); // ayrı sayfası olan kodu varyant olarak tekrarlama
    // Varyantın kendine ait görseli varsa (urunler/<varyant>.webp) onu kullan; yoksa ana ürün görseli.
    i.variantImgs = {};
    for (const v of i.variants) {
      const f = kodDosyaAdi(v) + '.webp';
      if (gorseller.has(f) && `/urunler/${f}` !== i.img) i.variantImgs[v] = `/urunler/${f}`;
    }
  }
  return { count: items.length, version: hash.digest('hex').slice(0, 16), items };
}
