// Teklif görselleri: katalog görseli ya da yüklenen görsel, teklif kaydedilirken veritabanına kopyalanır.
// Böylece sitedeki ürün görseli sonradan değişse de eski tekliflerin PDF'leri aynı kalır.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { KOK } from './katalog.js';
import { HttpError } from './valid.js';

export const MAKS_GORSEL = 1.5 * 1024 * 1024;

export function mimeBul(buf) {
  if (buf.length > 12 && buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

export async function gorselKaydet(db, buf, source, userId) {
  if (!Buffer.isBuffer(buf) || !buf.length) throw new HttpError(400, 'Görsel boş.');
  if (buf.length > MAKS_GORSEL) throw new HttpError(413, 'Görsel en fazla 1,5 MB olabilir.');
  const mime = mimeBul(buf);
  if (!mime) throw new HttpError(415, 'Yalnızca JPEG, PNG veya WebP görsel yüklenebilir.');
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  const r = await db.one(`INSERT INTO images(sha256, mime, size, data, source, created_by) VALUES ($1,$2,$3,$4,$5,$6)
    ON CONFLICT (sha256) DO UPDATE SET sha256=EXCLUDED.sha256 RETURNING id`, [sha, mime, buf.length, buf, String(source || '').slice(0, 200), userId || null]);
  return r.id;
}

const YOL_RE = /^\/urunler\/[a-z0-9][a-z0-9._-]*\.(webp|jpe?g|png)$/;
export const katalogYoluGecerli = p => typeof p === 'string' && YOL_RE.test(p);

// /urunler/x.webp -> images.id (dosya o anki haliyle kopyalanır)
export async function katalogGorseli(db, yol, userId) {
  if (!katalogYoluGecerli(yol)) return null;
  const dosya = path.join(KOK, yol);
  if (!dosya.startsWith(path.join(KOK, 'urunler') + path.sep) || !fs.existsSync(dosya)) return null;
  return gorselKaydet(db, fs.readFileSync(dosya), yol, userId);
}
