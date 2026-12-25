// Web talebi son kontroller: önizleme/üretim veritabanı ayrımı, yönetici e-posta bildirimi, boyut sınırları,
// sıkıştırılmış/zararlı dosyalar, tekrarlanan gönderimler, büyük yedeklerin parçalı indirme ve geri yüklemesi.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import pg from 'pg';

const URL_ = process.env.TEST_DATABASE_URL;
if (!URL_) { test('TEST_DATABASE_URL yok — atlandı', { skip: true }, () => {}); }
else {
process.env.DATABASE_URL = URL_;
process.env.WEB_TALEP_FORMU = 'acik';
for (const k of ['VERCEL', 'VERCEL_ENV', 'PREVIEW_DATABASE_URL']) delete process.env[k];
const F = new URL('./fixtures/', import.meta.url);
const { default: admin } = await import('../api/admin.js');
const { default: talep } = await import('../api/teklif-talebi.js');
const db = await import('../api/_lib/db.js');
const { hashPassword } = await import('../api/_lib/auth.js');
const { bildirimIcerigi } = await import('../api/_lib/bildirim.js');
const { PARCA } = await import('../api/_lib/yedek.js');

const raw = new pg.Client({ connectionString: URL_ }); await raw.connect();
await raw.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');

// --- basit SMTP alıcısı (yerel test; gerçek e-posta gönderilmez) ---
const gelen = [];
let smtpKapali = false;
const smtp = net.createServer(s => {
  if (smtpKapali) return s.destroy();
  let veri = false, buf = '', msg = { rcpt: [], data: '' };
  const yaz = t => s.write(t + '\r\n');
  yaz('220 test ESMTP');
  s.on('data', d => {
    buf += d.toString('latin1');
    let i;
    while ((i = buf.indexOf('\r\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 2);
      if (veri) { if (line === '.') { veri = false; gelen.push(msg); msg = { rcpt: [], data: '' }; yaz('250 tamam'); } else msg.data += line.replace(/^\.\./, '.') + '\n'; continue; }
      const u = line.toUpperCase();
      if (u.startsWith('EHLO')) { s.write('250-test\r\n250-AUTH PLAIN LOGIN\r\n250 8BITMIME\r\n'); }
      else if (u.startsWith('AUTH PLAIN')) yaz('235 ok');
      else if (u.startsWith('MAIL FROM')) { msg.from = line; yaz('250 ok'); }
      else if (u.startsWith('RCPT TO')) { msg.rcpt.push(line.slice(8)); yaz('250 ok'); }
      else if (u === 'DATA') { veri = true; yaz('354 devam'); }
      else if (u === 'QUIT') { yaz('221 bye'); s.end(); }
      else yaz('250 ok');
    }
  });
});
await new Promise(r => smtp.listen(0, '127.0.0.1', r));
const smtpEnv = { SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.address().port), SMTP_USER: 'bildirim@test.local', SMTP_PASS: 'x', SMTP_TLS_ZORUNLU: '0', TALEP_BILDIRIM_ALICI: 'yonetici@test.local' };
const envAyarla = o => { for (const k of Object.keys(smtpEnv)) delete process.env[k]; Object.assign(process.env, o); };

let server, host;
test.before(async () => {
  server = http.createServer((req, res) => req.url.startsWith('/api/teklif-talebi') ? talep(req, res) : admin(req, res));
  await new Promise(r => server.listen(0, r)); host = `127.0.0.1:${server.address().port}`;
  await fetch(`http://${host}/api/admin?r=auth.me`);
  await raw.query(`INSERT INTO users(email,name,role,pass_hash) VALUES ('yonetici@test.local','Yönetici','yonetici',$1)`, [hashPassword('GucluSifre123')]);
});
test.after(async () => { server.close(); smtp.close(); await db.closePool(); await raw.end(); envAyarla({}); });

let cookie = '';
async function api(r, { body, params } = {}) {
  const res = await fetch(`http://${host}/api/admin/?${new URLSearchParams({ r, ...(params || {}) })}`, { method: body ? 'POST' : 'GET',
    headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json', 'x-kose-yonetim': '1' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const ct = res.headers.get('content-type') || '';
  return { status: res.status, headers: res.headers, data: ct.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
}
let ipSay = 0;
const FORM = () => ({ firma: 'Kuzeyhan Gıda Makina A.Ş.', yetkili: 'Mert Yalçın', telefon: '0216 555 01 18', eposta: 'satinalma@kuzeyhan.example', aciklama: 'Test ' + Math.random(), kvkk: true, web: '', t0: Date.now() - 60000 });
function govde(form, dosyalar = [], sepet = []) {
  const bas = Buffer.from(JSON.stringify({ form, sepet, files: dosyalar.map(d => ({ name: d.name, size: d.data.length })) }));
  const n = Buffer.alloc(4); n.writeUInt32BE(bas.length);
  return Buffer.concat([n, bas, ...dosyalar.map(d => d.data)]);
}
async function gonder(buf, ip = `10.9.${Math.floor(++ipSay / 200)}.${ipSay % 200}`) {
  const t = Date.now();
  const res = await fetch(`http://${host}/api/teklif-talebi`, { method: 'POST', body: buf, headers: { 'content-type': 'application/octet-stream', 'x-forwarded-for': ip, 'x-kose-talep': '1', origin: `http://${host}` } });
  return { status: res.status, data: await res.json(), sure: Date.now() - t };
}
const pdf = { name: 'liste.pdf', data: fs.readFileSync(new URL('hisar-benzeri.pdf', F)) };
const png = { name: 'foto.png', data: fs.readFileSync(new URL('ornek-gorsel.png', F)) };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kose-bomba-'));
execFileSync('python3', ['-I', '-c', `
import zipfile, zlib, sys
d=sys.argv[1]
with zipfile.ZipFile(d+'/bomba.xlsx','w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    z.writestr('[Content_Types].xml','<Types/>'); z.writestr('xl/workbook.xml','<workbook/>')
    z.writestr('xl/worksheets/sheet1.xml','<worksheet><sheetData>'+'<row><c t="inlineStr"><is><t>BD-G01-RED 5</t></is></c></row>'*4_000_000+'</sheetData></worksheet>')
akim=zlib.compress(b'BT /F1 9 Tf 20 800 Td (BD-G01-RED 5 adet) Tj ET\\n'*3_000_000,9)
objs=[b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',b'<< /Length %d /Filter /FlateDecode >>\\nstream\\n'%len(akim)+akim+b'\\nendstream',b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
out=b'%PDF-1.4\\n'; ofs=[]
for i,o in enumerate(objs,1): ofs.append(len(out)); out+=b'%d 0 obj\\n'%i+o+b'\\nendobj\\n'
x=len(out); out+=b'xref\\n0 6\\n0000000000 65535 f \\n'+b''.join(b'%010d 00000 n \\n'%o for o in ofs)+b'trailer\\n<< /Size 6 /Root 1 0 R >>\\nstartxref\\n%d\\n%%%%EOF\\n'%x
open(d+'/bomba.pdf','wb').write(out)
`, tmp]);
const bombaXlsx = { name: 'liste.xlsx', data: fs.readFileSync(path.join(tmp, 'bomba.xlsx')) };
const bombaPdf = { name: 'teklif.pdf', data: fs.readFileSync(path.join(tmp, 'bomba.pdf')) };

// ---------------------------------------------------------------------------------------------
test('önizleme dağıtımı üretim veritabanı adresini hiçbir koşulda kullanmaz', () => {
  const U = 'postgresql://ep-cool-123.eu-central-1.aws.neon.tech/neondb?sslmode=require';
  const UP = 'postgresql://ep-cool-123-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require';
  const T = 'postgresql://ep-test-999.eu-central-1.aws.neon.tech/neondb?sslmode=require';
  assert.equal(db.baglantiAdresi({ VERCEL: '1', VERCEL_ENV: 'production', DATABASE_URL: U, PREVIEW_DATABASE_URL: T }), U);
  assert.throws(() => db.baglantiAdresi({ VERCEL: '1', VERCEL_ENV: 'preview', DATABASE_URL: U }), e => e.status === 503 && /PREVIEW_DATABASE_URL tanımlı değil/.test(e.message));
  assert.throws(() => db.baglantiAdresi({ VERCEL: '1', VERCEL_ENV: 'preview', DATABASE_URL: U, PREVIEW_DATABASE_URL: UP }), e => e.status === 503 && /üretim/.test(e.message), 'pooler adresiyle gizlenmiş üretim');
  assert.throws(() => db.baglantiAdresi({ VERCEL: '1', VERCEL_ENV: 'development', DATABASE_URL: U }), e => e.status === 503);
  assert.equal(db.baglantiAdresi({ VERCEL: '1', VERCEL_ENV: 'preview', DATABASE_URL: U, PREVIEW_DATABASE_URL: T }), T);
  assert.equal(db.baglantiAdresi({ DATABASE_URL: URL_ }), URL_, 'yerel geliştirme');
});

test('başka ortama ait veritabanında şemaya HİÇ dokunulmaz (değişiklik öncesi kontrol)', async () => {
  await fetch(`http://${host}/api/admin?r=auth.me`);
  await raw.query(`DROP TABLE IF EXISTS backup_upload_parts; DROP TABLE IF EXISTS backup_transfers`);
  await raw.query(`UPDATE meta SET value='"uretim"' WHERE key='ortam'`);
  await db.closePool();
  await assert.rejects(db.migrate(), e => e.status === 503 && /Hiçbir değişiklik yapılmadı/.test(e.message));
  assert.equal((await raw.query(`SELECT to_regclass('backup_transfers') t`)).rows[0].t, null, 'şema değiştirilmedi');
  const r = await fetch(`http://${host}/api/teklif-talebi`, { method: 'POST', body: govde(FORM(), [png]), headers: { 'content-type': 'application/octet-stream', 'x-kose-talep': '1', origin: `http://${host}` } });
  assert.equal(r.status, 503);
  await raw.query(`UPDATE meta SET value='"test"' WHERE key='ortam'`);
  await db.closePool();
  await db.migrate();
  assert.notEqual((await raw.query(`SELECT to_regclass('backup_transfers') t`)).rows[0].t, null);
});

test('yönetici e-posta bildirimi: yalnızca ayardaki adrese, belge/iletişim bilgisi olmadan; müşteriye e-posta yok', async () => {
  envAyarla(smtpEnv); gelen.length = 0;
  const r = await gonder(govde(FORM(), [pdf, png]));
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(gelen.length, 1);
  const m = gelen[0];
  assert.deepEqual(m.rcpt.map(x => x.replace(/[<>\s]/g, '')), ['yonetici@test.local']);
  assert.ok(!m.data.includes('satinalma@kuzeyhan.example') && !/0216|555 01 18/.test(m.data), 'müşteri e-posta/telefonu e-postada yok');
  assert.ok(!/Content-Disposition: attachment|application\/pdf|image\/png/i.test(m.data), 'ek dosya yok');
  assert.match(m.data, new RegExp(r.data.ref));
  assert.match(m.data, /Auto-Submitted: auto-generated/);
  const a = (await raw.query(`SELECT action FROM audit_log WHERE detail->>'ref'=$1 ORDER BY id`, [r.data.ref])).rows.map(x => x.action);
  assert.deepEqual(a, ['web_talebi_alindi', 'web_talebi_bildirildi']);
  // başlık enjeksiyonu: firma adındaki satır sonları konu satırına geçmez
  const ic = bildirimIcerigi({ id: 1, ref: 'KT-1', firma: 'A\r\nBcc: kotu@x.com', yetkili: 'B C', dosyaSayisi: 0, sepetSayisi: 0, satirSayisi: 0 });
  assert.ok(!/[\r\n]/.test(ic.subject)); assert.ok(!ic.html.includes('<script'));
});

test('bildirim ayarsız veya SMTP erişilemezken talep yine kaydedilir ve referans verilir', async () => {
  envAyarla({});
  const r1 = await gonder(govde(FORM(), [png]));
  assert.equal(r1.status, 200);
  assert.equal((await raw.query(`SELECT count(*)::int n FROM audit_log WHERE action='web_talebi_bildirim_ayarsiz' AND detail->>'ref'=$1`, [r1.data.ref])).rows[0].n, 1);
  envAyarla(smtpEnv); smtpKapali = true;
  const r2 = await gonder(govde(FORM(), [png]));
  smtpKapali = false;
  assert.equal(r2.status, 200); assert.ok(r2.sure < 15000);
  assert.equal((await raw.query(`SELECT count(*)::int n FROM audit_log WHERE action='web_talebi_bildirim_hatasi' AND detail->>'ref'=$1`, [r2.data.ref])).rows[0].n, 1);
  envAyarla({});
});

test('boyut sınırı: 4,2 MB altı kabul, üstü veritabanına dokunmadan 413; dosya başına 4 MB', async () => {
  const say = async () => (await raw.query(`SELECT count(*)::int n FROM requests`)).rows[0].n;
  const once = await say();
  const buyukPng = { name: 'buyuk.png', data: Buffer.concat([png.data.subarray(0, 8), crypto.randomBytes(Math.floor(4.1 * 1024 * 1024) - 8)]) };
  const iyi = govde(FORM(), [buyukPng]);
  assert.ok(iyi.length < 4.2 * 1024 * 1024 && iyi.length > 4.1 * 1024 * 1024);
  assert.equal((await gonder(iyi)).status, 413, '4,1 MB tek dosya, dosya başına 4 MB sınırını aşar');
  const ikiDosya = govde(FORM(), [{ name: 'a.png', data: Buffer.concat([png.data.subarray(0, 8), crypto.randomBytes(2.05 * 1024 * 1024)]) }, { name: 'b.png', data: Buffer.concat([png.data.subarray(0, 8), crypto.randomBytes(2.05 * 1024 * 1024)]) }]);
  assert.ok(ikiDosya.length > 4.1 * 1024 * 1024 && ikiDosya.length < 4.2 * 1024 * 1024);
  const r = await gonder(ikiDosya); assert.equal(r.status, 200, JSON.stringify(r.data));
  const fazla = govde(FORM(), [{ name: 'a.png', data: Buffer.concat([png.data.subarray(0, 8), crypto.randomBytes(2.2 * 1024 * 1024)]) }, { name: 'b.png', data: Buffer.concat([png.data.subarray(0, 8), crypto.randomBytes(2.2 * 1024 * 1024)]) }]);
  assert.equal((await gonder(fazla)).status, 413);
  assert.equal(await say(), once + 1);
});

test('sıkıştırma bombası Excel/PDF: sunucu kilitlenmez, talep kaydedilir, dosya "elle incele" notu alır', async () => {
  const r = await gonder(govde(FORM(), [bombaXlsx, bombaPdf, pdf]));
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(r.sure < 45000, `süre ${r.sure} ms`);
  const f = (await raw.query(`SELECT f.filename, f.kind, f.lines, f.note FROM request_files f JOIN requests q ON q.id=f.request_id WHERE q.ref_no=$1 ORDER BY position`, [r.data.ref])).rows;
  assert.equal(f.length, 3);
  assert.match(f[0].note, /Otomatik analiz yapılamadı/); assert.match(f[1].note, /Otomatik analiz yapılamadı/);
  assert.equal(f[2].lines, 7, 'normal PDF yine okundu');
  // ana işlem yanıt vermeye devam ediyor
  assert.equal((await fetch(`http://${host}/api/admin?r=auth.me`)).status, 401);
});

test('zararlı dosya denemeleri reddedilir: gzip/zip, HTML, yürütülebilir, SVG, makrolu Excel, bozuk gövde', async () => {
  const k = async (name, data) => (await gonder(govde(FORM(), [{ name, data }]))).status;
  assert.equal(await k('liste.pdf', zlib.gzipSync(Buffer.from('%PDF-1.4 x'))), 415, 'gzip, .pdf adıyla');
  assert.equal(await k('liste.xlsx', fs.readFileSync(new URL('karisik-talep.xlsx', F)).subarray(0, 30)), 415, 'yarım zip');
  assert.equal(await k('foto.png', Buffer.from('<html><script>alert(1)</script></html>')), 415, 'HTML, .png adıyla');
  assert.equal(await k('foto.jpg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>')), 415, 'SVG');
  assert.equal(await k('a.exe', Buffer.from('MZ\x90\x00' + 'x'.repeat(100))), 415);
  assert.equal(await k('liste.csv', Buffer.concat([Buffer.from('kod;adet\n'), Buffer.from([0, 1, 2, 0xff, 0xfe])])), 415, 'ikili veri .csv adıyla');
  assert.equal(await k('liste.xlsx', Buffer.from('PK\x03\x04 xl/workbook.xml ... xl/vbaProject.bin')), 415, 'makrolu');
  // başlık uzunluğunu yanlış bildiren gövde
  const kotu = Buffer.alloc(16); kotu.writeUInt32BE(0xffffffff);
  assert.equal((await gonder(kotu)).status, 400);
  // dosya boyutlarını yanlış bildiren başlık
  const b = Buffer.from(JSON.stringify({ form: FORM(), files: [{ name: 'a.png', size: 999999 }] })); const n = Buffer.alloc(4); n.writeUInt32BE(b.length);
  assert.equal((await gonder(Buffer.concat([n, b, png.data]))).status, 400);
});

test('PDF içindeki JavaScript çalıştırılamaz: panelde sandbox + indirme başlıklarıyla sunulur', async () => {
  const js = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog /OpenAction << /S /JavaScript /JS (app.alert\\(1\\)) >> >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n<html><script>alert(1)</script></html>');
  const r = await gonder(govde(FORM(), [{ name: '<img src=x onerror=alert(1)>.pdf', data: js }]));
  assert.equal(r.status, 200);
  const f = (await raw.query(`SELECT f.id, f.filename FROM request_files f JOIN requests q ON q.id=f.request_id WHERE q.ref_no=$1`, [r.data.ref])).rows[0];
  assert.ok(!/[<>]/.test(f.filename), f.filename);
  await api('auth.login', { body: { email: 'yonetici@test.local', password: 'GucluSifre123' } });
  const a = await api('request.attachment', { params: { id: f.id } });
  assert.equal(a.status, 200); assert.equal(a.headers.get('content-type'), 'application/pdf');
  assert.match(a.headers.get('content-security-policy'), /sandbox/); assert.match(a.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(a.headers.get('x-content-type-options'), 'nosniff');
});

test('tekrarlanan gönderim: aynı içerik 30 dk içinde ikinci kez kaydedilmez (çift tıklama dahil), aynı referans döner', async () => {
  const form = FORM();
  const [a, b] = await Promise.all([gonder(govde(form, [pdf, pdf, png])), gonder(govde(form, [pdf, png]))]);
  assert.equal(a.status, 200); assert.equal(b.status, 200);
  assert.equal(a.data.ref, b.data.ref, 'eşzamanlı çift gönderim tek kayıt');
  const c = await gonder(govde({ ...form, t0: Date.now() - 90000 }, [png, pdf]));
  assert.equal(c.data.ref, a.data.ref, 'dosya sırası farklı, içerik aynı');
  assert.equal((await raw.query(`SELECT count(*)::int n FROM requests WHERE ref_no=$1`, [a.data.ref])).rows[0].n, 1);
  assert.equal((await raw.query(`SELECT count(*)::int n FROM request_files f JOIN requests q ON q.id=f.request_id WHERE q.ref_no=$1`, [a.data.ref])).rows[0].n, 2, 'aynı dosya iki kez seçildiyse bir kez saklanır');
  const d = await gonder(govde({ ...form, aciklama: 'farklı not' }, [pdf, png]));
  assert.notEqual(d.data.ref, a.data.ref, 'içerik değişince yeni talep');
  const bildirim = (await raw.query(`SELECT count(*)::int n FROM audit_log WHERE action LIKE 'web_talebi_bildirim%' AND detail->>'ref'=$1`, [a.data.ref])).rows[0].n;
  assert.equal(bildirim, 1, 'tekrar gönderimde yeni bildirim yok');
});

test('büyük yedek: dosyalar yedekler arasında tek kopya; parçalı indirme ve parçalı geri yükleme birebir', async () => {
  // ~36 MB dosyalı 12 web talebi (hız sınırını atlamak için doğrudan veritabanına)
  for (let i = 0; i < 12; i++) {
    const r = (await raw.query(`INSERT INTO requests(source, channel, ref_no, contact, title, status) VALUES ('web','web',$1,'{}', 'Yedek testi', 'inceleniyor') RETURNING id`, [`KT-YEDEK-${i}`])).rows[0];
    const veri = crypto.randomBytes(3 * 1024 * 1024);
    await raw.query(`INSERT INTO request_files(request_id, position, filename, mime, kind, size, sha256, data) VALUES ($1,1,'f.png','image/png','png',$2,$3,$4)`,
      [r.id, veri.length, crypto.createHash('sha256').update(veri).digest('hex'), veri]);
  }
  const ozet = async () => (await raw.query(`SELECT md5(string_agg(md5(data), '' ORDER BY id)) h, count(*)::int n, sum(size)::bigint s FROM request_files`)).rows[0];
  const once = await ozet(); assert.ok(Number(once.s) > 36e6);
  for (let i = 0; i < 3; i++) assert.equal((await api('backup.snapshot', { body: {} })).status, 200);
  const blob = (await raw.query(`SELECT count(*)::int n, sum(size)::bigint s FROM backup_blobs`)).rows[0];
  assert.ok(Number(blob.s) < Number(once.s) * 1.1, `üç yedek, dosyalar tek kopya (${blob.s} bayt)`);
  const yedekSatir = (await raw.query(`SELECT max(size) m FROM backups`)).rows[0].m;
  assert.ok(yedekSatir < 1024 * 1024, 'yedek satırı dosya içermiyor');
  assert.equal((await api('backup.export')).status, 413, 'tek parça indirme büyük yedekte reddedilir (Vercel yanıt sınırı)');
  // parçalı indirme (son veritabanı yedeğinden)
  const sid = (await raw.query(`SELECT max(id) id FROM backups`)).rows[0].id;
  const p = await api('backup.export.prepare', { body: { id: sid } });
  assert.equal(p.status, 200, JSON.stringify(p.data));
  const parcalar = [];
  for (let i = 0; i < p.data.parca; i++) {
    const x = await api('backup.export.part', { params: { token: p.data.token, i } });
    assert.equal(x.status, 200); assert.ok(x.data.length <= PARCA && x.data.length <= 4.5 * 1024 * 1024 - 1024);
    parcalar.push(x.data);
  }
  const dosya = Buffer.concat(parcalar);
  assert.equal(dosya.length, p.data.size);
  assert.equal(crypto.createHash('sha256').update(dosya).digest('hex'), p.data.sha256);
  assert.ok(!zlib.gunzipSync(dosya).toString().includes('"$ref"'), 'indirilen yedek kendi içinde tam');
  // başka kullanıcı / süresi dolmuş anahtar
  assert.equal((await api('backup.export.part', { params: { token: 'x'.repeat(24), i: 0 } })).status, 404);
  // veriyi boz, sonra parçalı yükleyip geri yükle
  await raw.query(`DELETE FROM request_files; DELETE FROM requests WHERE ref_no LIKE 'KT-YEDEK-%'`);
  const P = 2.5 * 1024 * 1024, n = Math.ceil(dosya.length / P); let token, enBuyukIstek = 0;
  for (let i = 0; i < n; i++) {
    const body = { token, i, n, data: dosya.subarray(i * P, (i + 1) * P).toString('base64') };
    enBuyukIstek = Math.max(enBuyukIstek, Buffer.byteLength(JSON.stringify(body)));
    const r = await api('backup.upload.part', { body }); assert.equal(r.status, 200, JSON.stringify(r.data)); token = r.data.token;
  }
  assert.ok(enBuyukIstek < 4.5 * 1024 * 1024, `en büyük yükleme isteği ${enBuyukIstek}`);
  assert.equal((await api('backup.import', { body: { upload: token, sha256: 'yanlis', confirm: 'GERİ YÜKLE' } })).status, 400, 'özet uyuşmazsa geri yükleme yok');
  const g = await api('backup.import', { body: { upload: token, sha256: crypto.createHash('sha256').update(dosya).digest('hex'), confirm: 'GERİ YÜKLE' } });
  assert.equal(g.status, 200, JSON.stringify(g.data));
  assert.deepEqual(await ozet(), once, 'dosyalar bayt bayt geri geldi');
  // veritabanı içi yedekten doğrudan geri yükleme de dosyaları getirir
  await raw.query(`DELETE FROM request_files`);
  assert.equal((await api('backup.import', { body: { snapshot_id: sid, confirm: 'GERİ YÜKLE' } })).status, 200);
  assert.deepEqual(await ozet(), once);
  // eski yedekler silindikçe artık kullanılmayan dosya kopyaları da temizlenir
  await raw.query(`DELETE FROM request_files WHERE id IN (SELECT id FROM request_files ORDER BY id LIMIT 6)`);
  for (let i = 0; i < 11; i++) await api('backup.snapshot', { body: {} });
  await raw.query(`DELETE FROM backups WHERE kind <> 'elle'`);
  await api('backup.snapshot', { body: {} });
  const kalan = (await raw.query(`SELECT count(*)::int n FROM backup_blobs`)).rows[0].n;
  const beklenen = (await raw.query(`SELECT count(DISTINCT h)::int n FROM (
      SELECT encode(sha256(data),'hex') h FROM request_files WHERE length(data) >= 32768
      UNION SELECT encode(sha256(file_data),'hex') FROM requests WHERE length(file_data) >= 32768
      UNION SELECT encode(sha256(data),'hex') FROM images WHERE length(data) >= 32768
      UNION SELECT encode(sha256(data),'hex') FROM documents WHERE length(data) >= 32768) x`)).rows[0].n;
  assert.equal(kalan, beklenen, 'yalnızca güncel verideki dosyaların kopyası kaldı; silinen 6 dosyanınki temizlendi');
  assert.equal((await raw.query(`SELECT count(*)::int n FROM backup_blobs b WHERE NOT EXISTS (SELECT 1 FROM request_files f WHERE f.sha256=b.sha256) AND b.size = 3145728`)).rows[0].n, 0);
});

test('form kapalıyken (varsayılan) herkese açık uç nokta hiçbir şey kaydetmez', async () => {
  const once = (await raw.query('SELECT count(*)::int n FROM requests')).rows[0].n;
  for (const deger of [undefined, '', 'kapali', 'ACIK', '1']) {
    if (deger === undefined) delete process.env.WEB_TALEP_FORMU; else process.env.WEB_TALEP_FORMU = deger;
    assert.equal((await gonder(govde(FORM(), [png]))).status, 404, String(deger));
  }
  process.env.WEB_TALEP_FORMU = 'acik';
  assert.equal((await raw.query('SELECT count(*)::int n FROM requests')).rows[0].n, once);
});

test('panelden deneme bildirimi: yalnızca yönetici, yalnızca ayardaki alıcıya, müşteri bilgisi yok', async () => {
  envAyarla(smtpEnv); gelen.length = 0;
  await api('auth.login', { body: { email: 'yonetici@test.local', password: 'GucluSifre123' } });
  const durum = await api('notify.status');
  assert.equal(durum.status, 200); assert.equal(durum.data.ayarli, true); assert.deepEqual(durum.data.alicilar, ['yonetici@test.local']);
  const r = await api('notify.test', { body: {} });
  assert.equal(r.status, 200); assert.equal(r.data.durum, 'gonderildi', JSON.stringify(r.data));
  assert.equal(gelen.length, 1); assert.deepEqual(gelen[0].rcpt.map(x => x.replace(/[<>\s]/g, '')), ['yonetici@test.local']);
  assert.match(gelen[0].data, /Deneme_bildirimi/); assert.ok(!/SMTP_PASS|password/i.test(JSON.stringify(r.data)));
  smtpKapali = true;
  const h = await api('notify.test', { body: {} }); smtpKapali = false;
  assert.equal(h.data.durum, 'hata');
  envAyarla({});
  assert.equal((await api('notify.test', { body: {} })).data.durum, 'ayarsiz');
  const c0 = cookie; cookie = '';
  assert.equal((await api('notify.test', { body: {} })).status, 401, 'oturumsuz');
  cookie = c0;
});


test('veri sorumlusu bilgileri panelden düzenlenir ve KVKK sayfası için herkese açık okunur (yalnızca yayın alanları)', async () => {
  await api('auth.login', { body: { email: 'yonetici@test.local', password: 'GucluSifre123' } });
  const c0 = cookie; cookie = '';
  const a = await api('site.firma');
  assert.equal(a.status, 200); assert.equal(a.data.ad, 'Köse İş Güvenliği'); assert.equal(a.data.kep, '');
  assert.ok(!('iban' in a.data) && !('vergi_no' in a.data) && !('whatsapp' in a.data), 'yalnızca yayın alanları');
  cookie = c0;
  const ay = (await api('settings')).data;
  const k = await api('settings.save', { body: { ...ay, firma: { ...ay.firma, ticari_unvan: 'Örnek Ticaret Ltd. Şti.', posta_kodu: '34 490', kep: 'ornek@hs01.kep.tr', mersis: '0123-4567-8901-2345' } } });
  assert.equal(k.status, 200, JSON.stringify(k.data));
  cookie = '';
  const b = (await api('site.firma')).data;
  assert.deepEqual([b.ticari_unvan, b.posta_kodu, b.kep, b.mersis], ['Örnek Ticaret Ltd. Şti.', '34490', 'ornek@hs01.kep.tr', '0123456789012345']);
  cookie = c0;
  await api('settings.save', { body: ay });
});

}
