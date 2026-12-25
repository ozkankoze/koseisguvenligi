// Web sitesinden teklif talebi alma — herkese açık, yalnızca POST.
// Yanıt yalnızca referans numarasıdır; analiz, fiyat veya ürün önerisi müşteriye dönmez.
import { migrate } from './_lib/db.js';
import { clientIp } from './_lib/auth.js';
import { HttpError } from './_lib/valid.js';
import { govdeCoz, webTalebiKaydet, ipOzeti, hizSiniri, LIMIT } from './_lib/talep/web.js';
import { yoneticiyeBildir } from './_lib/bildirim.js';
import { q } from './_lib/db.js';

async function hamGovde(req) {
  if (Buffer.isBuffer(req.body)) { if (req.body.length > LIMIT.toplam) throw new HttpError(413, 'Dosyalar toplamda 4 MB sınırını aşıyor.'); return req.body; }
  const parcalar = []; let n = 0;
  for await (const c of req) {
    n += c.length;
    if (n > LIMIT.toplam) throw new HttpError(413, 'Dosyalar toplamda 4 MB sınırını aşıyor.');
    parcalar.push(c);
  }
  return Buffer.concat(parcalar);
}

function ayniKoken(req) {
  const o = req.headers.origin;
  if (!o) return false;
  try { return new URL(o).host === req.headers.host; } catch { return false; }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  const gonder = (status, obj) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(obj)); };
  try {
    // Herkese açık form, KVKK uzman onayı tamamlanıp açıkça etkinleştirilene kadar kapalıdır (Vercel: WEB_TALEP_FORMU=acik).
    if (process.env.WEB_TALEP_FORMU !== 'acik') throw new HttpError(404, 'Bu form şu anda kullanımda değil.');
    if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); throw new HttpError(405, 'Yalnızca POST.'); }
    // başka sitelerden gönderim engeli: aynı köken + özel başlık (tarayıcı başka kökenden bunu ön kontrolsüz gönderemez)
    if (req.headers['x-kose-talep'] !== '1' || !ayniKoken(req)) throw new HttpError(403, 'İstek reddedildi.');
    if (!String(req.headers['content-type'] || '').startsWith('application/octet-stream')) throw new HttpError(415, 'Geçersiz istek.');
    const uzunluk = Number(req.headers['content-length'] || 0);
    if (uzunluk > LIMIT.toplam) throw new HttpError(413, 'Dosyalar toplamda 4 MB sınırını aşıyor.');
    const ham = await hamGovde(req);          // gövde sınırı veritabanına dokunmadan önce uygulanır
    const govde = govdeCoz(ham);
    await migrate();
    const ipHash = ipOzeti(clientIp(req));
    await hizSiniri(ipHash);
    const sonuc = await webTalebiKaydet(govde, { ipHash, userAgent: req.headers['user-agent'] });
    if (!sonuc.tekrar) {
      // yöneticiye bildirim (yalnızca ortam değişkenindeki adres(ler)e; müşteriye hiçbir şey gönderilmez). Hata talebi etkilemez.
      const b = await yoneticiyeBildir(sonuc);
      await q(`INSERT INTO audit_log(user_id,user_name,action,entity,entity_id,detail) VALUES (NULL,'Web sitesi',$1,'talep',$2,$3)`,
        [b.durum === 'gonderildi' ? 'web_talebi_bildirildi' : b.durum === 'ayarsiz' ? 'web_talebi_bildirim_ayarsiz' : 'web_talebi_bildirim_hatasi', String(sonuc.id), JSON.stringify({ ref: sonuc.ref, ...b })]).catch(() => {});
    }
    gonder(200, { ok: true, ref: sonuc.ref });
  } catch (e) {
    if (e instanceof HttpError) return gonder(e.status, { error: e.message, fields: e.fields });
    if (e?.status === 503) { if (e.ortam) console.error('[teklif-talebi] ortam:', e.message); return gonder(503, { error: 'Şu anda talep alınamıyor. Lütfen telefon veya WhatsApp ile ulaşın.' }); }
    console.error('[teklif-talebi]', e);
    gonder(500, { error: 'Talep gönderilemedi. Lütfen tekrar deneyin veya telefonla ulaşın.' });
  }
}

export const config = { api: { bodyParser: false } };
