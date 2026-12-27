// Video Merkezi üreticisi: yayın kilidi, taslak yalıtımı, sitemap/yapılandırılmış veri, geri alma. Veritabanı gerekmez.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const KOK = fileURLToPath(new URL('../', import.meta.url));
const SLUG = 'ornek-video';
const SITE = 'https://www.koseisguvenligi.com';
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'video-test-'));
fs.mkdirSync(path.join(KOK, 'test-out'), { recursive: true });
const CIKTI = fs.mkdtempSync(path.join(KOK, 'test-out', 'video-test-'));
test.after(() => { fs.rmSync(T, { recursive: true, force: true }); fs.rmSync(CIKTI, { recursive: true, force: true }); });

const asil = JSON.parse(fs.readFileSync(path.join(KOK, `content/video/ornek/${SLUG}.json`), 'utf8'));
const { ozgun_ad: _, ...acikMedya } = asil.medya;
let n = 0;
function ortam(...kayitlar) { // kayıtlar + sahte medya dosyaları
  const d = path.join(T, String(n++)), env = { ...process.env, VIDEO_KAYIT: path.join(d, 'k'), VIDEO_TASLAK: path.join(d, 't'), VIDEO_MEDYA: path.join(d, 'm'), VIDEO_BUGUN: '2027-01-15' };
  for (const k of [env.VIDEO_KAYIT, env.VIDEO_TASLAK]) fs.mkdirSync(k, { recursive: true });
  for (const v of kayitlar) {
    fs.writeFileSync(path.join(v.durum === 'yayinda' ? env.VIDEO_KAYIT : env.VIDEO_TASLAK, v.slug + '.json'), JSON.stringify(v));
    fs.mkdirSync(path.join(env.VIDEO_MEDYA, v.slug), { recursive: true });
    for (const k of ['video', 'video_mobil', 'kapak', 'kapak_kucuk', 'kapak_paylasim']) if (v.medya[k]) fs.writeFileSync(path.join(env.VIDEO_MEDYA, v.slug, v.medya[k]), 'x');
  }
  return env;
}
const calis = (env, ...a) => spawnSync('python3', ['tools/video.py', ...a], { cwd: KOK, env, encoding: 'utf8' });
const kopya = (o = {}) => ({ ...structuredClone(asil), ...o });
const onayli = (o = {}) => kopya({ durum: 'yayinda', yayin_tarihi: '2027-01-10', onay_bekleyenler: undefined, ic_notlar: undefined, medya: acikMedya, teknik_onay: { tarih: '2027-01-10', ozet: asil.medya.ozgun_sha256 }, ...o });
const oku = f => fs.readFileSync(path.join(CIKTI, 's', f), 'utf8');
const uret = env => { const r = calis(env, 'onizleme', '--cikti', path.join(CIKTI, 's')); assert.equal(r.status, 0, r.stderr); };
const ld = h => JSON.parse(h.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'];

test('yayın kilidi: onaysız, onay bekleyen veya onaydan sonra değişmiş video yayınlanamaz', () => {
  for (const [v, re] of [
    [onayli({ teknik_onay: null }), /teknik onay yok/],
    [onayli({ onay_bekleyenler: ['bekleyen madde'] }), /onay bekleyen madde/],
    [onayli({ medya: { ...acikMedya, ozgun_sha256: 'degisti' } }), /onaydan sonra değişmiş/],
    [onayli({ yayin_tarihi: '2027-02-01' }), /ileri tarihli/],
  ]) { const r = calis(ortam(v), 'kontrol'); assert.equal(r.status, 1); assert.match(r.stderr, re); }
  const r = calis(ortam(kopya({ onay_bekleyenler: ['bekleyen madde'] })), 'onayla', SLUG, '--onaylayan', 'X');
  assert.equal(r.status, 1, 'onayla komutu bekleyen madde varken çalışmamalı');
  assert.equal(calis(ortam(onayli()), 'kontrol').status, 0);
});

test('hatalı kayıtlar reddedilir', () => {
  for (const [v, re] of [
    [kopya({ urunler: ['BD-YOK99'] }), /katalogda olmayan ürün kodu/],
    [kopya({ kategori: 'yok' }), /bilinmeyen kategori/],
    [kopya({ seo_aciklama: 'kısa' }), /seo_aciklama/],
    [kopya({ ilgili_videolar: ['yok'] }), /ilgili video yok/],
    [kopya({ kaynak: { tur: 'youtube', id: '"><script>' } }), /YouTube/],
    [kopya({ anlatim: ['<img src=x onerror=alert(1)>'] }), /izin verilmeyen HTML/],
    [kopya({ anlatim: ['<a href="javascript:alert(1)">x</a>'] }), /izin verilmeyen HTML/],
    [kopya({ ozet: '</script><script>' }), /düz metin/],
    [kopya({ kaynak: { tur: 'url', url: 'http://ornek.com/a.mp4' } }), /https/],
    [kopya({ medya: { ...asil.medya, kapak: '../../index.html' } }), /geçersiz dosya adı/],
  ]) { const r = calis(ortam(v), 'kontrol'); assert.equal(r.status, 1); assert.match(r.stderr, re); }
});

test('onayla: açık klasöre yalnızca temiz kopya yazılır; yayından kaldırınca silinir', () => {
  const env = ortam(kopya({ onay_bekleyenler: [], ic_notlar: 'iç değerlendirme' })), f = path.join(env.VIDEO_KAYIT, SLUG + '.json');
  assert.equal(calis(env, 'onayla', SLUG, '--onaylayan', 'Gizli Uzman Adı').status, 0);
  const t = fs.readFileSync(f, 'utf8');
  for (const x of ['Gizli Uzman', 'iç değerlendirme', 'onay_bekleyenler', 'ic_notlar', 'ozgun_ad']) assert.ok(!t.includes(x), x);
  assert.equal(calis(env, 'kontrol').status, 0);
  assert.equal(calis(env, 'yayindan-kaldir', SLUG).status, 0); assert.ok(!fs.existsSync(f));
  // taslak ya da iç bilgi elle açık klasöre konursa üretim durur
  for (const v of [kopya(), onayli({ ic_notlar: 'x' }), onayli({ teknik_onay: { onaylayan: 'X', tarih: '2027-01-10', ozet: asil.medya.ozgun_sha256 } })]) {
    const e = ortam(); fs.writeFileSync(path.join(e.VIDEO_KAYIT, SLUG + '.json'), JSON.stringify(v));
    const r = calis(e, 'uret'); assert.equal(r.status, 1); assert.match(r.stderr, /iç bilgi/);
  }
});

test('herkese açık depoda taslak, özgün video veya iç not yok', () => {
  const git = spawnSync('git', ['ls-files', '-co', '--exclude-standard', 'content/video', 'video'], { cwd: KOK, encoding: 'utf8' }).stdout.split('\n').filter(Boolean);
  assert.deepEqual(git.filter(f => /^content\/video\/(taslaklar|medya)\/|\.(mp4|mov|webm)$/.test(f) && !f.startsWith('video/')), []);
  const taslak = path.join(KOK, 'content/video/taslaklar');
  for (const s of fs.existsSync(taslak) ? fs.readdirSync(taslak).map(f => f.replace('.json', '')) : []) {
    if (fs.existsSync(path.join(KOK, `content/video/kayitlar/${s}.json`))) continue;
    assert.ok(!fs.existsSync(path.join(KOK, 'videolar', s)) && !fs.existsSync(path.join(KOK, 'video', s)), s);
    for (const f of ['sitemap.xml', 'llms.txt', 'index.html']) assert.ok(!fs.readFileSync(path.join(KOK, f), 'utf8').includes(s), f);
  }
});

test('taslak önizlemesi: noindex, sitemap ve llms.txt dışında', () => {
  uret(ortam(kopya()));
  for (const f of [`videolar/${SLUG}/index.html`, 'videolar/index.html']) assert.match(oku(f), /<meta name="robots" content="noindex, nofollow">/);
  assert.ok(!oku('sitemap.xml').includes('/videolar/')); assert.ok(!oku('llms.txt').includes('/videolar/'));
});

test('yayında: sayfalar, yapılandırılmış veri, sitemap, ürün ve ana sayfa bölümleri', () => {
  const uzun = onayli({ id: 'v2', slug: 'ikinci-video', baslik: 'İkinci Video', kategori: 'vana-kilitleme', urunler: ['BD-F01'], renk_varyantlari: false, ilgili_urunler: [], ana_sayfada: false, medya: { ...acikMedya, sure: 75 } });
  uret(ortam(onayli(), uzun));
  const h = oku(`videolar/${SLUG}/index.html`), yol = `${SITE}/videolar/${SLUG}/`;
  assert.equal((h.match(/<h1/g) || []).length, 1);
  assert.ok(h.includes(`<link rel="canonical" href="${yol}">`) && h.includes(`<meta property="og:url" content="${yol}">`));
  assert.match(h, /<meta name="robots" content="index, follow/);
  assert.match(h, /<video controls playsinline preload="none"/); assert.ok(!/autoplay/.test(h));
  assert.ok(h.includes('temsili bir animasyondur'));
  const g = ld(h), v = g.find(x => x['@type'] === 'VideoObject');
  assert.ok(g.some(x => x['@type'] === 'BreadcrumbList'));
  assert.equal(v.duration, 'PT29S'); assert.equal(v.uploadDate, '2027-01-10T09:00:00+03:00');
  for (const u of [v.contentUrl, ...v.thumbnailUrl]) assert.ok(fs.existsSync(path.join(CIKTI, 's', u.replace(SITE, ''))), u);
  assert.equal(v.hasPart, undefined, '30 saniyeden kısa videoda Clip olmamalı');
  const v2 = ld(oku('videolar/ikinci-video/index.html')).find(x => x['@type'] === 'VideoObject');
  assert.equal(v2.duration, 'PT1M15S'); assert.equal(v2.hasPart.length, asil.adimlar.length);
  const m = oku('videolar/index.html');
  assert.equal((m.match(/<article class="vc"/g) || []).length, 2);
  assert.deepEqual([...m.matchAll(/data-f="([^"]+)"/g)].map(x => x[1]), ['all', 'emniyet-asma-kilitleri', 'vana-kilitleme'], 'boş kategori gösterilmez');
  const s = oku('sitemap.xml');
  assert.equal((s.match(/<video:video>/g) || []).length, 2); assert.ok(s.includes('xmlns:video=')); assert.ok(s.includes(`<loc>${yol}</loc>`));
  assert.match(oku('llms.txt'), /## Video Merkezi\n[\s\S]*\n## Blog\n/);
  assert.ok(!/Disallow: \/video/.test(oku('robots.txt')));
  for (const u of ['bd-g01-red', 'bd-g02-ylw', 'bd-g08-prp', 'bd-f01']) {
    const p = oku(`urun/${u}/index.html`), once = fs.readFileSync(path.join(KOK, `urun/${u}/index.html`), 'utf8');
    assert.equal((p.match(/id="urun-videosu"/g) || []).length, 1, u);
    for (const re of [/<link rel="canonical"[^>]*>/, /<title>.*?<\/title>/, /<table class="spec">.*?<\/table>/s, /<script type="application\/ld\+json">.*?<\/script>/s, /<div class="buy">.*?<\/div>/s]) assert.equal(p.match(re)[0], once.match(re)[0], `${u} ${re}`);
  }
  assert.ok(!oku('urun/bd-g11-red/index.html').includes('urun-videosu'), 'videosu olmayan üründe bölüm yok');
  const a = oku('index.html'); assert.ok(a.includes('id="videolar"')); assert.ok(!a.includes('İkinci Video'), 'ana_sayfada: false');
  // menü ve alt bilgi bağlantısı her sayfada bir kez
  for (const f of ['index.html', 'katalog/index.html', 'blog/index.html', 'hakkimizda/index.html']) assert.equal((oku(f).match(/>Video Merkezi<\/a>/g) || []).length, 2, f);
  assert.ok(!oku('yonetim/index.html').includes('Video Merkezi'));
});

test('tekrar çalıştırma aynı sonucu verir; video yayından kalkınca sayfalar ilk hâline döner', () => {
  const env = ortam(onayli()); uret(env);
  const kod = `
import sys,glob,os,hashlib,re
sys.path.insert(0,'tools')
import video as V
k=sys.argv[1]
oz=lambda norm=False:{os.path.relpath(f,k):hashlib.md5(re.sub(rb'site\\.css\\?v=[0-9a-f]{8}',b'',open(f,'rb').read()) if norm else open(f,'rb').read()).hexdigest() for u in ('html','xml','txt') for f in glob.glob(k+'/**/*.'+u,recursive=True)}
kat=V.katalog(k);vs=V.yukle(kat);a=oz();V.isle(k,vs,kat);assert a==oz(),'tekrar üretim farklı'
V.isle(k,[],kat);s=oz(True)
for f,h in s.items():
    p=os.path.join(V.KOK,f);b=V.temizle(V.oku(p)) if f.endswith('html') else V.oku(p)
    if ${fs.existsSync(path.join(KOK, 'videolar')) ? 'not f.endswith("html")' : 'False'}: continue
    assert h==hashlib.md5(re.sub(rb'site\\.css\\?v=[0-9a-f]{8}',b'',b.encode())).hexdigest(),f
assert not os.path.exists(k+'/videolar') and not os.path.exists(k+'/video')
print(len(s))`;
  const r = spawnSync('python3', ['-c', kod, path.join(CIKTI, 's')], { cwd: KOK, env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr); assert.ok(+r.stdout > 400);
});

test('YouTube kaydı: üçüncü taraf oynatıcı sayfaya otomatik eklenmez; onay video kimliğine bağlıdır', () => {
  const yt = (id, onay) => onayli({ kaynak: { tur: 'youtube', id }, teknik_onay: { tarih: '2027-01-10', ozet: 'youtube:' + onay } });
  uret(ortam(yt('abcdefghijk', 'abcdefghijk')));
  const h = oku(`videolar/${SLUG}/index.html`);
  assert.ok(!/<iframe/.test(h) && h.includes('data-yt="abcdefghijk"'));
  assert.equal(ld(h).find(x => x['@type'] === 'VideoObject').embedUrl, 'https://www.youtube-nocookie.com/embed/abcdefghijk');
  const r = calis(ortam(yt('abcdefghijk', 'baskavideo1')), 'kontrol'); assert.equal(r.status, 1); assert.match(r.stderr, /onaydan sonra değişmiş/);
});

test('dış depodaki MP4: dosya siteye kopyalanmaz, YouTube bağlantısı ek olarak gösterilir', () => {
  const url = 'https://video.ornek.com/a/1080.mp4';
  uret(ortam(onayli({ kaynak: { tur: 'url', url, url_mobil: 'https://video.ornek.com/a/720.mp4' }, youtube: 'abcdefghijk' })));
  const h = oku(`videolar/${SLUG}/index.html`), v = ld(h).find(x => x['@type'] === 'VideoObject');
  assert.ok(h.includes(`<source src="${url}" type="video/mp4">`) && h.includes('720.mp4" type="video/mp4" media="(max-width:760px)"'));
  assert.equal(v.contentUrl, url); assert.equal(v.sameAs, 'https://www.youtube.com/watch?v=abcdefghijk');
  assert.ok(h.includes('YouTube’da izle') && !/<iframe/.test(h));
  assert.deepEqual(fs.readdirSync(path.join(CIKTI, 's/video', SLUG)).filter(f => f.endsWith('.mp4')), []);
});
