// Testler için: S3 uyumlu depo, YouTube oEmbed ve GitHub'ın bellek içi karşılıkları. Dış ağa hiçbir istek gitmez.
// node --import ./test/sahte-servisler.mjs tools/dev-server.mjs 8787
import crypto from 'node:crypto';
import { imzala } from '../api/_lib/depo.js';

export const AYAR = { VIDEO_S3_ENDPOINT: 'https://test.r2.cloudflarestorage.com', VIDEO_S3_KEY: 'test-anahtar', VIDEO_S3_SECRET: 'test-gizli', VIDEO_S3_TASLAK: 'taslak', VIDEO_S3_YAYIN: 'yayin', VIDEO_S3_ADRES: 'https://video.example.com' };
export const depo = new Map(), github = [];
export const durum = { github: 204, youtube: 200 };
const asil = globalThis.fetch;
const y = (s, b = '', h = {}) => new Response([204, 304].includes(s) ? null : b, { status: s, headers: h });

export async function s3(yontem, adres, headers, govde) {
  const u = new URL(adres), h = new Headers(headers), [, kova, ...n] = u.pathname.split('/'), nesne = n.map(decodeURIComponent).join('/'), k = `${kova}/${nesne}`;
  const a = { uc: u.origin, anahtar: AYAR.VIDEO_S3_KEY, gizli: AYAR.VIDEO_S3_SECRET, bolge: 'auto' };
  const tarih = z => new Date(z.replace(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/, '$1-$2-$3T$4:$5:$6Z'));
  if (u.searchParams.has('X-Amz-Signature')) {
    if (imzala(a, { yontem, kova, nesne, sure: +u.searchParams.get('X-Amz-Expires'), simdi: tarih(u.searchParams.get('X-Amz-Date')) }).url !== u.href) return y(403);
  } else {
    const im = /SignedHeaders=([^,]+), Signature=/.exec(h.get('authorization') || ''); if (!im) return y(403);
    const b = Object.fromEntries(im[1].split(';').filter(x => !['host', 'x-amz-date', 'x-amz-content-sha256'].includes(x)).map(x => [x, h.get(x)]));
    if (imzala(a, { yontem, kova, nesne, basliklar: b, ozet: h.get('x-amz-content-sha256'), simdi: tarih(h.get('x-amz-date')) }).headers.authorization !== h.get('authorization')) return y(403);
  }
  if (yontem === 'PUT') {
    const src = h.get('x-amz-copy-source');
    if (src) { const b = depo.get(decodeURIComponent(src).slice(1)); if (!b) return y(404); depo.set(k, b); return y(200, '<CopyObjectResult/>'); }
    const b = Buffer.from(govde || ''); if (crypto.createHash('sha256').update(b).digest('hex') !== h.get('x-amz-content-sha256')) return y(400);
    depo.set(k, b); return y(200);
  }
  const b = depo.get(k);
  if (yontem === 'DELETE') { depo.delete(k); return y(204); }
  if (!b) return y(404);
  if (yontem === 'HEAD') return new Response(null, { headers: { 'content-length': String(b.length) } });
  const r = /bytes=(\d+)-(\d*)/.exec(h.get('range') || ''); if (r) { const s = Math.min(r[2] ? +r[2] : b.length - 1, b.length - 1); return y(206, b.subarray(+r[1], s + 1), { 'content-type': 'video/mp4', 'content-range': `bytes ${r[1]}-${s}/${b.length}`, 'accept-ranges': 'bytes' }); }
  return y(200, b, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes' });
}

globalThis.fetch = async (adres, o = {}) => {
  const u = new URL(typeof adres === 'string' ? adres : adres.url ?? adres);
  if (u.hostname.endsWith('.r2.cloudflarestorage.com')) return s3(o.method || 'GET', u.href, o.headers, o.body);
  if (u.hostname === 'www.youtube.com') return durum.youtube === 200 ? Response.json({ title: 'Test videosu', author_name: 'Köse İş Güvenliği', author_url: 'https://www.youtube.com/@koseisguvenligi' }) : y(durum.youtube);
  if (u.hostname === 'api.github.com') { github.push({ adres: u.href, yetki: new Headers(o.headers).get('authorization'), govde: JSON.parse(o.body) }); return y(durum.github); }
  if (!['127.0.0.1', 'localhost'].includes(u.hostname)) throw new Error('testte dış ağ kapalı: ' + u.hostname);
  return asil(adres, o);
};

// Tarayıcı testi: Chrome, depo adresini bu https kapısına çözer; böylece gerçek CSP, CORS ve dosya yüklemesi sınanır (test/video_panel_e2e.py)
if (process.env.SAHTE_PORT) {
  const [{ default: https }, { execFileSync }, fs, os, path] = await Promise.all(['node:https', 'node:child_process', 'node:fs', 'node:os', 'node:path'].map(x => import(x)));
  Object.assign(process.env, AYAR, { VIDEO_GITHUB_TOKEN: 'test' });
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sahte-')), k = path.join(d, 'k.pem'), c = path.join(d, 'c.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=test.r2.cloudflarestorage.com', '-keyout', k, '-out', c], { stdio: 'ignore' });
  const sertifika = { key: fs.readFileSync(k), cert: fs.readFileSync(c) }; fs.rmSync(d, { recursive: true });
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, PUT, HEAD', 'access-control-allow-headers': 'authorization, content-type, range, x-amz-content-sha256, x-amz-date' };
  https.createServer(sertifika, async (q, r) => {
    if (q.url === '/_durum') { r.setHeader('content-type', 'application/json'); return r.end(JSON.stringify({ depo: [...depo.keys()], github: github.length })); }
    if (q.method === 'OPTIONS') { r.writeHead(204, cors); return r.end(); }
    const p = []; for await (const x of q) p.push(x);
    const { host: _, ...h } = q.headers, y = await s3(q.method, AYAR.VIDEO_S3_ENDPOINT + q.url, h, Buffer.concat(p));
    r.writeHead(y.status, { ...Object.fromEntries(y.headers), ...cors }); r.end(Buffer.from(await y.arrayBuffer()));
  }).listen(+process.env.SAHTE_PORT, '127.0.0.1');
}
