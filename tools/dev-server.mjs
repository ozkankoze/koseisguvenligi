// Yerel geliştirme sunucusu: statik siteyi ve /api/admin fonksiyonunu birlikte çalıştırır.
// Kullanım: DATABASE_URL=postgres://... node tools/dev-server.mjs [port]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import handler from '../api/admin.js';
import talep from '../api/teklif-talebi.js';
import videolar from '../api/videolar.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = +process.argv[2] || 8787;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2',
  '.mp4': 'video/mp4', '.jpg': 'image/jpeg' };

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/api/admin' || u.pathname === '/api/admin/') return handler(req, res);
  if (u.pathname === '/api/teklif-talebi' || u.pathname === '/api/teklif-talebi/') return talep(req, res);
  if (u.pathname === '/api/videolar' || u.pathname === '/api/videolar/') return videolar(req, res);
  let p = decodeURIComponent(u.pathname);
  if (p.includes('..') || p.startsWith('/api/') || p.startsWith('/node_modules/')) { res.statusCode = 404; return res.end(); }
  let f = path.join(ROOT, p);
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) {
    if (!p.endsWith('/')) { res.statusCode = 308; res.setHeader('Location', p + '/' + u.search); return res.end(); }
    f = path.join(f, 'index.html');
  }
  if (!fs.existsSync(f)) { res.statusCode = 404; res.setHeader('Content-Type', 'text/html'); return res.end(fs.readFileSync(path.join(ROOT, '404.html'))); }
  res.setHeader('Content-Type', TYPES[path.extname(f)] || 'application/octet-stream');
  // Safari videoyu yalnızca Range desteği varsa oynatır (Vercel bunu kendisi sağlar)
  const boy = fs.statSync(f).size, ar = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  res.setHeader('Accept-Ranges', 'bytes');
  if (ar && (ar[1] || ar[2])) {
    const bas = ar[1] ? +ar[1] : Math.max(0, boy - +ar[2]), son = ar[1] && ar[2] ? Math.min(+ar[2], boy - 1) : boy - 1;
    if (bas > son) { res.statusCode = 416; res.setHeader('Content-Range', `bytes */${boy}`); return res.end(); }
    res.statusCode = 206; res.setHeader('Content-Range', `bytes ${bas}-${son}/${boy}`); res.setHeader('Content-Length', son - bas + 1);
    return fs.createReadStream(f, { start: bas, end: son }).pipe(res);
  }
  res.setHeader('Content-Length', boy);
  fs.createReadStream(f).pipe(res);
}).listen(PORT, () => console.log(`http://localhost:${PORT}`));
