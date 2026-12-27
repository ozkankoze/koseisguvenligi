// Video dosyaları için S3 uyumlu nesne deposu (Cloudflare R2 önerilir). Ek kütüphane yok; istekler AWS Signature V4 ile imzalanır.
// İki kova vardır: TASLAK kapalıdır (onaysız videolar), YAYIN herkese açıktır. Videolar GitHub'a, Vercel'e veya veritabanına yazılmaz.
import crypto from 'node:crypto';
import { HttpError } from './valid.js';

const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const hmac = (k, s) => crypto.createHmac('sha256', k).update(s).digest();
const kod = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
export const BOS_OZET = sha('');

export function depoAyari(env = process.env) {
  const a = { uc: (env.VIDEO_S3_ENDPOINT || '').replace(/\/+$/, ''), anahtar: env.VIDEO_S3_KEY, gizli: env.VIDEO_S3_SECRET, taslak: env.VIDEO_S3_TASLAK, yayin: env.VIDEO_S3_YAYIN,
    adres: (env.VIDEO_S3_ADRES || '').replace(/\/+$/, ''), bolge: env.VIDEO_S3_BOLGE || 'auto' };
  const eksik = [['VIDEO_S3_ENDPOINT', a.uc], ['VIDEO_S3_KEY', a.anahtar], ['VIDEO_S3_SECRET', a.gizli], ['VIDEO_S3_TASLAK', a.taslak], ['VIDEO_S3_YAYIN', a.yayin], ['VIDEO_S3_ADRES', a.adres]].filter(x => !x[1]).map(x => x[0]);
  if (!eksik.length && (!/^https:\/\//.test(a.uc) || !/^https:\/\//.test(a.adres) || a.taslak === a.yayin)) eksik.push('https adresleri ve iki ayrı kova');
  return { ...a, acik: !eksik.length, eksik };
}
const gerek = () => { const a = depoAyari(); if (!a.acik) throw new HttpError(409, 'MP4 deposu tanımlı değil. YouTube bağlantısı kullanın veya kurulum için content/video/README.md dosyasına bakın.'); return a; };

// AWS Signature V4 (başlıkla ya da süreli adresle)
export function imzala(a, { yontem, kova, nesne, basliklar = {}, ozet = BOS_OZET, sure, simdi = new Date() }) {
  const u = new URL(`${a.uc}/${[kova, ...nesne.split('/')].filter(Boolean).map(kod).join('/')}`);
  const zaman = simdi.toISOString().replace(/[-:]|\.\d{3}/g, ''), gun = zaman.slice(0, 8), kapsam = `${gun}/${a.bolge}/s3/aws4_request`;
  const h = Object.fromEntries(Object.entries({ host: u.host, ...basliklar }).map(([k, v]) => [k.toLowerCase(), String(v).trim()]));
  if (!sure) { h['x-amz-date'] = zaman; h['x-amz-content-sha256'] = ozet; }
  const adlar = Object.keys(h).sort(), imzali = adlar.join(';');
  const sorgu = sure ? { 'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Credential': `${a.anahtar}/${kapsam}`, 'X-Amz-Date': zaman, 'X-Amz-Expires': String(sure), 'X-Amz-SignedHeaders': imzali } : {};
  const sq = Object.keys(sorgu).sort().map(k => `${kod(k)}=${kod(sorgu[k])}`).join('&');
  const istek = [yontem, u.pathname, sq, ...adlar.map(k => `${k}:${h[k]}`), '', imzali, sure ? 'UNSIGNED-PAYLOAD' : ozet].join('\n');
  const metin = ['AWS4-HMAC-SHA256', zaman, kapsam, sha(istek)].join('\n');
  const imza = crypto.createHmac('sha256', hmac(hmac(hmac(hmac('AWS4' + a.gizli, gun), a.bolge), 's3'), 'aws4_request')).update(metin).digest('hex');
  if (sure) return { url: `${u.origin}${u.pathname}?${sq}&X-Amz-Signature=${imza}` };
  delete h.host;
  return { url: u.href, headers: { ...h, authorization: `AWS4-HMAC-SHA256 Credential=${a.anahtar}/${kapsam}, SignedHeaders=${imzali}, Signature=${imza}` } };
}

async function istek(a, o, izin = []) {
  const { url, headers } = imzala(a, o);
  let r;
  try { r = await fetch(url, { method: o.yontem, headers, signal: AbortSignal.timeout(60000) }); }
  catch { throw new HttpError(502, 'Video deposuna ulaşılamadı. Biraz sonra yeniden deneyin.'); }
  if (!r.ok && !izin.includes(r.status)) { console.error('[video deposu]', o.yontem, r.status); throw new HttpError(502, `Video deposu isteği reddetti (${r.status}).`); }
  return r;
}

// Tarayıcının dosyayı doğrudan taslak kovasına yazması için imzalı istek. İçerik özeti imzaya dahildir: depo, başka bir dosyayı kabul etmez.
export function yuklemeIstegi(nesne, ozet) {
  const a = gerek();
  return imzala(a, { yontem: 'PUT', kova: a.taslak, nesne, ozet, basliklar: { 'content-type': 'video/mp4' } });
}
export const izlemeAdresi = (nesne, yayinda) => { const a = gerek(); return imzala(a, { yontem: 'GET', kova: yayinda ? a.yayin : a.taslak, nesne, sure: 3600 }).url; };
export const acikAdres = nesne => `${gerek().adres}/${nesne.split('/').map(kod).join('/')}`;
export async function boyut(nesne, yayinda) {
  const a = gerek(); const r = await istek(a, { yontem: 'HEAD', kova: yayinda ? a.yayin : a.taslak, nesne }, [404]);
  return r.status === 404 ? null : Number(r.headers.get('content-length'));
}
export async function basOku(nesne, n = 64) {
  const a = gerek(); const r = await istek(a, { yontem: 'GET', kova: a.taslak, nesne, basliklar: { range: `bytes=0-${n - 1}` } });
  return Buffer.from(await r.arrayBuffer()).subarray(0, n);
}
export async function sil(nesne, yayinda) { const a = gerek(); await istek(a, { yontem: 'DELETE', kova: yayinda ? a.yayin : a.taslak, nesne }, [404]); }
// Kovalar arası taşıma: kopyala, doğrula, kaynağı sil. Yarıda kalırsa yeniden çalıştırmak güvenlidir.
export async function tasi(kaynak, hedef, yayina) {
  const a = gerek(), [k, h] = yayina ? [a.taslak, a.yayin] : [a.yayin, a.taslak];
  if (await boyut(hedef, yayina) === null) {
    const r = await istek(a, { yontem: 'PUT', kova: h, nesne: hedef, basliklar: { 'x-amz-copy-source': '/' + [k, ...kaynak.split('/')].map(kod).join('/'), 'x-amz-metadata-directive': 'REPLACE', 'content-type': 'video/mp4', 'cache-control': yayina ? 'public, max-age=31536000, immutable' : 'private, no-store' } }, [404]);
    if (r.status === 404) throw new HttpError(409, 'Video dosyası depoda bulunamadı; yeniden yükleyin.');
    if (/<Error>/.test(await r.text()) || await boyut(hedef, yayina) === null) throw new HttpError(502, 'Video dosyası kopyalanamadı. Yeniden deneyin.');
  }
  await sil(kaynak, !yayina);
}
