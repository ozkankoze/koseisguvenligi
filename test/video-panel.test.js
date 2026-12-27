// Video Yönetimi: yetki, onay kilidi, dosya yükleme, yayın akışı, herkese açık uç ve üreticiyle uçtan uca uyum. Dış servisler sahtedir.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { depo, github, durum, AYAR } from './sahte-servisler.mjs';
import { imzala } from '../api/_lib/depo.js';
import { KATEGORILER, URUNSUZ, slugYap, ytKimlik, metinHtml, htmlMetin } from '../yonetim/js/video-ortak.js';

const KOK = fileURLToPath(new URL('../', import.meta.url));
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const py = (kod, env = {}) => { const r = spawnSync('python3', ['-c', `import sys,json\nsys.path.insert(0,'tools')\nimport video as V\n${kod}`], { cwd: KOK, encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 1e8 }); assert.equal(r.status, 0, r.stderr); return r.stdout; };

test('imza: AWS Signature V4 yayımlanmış örnekleriyle aynı', () => {
  const a = { uc: 'https://examplebucket.s3.amazonaws.com', anahtar: 'AKIAIOSFODNN7EXAMPLE', gizli: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', bolge: 'us-east-1' }, simdi = new Date('2013-05-24T00:00:00Z');
  assert.match(imzala(a, { yontem: 'GET', kova: '', nesne: 'test.txt', sure: 86400, simdi }).url, /Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404$/);
  assert.match(imzala(a, { yontem: 'GET', kova: '', nesne: 'test.txt', basliklar: { range: 'bytes=0-9' }, simdi }).headers.authorization, /Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/);
});

test('ortak kurallar: YouTube bağlantıları, slug, metin güvenliği, kategoriler', () => {
  for (const s of ['dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5s', 'youtu.be/dQw4w9WgXcQ?si=x', 'https://m.youtube.com/shorts/dQw4w9WgXcQ', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ']) assert.equal(ytKimlik(s), 'dQw4w9WgXcQ', s);
  for (const s of ['', 'https://kotu.example/watch?v=dQw4w9WgXcQ', 'https://youtube.com.kotu.example/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/@koseisguvenligi', 'javascript:alert(1)']) assert.equal(ytKimlik(s), null, s);
  assert.equal(slugYap('BD-G01 Emniyet Asma Kilidi Nasıl Kullanılır?'), 'bd-g01-emniyet-asma-kilidi-nasil-kullanilir'); assert.equal(slugYap('ŞALTER İÇİN Çözüm'), 'salter-icin-cozum');
  assert.equal(metinHtml('<b>x</b> [a](/rehber/) [k](javascript:alert(1)) [p](//kotu.example)'), '&lt;b&gt;x&lt;/b&gt; <a href="/rehber/">a</a> [k](javascript:alert(1)) [p](//kotu.example)');
  assert.equal(metinHtml('[a](/x"onx=1)'), '<a href="/x&quot;onx=1">a</a>', 'tırnak öznitelikten çıkamaz');
  assert.equal(htmlMetin(metinHtml('A & B "c" [a](/rehber/)')), 'A & B "c" [a](/rehber/)');
  const p = JSON.parse(py('print(json.dumps([[k,a[0],a[1] is None] for k,a in V.KATEGORILER.items()]))'));
  assert.deepEqual(KATEGORILER, p.map(x => x.slice(0, 2))); assert.deepEqual(URUNSUZ, p.filter(x => x[2]).map(x => x[0]));
});

test('iş akışı: yalnızca main, yalnızca içerik yazma izni, denetim adımları', () => {
  const y = fs.readFileSync(path.join(KOK, '.github/workflows/video-yayin.yml'), 'utf8');
  assert.match(y, /^on:\n  workflow_dispatch:/m); assert.match(y, /permissions:\n  contents: write\n/); assert.match(y, /if: github\.ref == 'refs\/heads\/main'/);
  assert.ok(y.indexOf('test/video.test.js') < y.indexOf('git push')); assert.ok(!/secrets\./.test(y));
});

const URL_ = process.env.TEST_DATABASE_URL;
if (!URL_) test('TEST_DATABASE_URL yok — Video Yönetimi API testleri atlandı', { skip: true }, () => {});
else {
process.env.DATABASE_URL = URL_;
const { default: handler } = await import('../api/admin.js');
const { default: acik } = await import('../api/videolar.js');
const { closePool, migrate } = await import('../api/_lib/db.js');
const { hashPassword } = await import('../api/_lib/auth.js');
const { renkAilesi } = await import('../api/_lib/video.js');
const { otomatikMi } = await import('../api/_lib/video-yayin.js');
const { katalog } = await import('../api/_lib/katalog.js');
const raw = new pg.Client({ connectionString: URL_ });
await raw.connect(); await raw.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
let server, B; const T = fs.mkdtempSync(path.join(os.tmpdir(), 'video-panel-'));
fs.mkdirSync(path.join(KOK, 'test-out'), { recursive: true }); const C = fs.mkdtempSync(path.join(KOK, 'test-out', 'video-panel-'));
test.before(async () => {
  server = http.createServer((q, s) => q.url.startsWith('/api/videolar') ? acik(q, s) : handler(q, s)); await new Promise(r => server.listen(0, '127.0.0.1', r)); B = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(B + '/api/videolar/')).status, 503, 'şema yokken boş liste değil hata döner (site yanlışlıkla boşalmasın)');
  await migrate();
  await raw.query(`INSERT INTO users(email,name,role,pass_hash) VALUES ('y@test.local','Yönetici','yonetici',$1),('s@test.local','Satış','satis',$1)`, [hashPassword('GucluSifre123')]);
});
test.after(async () => { server.close(); await closePool(); await raw.end(); for (const d of [T, C]) fs.rmSync(d, { recursive: true, force: true }); });
const istemci = () => { let c = ''; return async (r, body, params) => {
  const x = await fetch(`${B}/api/admin?${new URLSearchParams({ r, ...params })}`, { method: body ? 'POST' : 'GET', headers: { cookie: c, ...(body ? { 'content-type': 'application/json', 'x-kose-yonetim': '1' } : {}) }, body: body && JSON.stringify(body) });
  const s = x.headers.get('set-cookie'); if (s) c = s.split(';')[0]; return { s: x.status, d: (x.headers.get('content-type') || '').includes('json') ? await x.json() : Buffer.from(await x.arrayBuffer()) }; }; };
const Y = istemci(), S = istemci();
const ok = r => { assert.equal(r.s, 200, JSON.stringify(r.d).slice(0, 300)); return r.d; };
const red = (r, s, re) => { assert.equal(r.s, s, JSON.stringify(r.d).slice(0, 300)); if (re) assert.match(r.d.error, re); };
const webp = n => 'data:image/webp;base64,' + Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBPVP8 '), Buffer.from('k' + n)]).toString('base64');
const jpg = n => 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('k' + n)]).toString('base64');
const kapak = (id, n) => ({ id, kapak: webp(n + 'a'), kapak_kucuk: webp(n + 'b'), kapak_paylasim: jpg(n) });
const veri = (o = {}) => ({ baslik: 'Panel Videosu', model: 'BD-G01', ozet: 'Kısa açıklama & örnek.', kart_metni: 'Kart', seo_baslik: 'Panel Videosu SEO', seo_aciklama: 'x'.repeat(130), kategori: 'emniyet-asma-kilitleri', urunler: ['BD-G01-RED'], renk_varyantlari: true, ilgili_urunler: ['BD-G11-RED'], ilgili_videolar: [],
  kaynak_tur: 'youtube', youtube: 'https://youtu.be/dQw4w9WgXcQ', sure: '45', ses: 'sessiz', anlatim: ['Anlatım <script>alert(1)</script> [rehber](/rehber/)'], adimlar: [{ sn: 1, bitis: 5, baslik: 'Adım', metin: 'Metin', uyari: '' }], guvenlik_notlari: ['Uyarı'], kullanim_alanlari: [], sss: [{ s: 'Soru?', c: 'Yanıt' }], temsili_animasyon: true, ana_sayfada: true, bekleyen: [], ic_not: 'GİZLİ İÇ NOT', ...o });
const onay = v => ({ id: v.id, surum: v.surum, uzman: 'GİZLİ UZMAN', unvan: 'A sınıfı', tarih: '2026-01-05', beyan: true });
let v1, v2;

test('yetki: satış rolü ve oturumsuz kullanıcı Video Yönetimi’ne erişemez', async () => {
  ok(await Y('auth.login', { email: 'y@test.local', password: 'GucluSifre123' })); ok(await S('auth.login', { email: 's@test.local', password: 'GucluSifre123' }));
  const { ROUTES } = await import('../api/_lib/routes.js');
  const r = Object.keys(ROUTES).filter(k => /^(GET|POST) video/.test(k)); assert.ok(r.length >= 17);
  for (const k of r) { const [m, ad] = k.split(' '), g = m === 'POST' ? [ad, { id: 1 }] : [ad, null, { id: 1 }]; assert.equal((await S(...g)).s, 403, k); assert.equal((await istemci()(...g)).s, 401, k); }
});

test('renk ailesi kuralı üreticiyle (video.py) tüm katalogda aynı', () => {
  const p = JSON.parse(py(`k=V.katalog(V.KOK)\nprint(json.dumps({c:[sorted(V.kapsam({'urunler':[c],'renk_varyantlari':True},k)[0]),len(V.kapsam({'urunler':[c],'renk_varyantlari':True},k)[1])] for c in k}))`));
  assert.deepEqual(katalog().items.map(i => i.code).sort(), Object.keys(p).sort());
  for (const [c, [aile, hata]] of Object.entries(p)) { const a = renkAilesi(c); assert.deepEqual([c, ...a.kodlar].sort(), aile, c); assert.equal(a.farkli.length, hata, c); }
});

test('taslak: doğrulama, slug, eşzamanlı düzenleme koruması', async () => {
  red(await Y('video.save', { data: veri({ urunler: ['BD-YOK'] }) }), 400, /Katalogda olmayan/); red(await Y('video.save', { data: veri({ ozet: '<b>' }) }), 400, /< veya >/);
  red(await Y('video.save', { data: veri({ youtube: 'https://kotu.example/x' }) }), 400, /YouTube/); red(await Y('video.save', { data: veri({ kategori: 'x' }) }), 400); red(await Y('video.save', { data: veri({ sss: [{ s: 'x', c: '' }] }) }), 400);
  v1 = ok(await Y('video.save', { data: veri() })); assert.equal(v1.slug, 'panel-videosu'); assert.equal(v1.durum, 'taslak'); assert.equal(v1.kapsam.length, 8); assert.equal(v1.data.youtube, 'dQw4w9WgXcQ');
  red(await Y('video.save', { data: veri() }), 409, /adres/); red(await Y('video.save', { id: v1.id, surum: 99, data: veri() }), 409, /başka bir pencerede/);
  const c = await fetch(B + '/api/videolar/').then(r => r.json()); assert.deepEqual(c.videolar, [], 'taslak herkese açık uçta görünmez');
});

test('yayın kilidi: onay, ses hakkı, bekleyen madde ve kapak olmadan yayınlanamaz; içerik değişince onay düşer', async () => {
  red(await Y('video.publish', { id: v1.id, surum: v1.surum }), 409, /Yayınlanamaz/);
  red(await Y('video.cover', { ...kapak(v1.id, 1), kapak: 'data:image/webp;base64,' + Buffer.from('<svg onload=x>').toString('base64') }), 415);
  v1 = ok(await Y('video.cover', kapak(v1.id, 1)));
  v1 = ok(await Y('video.save', { id: v1.id, surum: v1.surum, data: veri({ bekleyen: ['x'], ses: 'belirsiz' }) }));
  red(await Y('video.approve', onay(v1)), 409, /bekleyen/);
  v1 = ok(await Y('video.save', { id: v1.id, surum: v1.surum, data: veri({ ses: 'belirsiz' }) }));
  red(await Y('video.approve', { ...onay(v1), beyan: false }), 400); red(await Y('video.approve', { ...onay(v1), tarih: '2099-01-01' }), 400); red(await Y('video.approve', { ...onay(v1), surum: 1 }), 409);
  v1 = ok(await Y('video.approve', onay(v1))); red(await Y('video.publish', { id: v1.id, surum: v1.surum }), 409, /Müzik/);
  v1 = ok(await Y('video.save', { id: v1.id, surum: v1.surum, data: veri({ seo_baslik: 'Yalnızca SEO değişti' }) })); assert.ok(v1.onay && !v1.onay_dustu, 'SEO değişikliği onayı düşürmez');
  for (const o of [{ youtube: 'aaaaaaaaaaa' }, { anlatim: ['Değişti'] }]) { v1 = ok(await Y('video.save', { id: v1.id, surum: v1.surum, data: veri(o) })); assert.ok(!v1.onay && v1.onay_dustu); v1 = ok(await Y('video.save', { id: v1.id, surum: v1.surum, data: veri() })); assert.ok(!v1.onay, 'eski onay geri gelmez'); v1 = ok(await Y('video.approve', onay(v1))); }
});

test('yayınla: YouTube denetimi, GitHub iş akışı, herkese açık uçta iç bilgi yok', async () => {
  durum.youtube = 404; red(await Y('video.publish', { id: v1.id, surum: v1.surum }), 409, /YouTube/); durum.youtube = 200;
  let r = ok(await Y('video.publish', { id: v1.id, surum: v1.surum })); assert.equal(r.site.durum, 'kapali'); assert.equal(github.length, 0); assert.equal(r.durum, 'yayinda');
  process.env.VIDEO_GITHUB_TOKEN = 'test'; durum.github = 403; assert.equal(ok(await Y('video.site', {})).durum, 'hata'); durum.github = 204; assert.equal(ok(await Y('video.site', {})).durum, 'basladi');
  assert.deepEqual(github.at(-1).govde, { ref: 'main' }); assert.match(github.at(-1).adres, /ozkankoze\/koseisguvenligi\/actions\/workflows\/video-yayin\.yml\/dispatches$/);
  assert.equal(otomatikMi({ VERCEL: '1', VERCEL_ENV: 'preview', VIDEO_GITHUB_TOKEN: 'x' }), false, 'önizleme canlı siteyi güncelleyemez'); assert.equal(otomatikMi({ VERCEL: '1', VERCEL_ENV: 'production', VIDEO_GITHUB_TOKEN: 'x' }), true);
  const t = await fetch(B + '/api/videolar/').then(x => x.text()); for (const g of ['GİZLİ', 'A sınıfı', 'ic_not', 'bekleyen', 'parmak', '<script>']) assert.ok(!t.includes(g), g);
  const m = JSON.parse(t).videolar[0].medya; assert.equal((await fetch(`${B}/api/videolar/?slug=panel-videosu&ad=${m.kapak}`)).status, 200); assert.equal((await fetch(`${B}/api/videolar/?slug=panel-videosu&ad=yok.webp`)).status, 404); assert.equal((await fetch(B + '/api/videolar/', { method: 'POST' })).status, 405);
  // yayındayken düzenleme: site eski onaylı kopyada kalır
  v1 = ok(await Y('video', null, { id: v1.id })); v1 = ok(await Y('video.save', { id: v1.id, surum: v1.surum, slug: 'baska-adres', data: veri({ baslik: 'Onaysız Yeni Başlık' }) }));
  assert.equal(v1.slug, 'panel-videosu', 'yayından sonra adres değişmez'); assert.ok(v1.degisti); assert.ok(!(await fetch(B + '/api/videolar/').then(x => x.text())).includes('Onaysız Yeni'));
  v1 = ok(await Y('video.save', { id: v1.id, surum: v1.surum, data: veri() }));
  red(await Y('video.delete', { id: v1.id }), 409);
});

test('MP4: kapalı depoya yükleme, doğrulama, yayında açık depoya taşıma, yayından kaldırma', async () => {
  v2 = ok(await Y('video.save', { data: veri({ baslik: 'MP4 Videosu', urunler: ['BD-F01'], renk_varyantlari: false, kaynak_tur: 'mp4', youtube: '', ilgili_videolar: ['panel-videosu'] }) }));
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), crypto.randomBytes(5000)]), h = sha(mp4), bilgi = { id: v2.id, sha256: h, boyut: mp4.length, ad: 'a.mp4', sure: 45, genislik: 1920, yukseklik: 1080 };
  red(await Y('video.upload', { id: v2.id, sha256: h, boyut: 1000 }), 409, /tanımlı değil/); Object.assign(process.env, AYAR);
  red(await Y('video.upload', { id: v2.id, sha256: h, boyut: 300 * 1024 * 1024 }), 400);
  const i = ok(await Y('video.upload', { id: v2.id, sha256: h, boyut: mp4.length })); assert.ok(!JSON.stringify(i).includes(AYAR.VIDEO_S3_SECRET));
  red(await Y('video.upload.done', bilgi), 409, /tamamlanmamış/);
  assert.equal((await fetch(i.url, { method: 'PUT', headers: i.headers, body: Buffer.from('başka dosya') })).status, 400, 'özeti farklı dosya kabul edilmez');
  assert.equal((await fetch(i.url, { method: 'PUT', headers: i.headers, body: mp4 })).status, 200);
  red(await Y('video.upload.done', { ...bilgi, genislik: 1080, yukseklik: 1920 }), 400, /Dikey/);
  v2 = ok(await Y('video.upload.done', bilgi)); assert.equal(v2.data.ses, 'belirsiz', 'yeni dosyanın ses hakkı yeniden doğrulanır');
  const n = `v${v2.id}/${h}.mp4`; assert.ok(depo.has('taslak/' + n) && !depo.has('yayin/' + n), 'taslak yalnızca kapalı kovada');
  assert.equal((await fetch(ok(await Y('video.izle', null, { id: v2.id })).url)).status, 200);
  const d2 = veri({ baslik: 'MP4 Videosu', urunler: ['BD-F01'], renk_varyantlari: false, kaynak_tur: 'mp4', youtube: '', ilgili_videolar: ['panel-videosu'] });
  v2 = ok(await Y('video.save', { id: v2.id, surum: v2.surum, data: d2 })); v2 = ok(await Y('video.cover', kapak(v2.id, 2))); v2 = ok(await Y('video.approve', onay(v2))); v2 = ok(await Y('video.publish', { id: v2.id, surum: v2.surum }));
  assert.ok(depo.has('yayin/' + n) && !depo.has('taslak/' + n)); assert.equal((await fetch(ok(await Y('video.izle', null, { id: v2.id })).url)).status, 200);
  // bozuk dosya
  const k = Buffer.from('MZ'.padEnd(2000, 'x')), i2 = ok(await Y('video.upload', { id: v1.id, sha256: sha(k), boyut: k.length })); await fetch(i2.url, { method: 'PUT', headers: i2.headers, body: k });
  red(await Y('video.upload.done', { ...bilgi, id: v1.id, sha256: sha(k), boyut: k.length }), 415); assert.ok(!depo.has(`taslak/v${v1.id}/${sha(k)}.mp4`));
});

const cikti = path.join(C, 's'); let env;
const calis = (...a) => new Promise(r => { const p = spawn('python3', a, { cwd: KOK, env }); let e = ''; p.stderr.on('data', x => { e += x; }); p.stdout.on('data', () => {}); p.on('close', s => r({ s, e })); });
test('uçtan uca: panelde yayınlananlar ürün sayfalarına, Video Merkezi’ne, ana sayfaya ve sitemap’e işlenir', async () => {
  env = { ...process.env, VIDEO_KAYIT: path.join(T, 'k'), VIDEO_TASLAK: path.join(T, 't'), VIDEO_MEDYA: path.join(T, 'm') }; fs.mkdirSync(env.VIDEO_KAYIT);
  let r = await calis('tools/video.py', 'cek', B); assert.equal(r.s, 0, r.e); r = await calis('tools/video.py', 'onizleme', '--cikti', cikti); assert.equal(r.s, 0, r.e);
  const oku = f => fs.readFileSync(path.join(cikti, f), 'utf8');
  for (const f of ['index.html', 'videolar/index.html', 'sitemap.xml', 'llms.txt', 'urun/bd-g01-red/index.html', 'urun/bd-g08-prp/index.html']) assert.ok(oku(f).includes('/videolar/panel-videosu/'), f);
  assert.ok(oku('urun/bd-f01/index.html').includes('/videolar/mp4-videosu/'));
  const h = oku('videolar/panel-videosu/index.html'); assert.ok(h.includes('&lt;script&gt;alert(1)') && !h.includes('<script>alert(1)') && h.includes('<a href="/rehber/">rehber</a>')); assert.match(h, /content="index, follow/); assert.ok(!h.includes('GİZLİ'));
  assert.ok(oku('videolar/mp4-videosu/index.html').includes(`https://video.example.com/v${v2.id}/`)); assert.ok(!fs.readdirSync(path.join(cikti, 'video/mp4-videosu')).some(f => f.endsWith('.mp4')), 'MP4 siteye/depoya kopyalanmaz');
  const l = ok(await Y('videos')).rows; assert.deepEqual(JSON.parse(oku('videolar/surum.json')), Object.fromEntries(l.map(x => [x.slug, x.yayin_ozet])), 'panel yayındaki sürümü tanır');
  // yayından kaldırma: MP4 kapalı kovaya döner, diğer videonun ona bağlantısı üretimi durdurmaz
  ok(await Y('video.unpublish', { id: v1.id })); r = await calis('tools/video.py', 'cek', B); assert.equal(r.s, 0, r.e); r = await calis('tools/video.py', 'onizleme', '--cikti', cikti); assert.equal(r.s, 0, r.e);
  for (const f of ['videolar/index.html', 'sitemap.xml', 'urun/bd-g01-red/index.html']) assert.ok(!oku(f).includes('panel-videosu'), f);
  ok(await Y('video.unpublish', { id: v2.id })); assert.ok([...depo.keys()].some(k => k.startsWith(`taslak/v${v2.id}/`)) && ![...depo.keys()].some(k => k.startsWith('yayin/')));
});

test('üretici: toplu kaldırma ve ulaşılamayan panel siteyi boşaltmaz', async () => {
  for (let i = 0; i < 4; i++) fs.writeFileSync(path.join(env.VIDEO_KAYIT, `p${i}.json`), JSON.stringify({ id: 'panel-9' + i, slug: 'p' + i }));
  let r = await calis('tools/video.py', 'cek', B); assert.equal(r.s, 1); assert.match(r.e, /beklenmedik/); assert.ok(fs.existsSync(path.join(env.VIDEO_KAYIT, 'p0.json')));
  r = await calis('tools/video.py', 'cek', 'http://127.0.0.1:9'); assert.equal(r.s, 1); assert.match(r.e, /okunamadı/); assert.ok(fs.existsSync(path.join(env.VIDEO_KAYIT, 'p0.json')));
});

test('yedek: videolar yedeğe girer; video içermeyen eski yedek mevcut videoları silmez', async () => {
  const { yedekVerisi, geriYukle } = await import('../api/_lib/yedek.js'); const y = JSON.parse(JSON.stringify(await yedekVerisi()));
  assert.equal(y.tables.videos.length, 2); assert.equal(y.tables.video_kapak.length, 6); const say = async () => (await raw.query('SELECT count(*)::int n FROM videos')).rows[0].n;
  await raw.query('TRUNCATE videos CASCADE'); await geriYukle(y); assert.equal(await say(), 2); assert.equal(ok(await Y('video.cover', null, { id: v1.id, ad: y.tables.video_kapak[0].ad })).length > 5, true);
  const eski = structuredClone(y); delete eski.tables.videos; delete eski.tables.video_kapak; await geriYukle(eski); assert.equal(await say(), 2);
  ok(await Y('video.delete', { id: v2.id })); assert.equal(ok(await Y('videos')).rows.length, 1); assert.ok(![...depo.keys()].some(k => k.startsWith(`taslak/v${v2.id}/`)));
});
}
