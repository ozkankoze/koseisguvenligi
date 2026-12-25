// Yönetim paneli API'si — tek giriş noktası: /api/admin?r=<rota>
// Tüm rotalar (giriş hariç) oturum ister. Yazma işlemleri CSRF başlığı ve aynı köken kontrolü ister.
import { migrate, one, q } from './_lib/db.js';
import { currentUser, clientIp, hashPassword, passwordProblem } from './_lib/auth.js';
import { HttpError } from './_lib/valid.js';
import { ROUTES } from './_lib/routes.js';

const MAX_BODY = 5 * 1024 * 1024;

async function readBody(req) {
  if (req.body !== undefined && req.body !== null && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  let raw;
  if (typeof req.body === 'string') raw = req.body;
  else if (Buffer.isBuffer(req.body)) raw = req.body.toString('utf8');
  else {
    const chunks = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > MAX_BODY) throw new HttpError(413, 'İstek çok büyük.'); chunks.push(c); }
    raw = Buffer.concat(chunks).toString('utf8');
  }
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { throw new HttpError(400, 'Geçersiz JSON.'); }
}

function queryOf(req) {
  if (req.query && typeof req.query === 'object') return req.query;
  const u = new URL(req.url, 'http://x');
  return Object.fromEntries(u.searchParams);
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // tarayıcı dışı (test) istemciler; CSRF başlığı yine zorunlu
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

async function bootstrap() {
  // İlk kurulum: hiç kullanıcı yoksa ortam değişkenlerinden yönetici oluştur
  const email = process.env.ADMIN_BOOTSTRAP_EMAIL, pw = process.env.ADMIN_BOOTSTRAP_PASSWORD;
  if (!email || !pw) return;
  const n = await one('SELECT count(*)::int n FROM users');
  if (n.n > 0) return;
  if (passwordProblem(pw)) { console.error('ADMIN_BOOTSTRAP_PASSWORD zayıf; yönetici oluşturulmadı.'); return; }
  // Ortam değişkeninde duran şifre kalıcı olmasın: ilk girişte değiştirmek zorunludur.
  await q(`INSERT INTO users(email,name,role,pass_hash,must_change_password) VALUES ($1,$2,'yonetici',$3,true) ON CONFLICT DO NOTHING`,
    [email.toLowerCase(), process.env.ADMIN_BOOTSTRAP_NAME || 'Yönetici', hashPassword(pw)]);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  const send = (status, obj) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(obj));
  };
  try {
    const query = queryOf(req);
    const key = `${req.method} ${query.r || ''}`;
    const route = ROUTES[key];
    if (!route) throw new HttpError(404, 'Bulunamadı.');
    if (req.method !== 'GET') {
      if (req.headers['x-kose-yonetim'] !== '1' || !sameOrigin(req)) throw new HttpError(403, 'İstek reddedildi.');
    }
    await migrate();
    await bootstrap();
    const ctx = { req, res, query, ip: clientIp(req), body: req.method === 'GET' ? {} : await readBody(req), user: null };
    if (!route.public) {
      ctx.user = await currentUser(req, res);
      if (!ctx.user) throw new HttpError(401, 'Oturum açmanız gerekiyor.');
      if (ctx.user.must_change_password && !route.sifreDegisiminde) throw new HttpError(403, 'Devam etmeden önce şifrenizi değiştirmeniz gerekiyor.');
    }
    const out = await route.fn(ctx);
    if (route.raw) return;
    send(200, out ?? { ok: true });
  } catch (e) {
    if (e instanceof HttpError) return send(e.status, { error: e.message, fields: e.fields });
    if (e?.status === 503) return send(503, { error: e.ortam ? `Güvenlik: ${e.message} Bağlantı ayarlarını kontrol edin.` : 'Veritabanı bağlantısı yapılandırılmamış.' });
    if (e?.code === '23505') return send(409, { error: 'Bu kayıt zaten var.' });
    console.error('[yonetim]', e);
    send(500, { error: 'Beklenmeyen bir hata oluştu.' });
  }
}

export const config = { api: { bodyParser: { sizeLimit: '5mb' } } };
