// Video Yönetimi rotaları. Veritabanında yalnızca kayıt metinleri ve küçük kapak görselleri durur; video dosyaları YouTube'da veya nesne deposundadır.
// data: panelde düzenlenen taslak · yayin: sitede gösterilen son onaylı kopya (tools/video.py kayıt biçiminde).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { one, all, tx } from './db.js';
import { V, HttpError } from './valid.js';
import { katalog, KOK } from './katalog.js';
import { depoAyari, yuklemeIstegi, izlemeAdresi, acikAdres, boyut, basOku, sil, tasi } from './depo.js';
import { otomatikMi, siteyiGuncelle } from './video-yayin.js';
import { KATEGORILER, SES, MAKS_MB, ytKimlik, slugYap, bosVideo, metinHtml, yayinEngelleri } from '../../yonetim/js/video-ortak.js';

const BUGUN = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
const ozet = x => crypto.createHash('sha256').update(typeof x === 'string' || Buffer.isBuffer(x) ? x : JSON.stringify(x)).digest('hex');
const YUKLENEN = /^[0-9a-f]{64}$/;

// ---------- katalog: ürün kodu ve renk ailesi (tools/video.py kapsam() ile aynı kural) ----------
const kodlar = () => new Map(katalog().items.map(i => [i.code, i]));
const teknik = i => JSON.stringify(i.specs.filter(s => s.k !== 'Renk'));
export function renkAilesi(kod) {
  const m = kodlar(), it = m.get(kod);
  if (!it) return { kodlar: [], farkli: [] };
  const h = fs.readFileSync(path.join(KOK, 'urun', it.slug, 'index.html'), 'utf8');
  const blok = /<h2>Renk seçenekleri<\/h2>[\s\S]*?<\/div>/.exec(h)?.[0] || '';
  const bySlug = new Map([...m.values()].map(i => [i.slug, i]));
  const aile = [...blok.matchAll(/href="\/urun\/([^/"]+)\/"/g)].map(x => bySlug.get(x[1])).filter(i => i && i.code !== kod);
  return { kodlar: [...new Set(aile.map(i => i.code))], farkli: aile.filter(i => teknik(i) !== teknik(it)).map(i => i.code) };
}
function kapsam(d) {
  const out = [...d.urunler], hata = [];
  if (d.renk_varyantlari) for (const k of d.urunler) {
    const a = renkAilesi(k);
    if (a.farkli.length) hata.push(`${a.farkli.join(', ')} teknik olarak ${k} ile aynı değil; renk varyantlarında ortak video kullanılamaz.`);
    for (const x of a.kodlar) if (!out.includes(x)) out.push(x);
  }
  return { kodlar: out, hata };
}

// ---------- doğrulama ----------
function veriAl(src, eski) {
  const v = new V(src), d = bosVideo();
  const duz = (k, max, label) => { const s = v.str(k, { max, label }) || ''; if (/[<>]/.test(s)) v.fail(k, `${label} içinde < veya > kullanılamaz.`); return s.replace(/\s+/g, ' '); };
  d.baslik = duz('baslik', 120, 'Başlık'); d.model = duz('model', 40, 'Model'); d.ozet = duz('ozet', 1000, 'Açıklama'); d.kart_metni = duz('kart_metni', 200, 'Kart metni');
  d.seo_baslik = duz('seo_baslik', 120, 'SEO başlığı'); d.seo_aciklama = duz('seo_aciklama', 300, 'SEO açıklaması');
  d.kategori = v.oneOf('kategori', KATEGORILER.map(k => k[0]), { req: false, label: 'Kategori' }) || '';
  const m = kodlar();
  const liste = (k, max, uz, label) => { const a = src?.[k] ?? []; if (!Array.isArray(a) || a.length > max || a.some(x => typeof x !== 'string' || x.length > uz)) { v.fail(k, `${label} geçersiz.`); return []; } return a.map(x => x.replace(/\u0000/g, '').trim()).filter(Boolean); };
  for (const [k, l] of [['urunler', 'Ürün kodları'], ['ilgili_urunler', 'İlgili ürünler']]) {
    d[k] = [...new Set(liste(k, 40, 60, l))]; const yok = d[k].filter(x => !m.has(x)); if (yok.length) v.fail(k, `Katalogda olmayan ürün kodu: ${yok.join(', ')}`);
  }
  d.ilgili_videolar = [...new Set(liste('ilgili_videolar', 10, 80, 'İlgili videolar'))];
  if (d.ilgili_videolar.some(s => !/^[a-z0-9-]+$/.test(s))) v.fail('ilgili_videolar', 'İlgili videolar geçersiz.');
  d.anlatim = liste('anlatim', 30, 3000, 'Anlatım'); d.guvenlik_notlari = liste('guvenlik_notlari', 30, 1000, 'Güvenlik uyarıları'); d.kullanim_alanlari = liste('kullanim_alanlari', 30, 1000, 'Kullanım alanları');
  d.bekleyen = liste('bekleyen', 30, 500, 'Onay bekleyenler'); d.ic_not = v.str('ic_not', { max: 4000, label: 'İç not' }) || '';
  const satir = (k, max, fn) => { const a = src?.[k] ?? []; if (!Array.isArray(a) || a.length > max) { v.fail(k, 'Liste geçersiz.'); return []; } return a.map((x, i) => { const w = new V(x), r = fn(w); for (const e of Object.values(w.errors)) v.fail(k, `${i + 1}. satır: ${e}`); return r; }); };
  const temiz = (w, k, max, l) => { const s = w.str(k, { max, label: l }) || ''; return s; };
  const sn = (w, k) => Number(w.dec(k, { scale: 1, min: 0, max: 36000, label: 'Saniye', def: '0' }));
  d.adimlar = satir('adimlar', 40, w => { const a = { sn: sn(w, 'sn'), bitis: sn(w, 'bitis'), baslik: temiz(w, 'baslik', 120, 'Adım başlığı'), metin: temiz(w, 'metin', 1000, 'Adım metni'), uyari: temiz(w, 'uyari', 1500, 'Uyarı') }; if (/[<>]/.test(a.baslik)) w.fail('baslik', 'başlıkta < veya > kullanılamaz.'); return a; });
  d.sss = satir('sss', 20, w => { const a = { s: temiz(w, 's', 200, 'Soru'), c: temiz(w, 'c', 2000, 'Yanıt') }; if (/[<>]/.test(a.s)) w.fail('s', 'soruda < veya > kullanılamaz.'); if (!a.s || !a.c) w.fail('s', 'soru ve yanıt birlikte yazılmalı.'); return a; });
  d.renk_varyantlari = v.bool('renk_varyantlari'); d.temsili_animasyon = v.bool('temsili_animasyon'); d.ana_sayfada = v.bool('ana_sayfada');
  d.kaynak_tur = v.oneOf('kaynak_tur', ['youtube', 'mp4'], { label: 'Video kaynağı', def: 'youtube' });
  const yt = v.str('youtube', { max: 300, label: 'YouTube bağlantısı' });
  if (yt) { d.youtube = ytKimlik(yt) || ''; if (!d.youtube) v.fail('youtube', 'YouTube bağlantısı anlaşılamadı. Örnek: https://www.youtube.com/watch?v=…'); }
  d.ses = v.oneOf('ses', SES.map(s => s[0]), { label: 'Ses hakkı', def: 'belirsiz' });
  d.dosya = eski?.dosya || null; d.kapak = eski?.kapak || null;    // yalnızca kendi rotalarıyla değişir
  if (d.kaynak_tur === 'mp4' && d.dosya) for (const k of ['sure', 'genislik', 'yukseklik']) d[k] = eski[k];
  else { const s = v.dec('sure', { scale: 2, min: 0, max: 36000, label: 'Süre' }); d.sure = s ? Number(s) : null; }
  if (d.renk_varyantlari && !v.errors.urunler) { const k = kapsam(d); if (k.hata.length) v.fail('renk_varyantlari', k.hata[0]); }
  v.done();
  return d;
}

// Onay, videonun kendisine ve sayfadaki teknik metne bağlıdır. SEO alanları, kapak, iç not ve ana sayfa tercihi onayı düşürmez.
const kaynakOzeti = d => d.kaynak_tur === 'youtube' ? 'youtube:' + d.youtube : d.dosya?.sha256 || null;
const TEKNIK = ['baslik', 'model', 'ozet', 'kart_metni', 'urunler', 'renk_varyantlari', 'ilgili_urunler', 'anlatim', 'adimlar', 'guvenlik_notlari', 'kullanim_alanlari', 'sss', 'temsili_animasyon', 'sure', 'youtube'];
// jsonb alan sırasını korumaz; özet sıradan bağımsız olmalı
const sirali = x => Array.isArray(x) ? x.map(sirali) : x && typeof x === 'object' ? Object.keys(x).sort().map(k => [k, sirali(x[k])]) : x ?? null;
export const onayParmak = d => ozet(sirali([kaynakOzeti(d), ...TEKNIK.map(k => d[k])]));

const nesneAdi = (id, sha) => `v${id}/${sha}.mp4`;
function yayinKaydi(r, d, onay, tarih) {
  const html = a => a.map(metinHtml), yt = d.kaynak_tur === 'youtube';
  return {
    id: `panel-${r.id}`, durum: 'yayinda', baslik: d.baslik, slug: r.slug, model: d.model, seo_baslik: d.seo_baslik, seo_aciklama: d.seo_aciklama, ozet: d.ozet, kart_metni: d.kart_metni, kategori: d.kategori,
    urunler: d.urunler, renk_varyantlari: d.renk_varyantlari, ilgili_urunler: d.ilgili_urunler, ilgili_videolar: d.ilgili_videolar,
    kaynak: yt ? { tur: 'youtube', id: d.youtube } : { tur: 'url', url: acikAdres(nesneAdi(r.id, d.dosya.sha256)) }, ...(!yt && d.youtube ? { youtube: d.youtube } : {}),
    medya: { ozgun_sha256: yt ? null : d.dosya.sha256, sure: d.sure, genislik: d.genislik, yukseklik: d.yukseklik, ses: d.ses !== 'sessiz', ...d.kapak },
    dil: 'tr', yayin_tarihi: tarih, guncelleme: BUGUN(), temsili_animasyon: d.temsili_animasyon, ana_sayfada: d.ana_sayfada, anlatim: html(d.anlatim),
    adimlar: d.adimlar.map(a => ({ sn: a.sn, bitis: a.bitis, baslik: a.baslik, metin: metinHtml(a.metin), ...(a.uyari ? { uyari: metinHtml(a.uyari) } : {}) })),
    guvenlik_notlari: html(d.guvenlik_notlari), kullanim_alanlari: html(d.kullanim_alanlari), sss: d.sss.map(x => [x.s, metinHtml(x.c)]),
    teknik_onay: { tarih: onay.tarih, ozet: kaynakOzeti(d) },   // uzman adı herkese açık kayda yazılmaz
  };
}

const bul = async (id, db = { one }, kilit = '') => { const r = await db.one(`SELECT * FROM videos WHERE id=$1 AND deleted_at IS NULL ${kilit}`, [id]); if (!r) throw new HttpError(404, 'Video bulunamadı.'); return r; };
const kimlik = src => { const v = new V(src); const id = v.int('id', { req: true, label: 'Video' }); v.done(); return id; };
const depoda = (r, d) => r.durum === 'yayinda' && r.yayin?.medya?.ozgun_sha256 === d.dosya?.sha256; // dosya açık kovada mı?
function gorunum(r) {
  const k = kapsam(r.data);
  return { id: r.id, slug: r.slug, slug_kilitli: !!r.ilk_yayin, durum: r.durum, surum: r.surum, data: r.data, onay: r.onay, yayin_ozet: r.yayin_ozet, yayin_tarihi: r.ilk_yayin, yayinlandi: r.yayinlandi, updated_at: r.updated_at,
    degisti: r.durum === 'yayinda' && r.yayin_surum !== r.surum, kapsam: k.kodlar, engeller: [...yayinEngelleri(r.data, r.onay), ...k.hata.map(mesaj => ({ alan: 'renk_varyantlari', mesaj }))] };
}

// Kapak dosyası: tür ve boyut sihirli baytlardan doğrulanır
function kapakCoz(s, ad) {
  const m = /^data:image\/(webp|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(typeof s === 'string' && s.length < 900000 ? s : '');
  const b = m && Buffer.from(m[2], 'base64');
  const tur = b && (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' ? 'webp' : b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'jpeg' : null);
  if (!tur || (ad === 'kapak-paylasim' && tur !== 'jpeg')) throw new HttpError(415, 'Kapak görseli okunamadı. JPEG, PNG veya WebP bir görsel seçin.');
  if (b.length > 600 * 1024) throw new HttpError(413, 'Kapak görseli çok büyük.');
  return { ad: `${ad}.${ozet(b).slice(0, 8)}.${tur === 'webp' ? 'webp' : 'jpg'}`, mime: 'image/' + tur, b };
}

export function videoRotalari({ audit, yoneticiMi }) {
  const Y = fn => ({ fn: async ctx => { yoneticiMi(ctx); return fn(ctx); } });
  const yaz = (ctx, ad, r, ek, db) => audit(ctx, ad, 'video', r.id, { slug: r.slug, ...ek }, db);
  // Taslağı değiştirir; onay artık bu içeriğe ait değilse düşürür.
  const guncelle = async (db, r, data) => {
    const onay = r.onay && r.onay.parmak === onayParmak(data) ? r.onay : null;
    const y = await db.one(`UPDATE videos SET data=$1, onay=$2, surum=surum+1, updated_at=now() WHERE id=$3 RETURNING *`, [JSON.stringify(data), onay && JSON.stringify(onay), r.id]);
    return { y, dustu: !!r.onay && !onay };
  };
  const artikSil = async liste => { const kalan = []; for (const n of liste || []) { try { await sil(n, true); } catch { kalan.push(n); } } return kalan; };

  return {
    'GET videos': Y(async () => {
      const rows = await all(`SELECT id, slug, durum, surum, yayin_surum, onay IS NOT NULL onayli, yayin_ozet, updated_at, data FROM videos WHERE deleted_at IS NULL ORDER BY updated_at DESC, id DESC`);
      const a = depoAyari();
      return { rows: rows.map(({ data: d, ...r }) => ({ ...r, degisti: r.durum === 'yayinda' && r.yayin_surum !== r.surum, baslik: d.baslik, kategori: d.kategori, urunler: d.urunler, kaynak_tur: d.kaynak_tur, sure: d.sure, bekleyen: d.bekleyen.length, kapak: d.kapak?.kapak_kucuk || null })),
        ayar: { depo: a.acik, eksik: a.eksik, otomatik: otomatikMi() } };
    }),
    'GET video': Y(async ctx => ({ ...gorunum(await bul(kimlik(ctx.query))), depo: depoAyari().acik })),
    'GET video.urunler': Y(async () => ({ items: katalog().items.map(i => ({ kod: i.code, ad: i.name, gorsel: i.img })) })),
    'GET video.renkler': Y(async ctx => renkAilesi(String(ctx.query.kod || ''))),
    'POST video.save': Y(async ctx => {
      const b = ctx.body, yeni = !b.id;
      const out = await tx(async db => {
        const r = yeni ? null : await bul(kimlik(b), db, 'FOR UPDATE');
        if (r && Number(b.surum) !== r.surum) throw new HttpError(409, 'Bu kayıt başka bir pencerede değişti. Sayfayı yenileyip yeniden deneyin.');
        const d = veriAl(b.data, r?.data);
        if (!d.baslik) throw new HttpError(400, 'Başlık zorunlu.', { baslik: 'Başlık zorunlu.' });
        let slug = r?.ilk_yayin ? r.slug : slugYap(b.slug || d.baslik);
        if (!slug) throw new HttpError(400, 'Adres (slug) geçersiz.', { slug: 'Adres geçersiz.' });
        const var_ = await db.one('SELECT id FROM videos WHERE slug=$1 AND id<>$2', [slug, r?.id || 0]);
        if (var_) throw new HttpError(409, 'Bu adres başka bir videoda kullanılıyor.', { slug: 'Bu adres kullanılıyor.' });
        if (yeni) { const y = await db.one(`INSERT INTO videos(slug, data, created_by) VALUES ($1,$2,$3) RETURNING *`, [slug, JSON.stringify(d), ctx.user.id]); await yaz(ctx, 'video_eklendi', y, null, db); return { y, dustu: false }; }
        if (slug !== r.slug) await db.q('UPDATE videos SET slug=$1 WHERE id=$2', [slug, r.id]);
        const g = await guncelle(db, r, d); await yaz(ctx, 'video_guncellendi', g.y, g.dustu ? { onay_dustu: true } : null, db); return g;
      });
      return { ...gorunum(out.y), onay_dustu: out.dustu };
    }),
    'POST video.cover': Y(async ctx => {
      const id = kimlik(ctx.body), g = { kapak: kapakCoz(ctx.body.kapak, 'kapak-1280'), kapak_kucuk: kapakCoz(ctx.body.kapak_kucuk, 'kapak-640'), kapak_paylasim: kapakCoz(ctx.body.kapak_paylasim, 'kapak-paylasim') };
      return tx(async db => {
        const r = await bul(id, db, 'FOR UPDATE');
        for (const x of Object.values(g)) await db.q('INSERT INTO video_kapak(video_id, ad, mime, data) VALUES ($1,$2,$3,$4) ON CONFLICT (video_id, ad) DO NOTHING', [id, x.ad, x.mime, x.b]);
        const kapak = Object.fromEntries(Object.entries(g).map(([k, x]) => [k, x.ad]));
        const tut = [...Object.values(kapak), ...['kapak', 'kapak_kucuk', 'kapak_paylasim'].map(k => r.yayin?.medya?.[k])].filter(Boolean);
        await db.q('DELETE FROM video_kapak WHERE video_id=$1 AND NOT (ad = ANY($2))', [id, tut]);
        const { y } = await guncelle(db, r, { ...r.data, kapak }); await yaz(ctx, 'video_kapak', y, null, db);
        return gorunum(y);
      });
    }),
    'GET video.cover': { raw: true, fn: async ctx => {
      yoneticiMi(ctx);
      const g = await one('SELECT mime, data FROM video_kapak WHERE video_id=$1 AND ad=$2', [kimlik(ctx.query), String(ctx.query.ad || '')]);
      if (!g) throw new HttpError(404, 'Kapak bulunamadı.');
      ctx.res.setHeader('Content-Type', g.mime); ctx.res.setHeader('Cache-Control', 'private, max-age=31536000, immutable'); ctx.res.setHeader('Content-Security-Policy', "default-src 'none'");
      ctx.res.end(g.data);
    } },
    // MP4: 1) imzalı istek al  2) tarayıcı dosyayı doğrudan depoya yazar  3) sunucu depodaki dosyayı doğrular
    'POST video.upload': Y(async ctx => {
      const v = new V(ctx.body), id = v.int('id', { req: true }), n = v.int('boyut', { req: true, min: 1000, max: MAKS_MB * 1024 * 1024, label: `Dosya boyutu (en çok ${MAKS_MB} MB)` }); const sha = v.str('sha256', { req: true }); v.done();
      if (!YUKLENEN.test(sha)) throw new HttpError(400, 'Dosya özeti geçersiz.');
      const r = await bul(id);
      if (r.yayin?.medya?.ozgun_sha256 === sha && r.durum === 'yayinda') throw new HttpError(409, 'Bu dosya zaten yayındaki video.');
      if (await boyut(nesneAdi(id, sha), false) === n) return { var: true };
      return yuklemeIstegi(nesneAdi(id, sha), sha);
    }),
    'POST video.upload.done': Y(async ctx => {
      const v = new V(ctx.body), id = v.int('id', { req: true }), n = v.int('boyut', { req: true, min: 1000, max: MAKS_MB * 1024 * 1024, label: 'Boyut' }), sha = v.str('sha256', { req: true }), ad = v.str('ad', { max: 200 }) || 'video.mp4';
      const sure = Number(v.dec('sure', { req: true, scale: 2, min: 0.5, max: 36000, label: 'Süre' })), g = v.int('genislik', { req: true, min: 160, max: 7680, label: 'Genişlik' }), y = v.int('yukseklik', { req: true, min: 160, max: 4320, label: 'Yükseklik' }); v.done();
      if (!YUKLENEN.test(sha)) throw new HttpError(400, 'Dosya özeti geçersiz.');
      if (y > g) throw new HttpError(400, 'Dikey videolar desteklenmiyor; yatay (16:9) sürümü yükleyin.');
      const nesne = nesneAdi(id, sha); await bul(id);
      if (await boyut(nesne, false) !== n) throw new HttpError(409, 'Yükleme tamamlanmamış. Dosyayı yeniden yükleyin.');
      if ((await basOku(nesne)).subarray(4, 8).toString('latin1') !== 'ftyp') { await sil(nesne, false); throw new HttpError(415, 'Dosya geçerli bir MP4 değil.'); }
      const out = await tx(async db => {
        const r = await bul(id, db, 'FOR UPDATE'), onceki = r.data.dosya;
        // yeni dosyanın ses hakkı ayrıca doğrulanmalı
        const u = await guncelle(db, r, { ...r.data, kaynak_tur: 'mp4', dosya: { sha256: sha, boyut: n, ad: ad.replace(/[\\/<>]/g, '_') }, sure, genislik: g, yukseklik: y, ses: onceki?.sha256 === sha ? r.data.ses : 'belirsiz' });
        await yaz(ctx, 'video_dosyasi_yuklendi', u.y, { sha256: sha.slice(0, 12), boyut: n }, db);
        return { ...u, eski: onceki && onceki.sha256 !== sha && !depoda(r, r.data) ? nesneAdi(id, onceki.sha256) : null };
      });
      if (out.eski) await sil(out.eski, false).catch(() => {});
      return { ...gorunum(out.y), onay_dustu: out.dustu };
    }),
    'GET video.izle': Y(async ctx => {
      const r = await bul(kimlik(ctx.query)); if (!r.data.dosya) throw new HttpError(404, 'MP4 dosyası yok.');
      return { url: izlemeAdresi(nesneAdi(r.id, r.data.dosya.sha256), depoda(r, r.data)) };
    }),
    // YouTube'a yalnızca video kimliği sorulur (oEmbed; anahtar gerekmez)
    'POST video.youtube': Y(async ctx => {
      const id = ytKimlik(ctx.body.url); if (!id) throw new HttpError(400, 'YouTube bağlantısı anlaşılamadı.', { youtube: 'Bağlantı geçersiz.' });
      return { id, ...(await ytDenetle(id)) };
    }),
    'POST video.approve': Y(async ctx => {
      const v = new V(ctx.body), id = v.int('id', { req: true }), uzman = v.str('uzman', { req: true, min: 3, max: 120, label: 'Uzmanın adı soyadı' }), unvan = v.str('unvan', { req: true, min: 2, max: 160, label: 'Uzmanın unvanı' }), tarih = v.date('tarih', { req: true, label: 'Onay tarihi' });
      if (ctx.body.beyan !== true) v.fail('beyan', 'Uzmanın videoyu ve sayfa metnini onayladığını işaretleyin.');
      if (tarih && tarih > BUGUN()) v.fail('tarih', 'Onay tarihi ileri olamaz.'); v.done();
      return tx(async db => {
        const r = await bul(id, db, 'FOR UPDATE');
        if (Number(ctx.body.surum) !== r.surum) throw new HttpError(409, 'Kayıt değişti. Sayfayı yenileyip içeriği yeniden kontrol edin.');
        const e = yayinEngelleri(r.data, r.onay).filter(x => !['onay', 'ses', 'kapak', 'seo_baslik', 'seo_aciklama'].includes(x.alan));
        if (e.length) throw new HttpError(409, `Onaydan önce: ${e[0].mesaj}`);
        const y = await db.one('UPDATE videos SET onay=$1, updated_at=now() WHERE id=$2 RETURNING *', [JSON.stringify({ uzman, unvan, tarih, parmak: onayParmak(r.data), kaydeden: ctx.user.name, zaman: new Date().toISOString() }), id]);
        await yaz(ctx, 'video_onaylandi', y, { uzman, unvan, tarih }, db); return gorunum(y);
      });
    }),
    'POST video.unapprove': Y(async ctx => tx(async db => { const r = await bul(kimlik(ctx.body), db, 'FOR UPDATE'); const y = await db.one('UPDATE videos SET onay=NULL, updated_at=now() WHERE id=$1 RETURNING *', [r.id]); await yaz(ctx, 'video_onayi_kaldirildi', y, null, db); return gorunum(y); })),
    'POST video.publish': Y(async ctx => {
      const id = kimlik(ctx.body), on = await bul(id);
      if (Number(ctx.body.surum) !== on.surum) throw new HttpError(409, 'Kayıt değişti. Sayfayı yenileyip yeniden deneyin.');
      if (on.data.kaynak_tur === 'youtube') { const s = await ytDenetle(on.data.youtube); if (s.durum === 'yok') throw new HttpError(409, s.mesaj); }
      const y = await tx(async db => {
        const r = await bul(id, db, 'FOR UPDATE'), d = r.data;
        if (r.surum !== on.surum) throw new HttpError(409, 'Kayıt değişti. Sayfayı yenileyip yeniden deneyin.');
        const e = gorunum(r).engeller; if (e.length) throw new HttpError(409, `Yayınlanamaz: ${e[0].mesaj}`);
        if (r.onay.parmak !== onayParmak(d)) throw new HttpError(409, 'Video veya metin onaydan sonra değişmiş; yeniden onay gerekli.');
        const nesne = d.kaynak_tur === 'mp4' ? nesneAdi(id, d.dosya.sha256) : null;
        if (nesne) await tasi(nesne, nesne, true);
        const tarih = r.ilk_yayin || BUGUN(), k = yayinKaydi(r, d, r.onay, tarih);
        // önceki MP4, site yenilenene kadar açık kalır; bir sonraki yayın işleminde silinir
        const kalan = await artikSil((r.eski_dosyalar || []).filter(n => n !== nesne)), eskiSha = r.yayin?.medya?.ozgun_sha256;
        if (eskiSha && nesneAdi(id, eskiSha) !== nesne) kalan.push(nesneAdi(id, eskiSha));
        await db.q('DELETE FROM video_kapak WHERE video_id=$1 AND NOT (ad = ANY($2))', [id, Object.values(d.kapak)]);
        const u = await db.one(`UPDATE videos SET durum='yayinda', yayin=$1, yayin_ozet=$2, yayin_surum=surum, ilk_yayin=$3, yayinlandi=now(), eski_dosyalar=$4, updated_at=now() WHERE id=$5 RETURNING *`, [JSON.stringify(k), ozet(k).slice(0, 16), tarih, JSON.stringify(kalan), id]);
        await yaz(ctx, 'video_yayinlandi', u, { ozet: u.yayin_ozet }, db); return u;
      });
      return { ...gorunum(y), site: await siteyiGuncelle() };
    }),
    'POST video.unpublish': Y(async ctx => {
      const y = await tx(async db => {
        const r = await bul(kimlik(ctx.body), db, 'FOR UPDATE');
        if (r.durum !== 'yayinda') throw new HttpError(409, 'Bu video yayında değil.');
        const sha = r.yayin.medya.ozgun_sha256, kalan = await artikSil(r.eski_dosyalar);
        if (sha) { const n = nesneAdi(r.id, sha); if (r.data.dosya?.sha256 === sha) await tasi(n, n, false); else kalan.push(...await artikSil([n])); }
        const u = await db.one(`UPDATE videos SET durum='taslak', yayin=NULL, yayin_ozet=NULL, yayin_surum=NULL, eski_dosyalar=$1, updated_at=now() WHERE id=$2 RETURNING *`, [JSON.stringify(kalan), r.id]);
        await yaz(ctx, 'video_yayindan_kaldirildi', u, null, db); return u;
      });
      return { ...gorunum(y), site: await siteyiGuncelle() };
    }),
    'POST video.delete': Y(async ctx => {
      const r = await tx(async db => {
        const r = await bul(kimlik(ctx.body), db, 'FOR UPDATE');
        if (r.durum === 'yayinda') throw new HttpError(409, 'Yayındaki video silinemez; önce yayından kaldırın.');
        await db.q(`UPDATE videos SET deleted_at=now(), slug=slug || '~' || id WHERE id=$1`, [r.id]); await yaz(ctx, 'video_silindi', r, null, db); return r;
      });
      if (r.data.dosya && depoAyari().acik) await sil(nesneAdi(r.id, r.data.dosya.sha256), false).catch(() => {});
      return { ok: true };
    }),
    'POST video.site': Y(async ctx => { const s = await siteyiGuncelle(); await audit(ctx, 'video_site_guncelleme', 'video', null, { durum: s.durum }); return s; }),
  };
}

async function ytDenetle(id) {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`, { signal: AbortSignal.timeout(8000) });
    if (r.ok) { const j = await r.json(); return { durum: 'tamam', baslik: String(j.title || '').slice(0, 200), kanal: String(j.author_name || '').slice(0, 120), kanal_adresi: /^https:\/\/www\.youtube\.com\//.test(j.author_url) ? j.author_url : null }; }
    if ([400, 401, 403, 404].includes(r.status)) return { durum: 'yok', mesaj: 'Video YouTube’da bulunamadı, gizli ya da sitelere eklenmesi kapalı. YouTube’da görünürlüğü "Herkese açık" veya "Liste dışı" yapın.' };
  } catch { /* ağ hatası: aşağıda */ }
  return { durum: 'bilinmiyor', mesaj: 'YouTube şu an yanıt vermiyor; bağlantı doğrulanamadı.' };
}
