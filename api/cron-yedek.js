// Günlük otomatik yedek (Vercel Cron; yalnızca üretim dağıtımında çalışır).
// Vercel, CRON_SECRET tanımlıysa isteğe "Authorization: Bearer <CRON_SECRET>" ekler; başka hiçbir istek kabul edilmez.
import crypto from 'node:crypto';
import { migrate, q } from './_lib/db.js';
import { anlikYedek } from './_lib/yedek.js';

const esit = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 24 || !esit(req.headers.authorization || '', `Bearer ${secret}`)) {
    res.statusCode = 401; return res.end('{"error":"yetkisiz"}');
  }
  try {
    await migrate();
    const r = await anlikYedek('otomatik', null);
    await q(`INSERT INTO audit_log(action, entity, entity_id, detail) VALUES ('yedek_alindi','yedek',$1,$2)`, [String(r.id), JSON.stringify({ kind: 'otomatik', size: r.size })]);
    res.statusCode = 200; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ ok: true, id: r.id, size: r.size }));
  } catch (e) {
    console.error('[cron-yedek]', e);
    res.statusCode = 500; res.end('{"error":"yedek alınamadı"}');
  }
}
