// Herkese açık, salt okunur: yayındaki videoların kayıtları ve kapakları. Yalnızca site üreticisi (tools/video.py cek) okur.
// Taslak, onay bilgisi, uzman adı ve iç notlar burada hiçbir zaman yer almaz. Şemaya ve verilere yazmaz.
import { one, all } from './_lib/db.js';

export default async function handler(req, res) {
  const bitir = (s, o) => { res.statusCode = s; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(o)); };
  res.setHeader('X-Robots-Tag', 'noindex, nofollow'); res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') return bitir(405, { error: 'Yalnızca GET.' });
  try {
    if (!(await one(`SELECT to_regclass('videos') IS NOT NULL v`)).v) return bitir(503, { error: 'Video modülü henüz kurulmadı.' });
    const u = new URL(req.url, 'http://x'), slug = u.searchParams.get('slug');
    if (slug) {
      const g = await one(`SELECT k.mime, k.data FROM video_kapak k JOIN videos v ON v.id=k.video_id WHERE v.slug=$1 AND k.ad=$2 AND v.durum='yayinda' AND v.deleted_at IS NULL
        AND k.ad IN (v.yayin->'medya'->>'kapak', v.yayin->'medya'->>'kapak_kucuk', v.yayin->'medya'->>'kapak_paylasim')`, [slug, u.searchParams.get('ad') || '']);
      if (!g) return bitir(404, { error: 'Bulunamadı.' });
      res.setHeader('Content-Type', g.mime); res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'); return res.end(g.data);
    }
    const rows = await all(`SELECT slug, yayin, yayin_ozet FROM videos WHERE durum='yayinda' AND deleted_at IS NULL ORDER BY id`);
    const acik = new Set(rows.map(r => r.slug));   // yayından kalkmış bir videoya verilen bağlantı üretimi durdurmasın
    bitir(200, { bicim: 1, videolar: rows.map(r => ({ ...r.yayin, ilgili_videolar: r.yayin.ilgili_videolar.filter(s => acik.has(s)), panel_ozet: r.yayin_ozet })) });
  } catch (e) { if (e?.status !== 503) console.error('[videolar]', e); bitir(503, { error: 'Video listesi şu an okunamıyor.' }); }
}
