// Web sitesinden teklif talebi: güvenlik, analiz, panel erişimi ve yedekleme testleri (gerçek Postgres).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import pg from 'pg';

const URL_ = process.env.TEST_DATABASE_URL;
if (!URL_) { test('TEST_DATABASE_URL yok — web talep testleri atlandı', { skip: true }, () => {}); }
else {
process.env.DATABASE_URL = URL_;
process.env.WEB_TALEP_FORMU = 'acik';
const F = new URL('./fixtures/', import.meta.url);
const { default: admin } = await import('../api/admin.js');
const { default: talep } = await import('../api/teklif-talebi.js');
const { closePool } = await import('../api/_lib/db.js');
const { hashPassword } = await import('../api/_lib/auth.js');
const { dosyaTuru, temizAd, refUret } = await import('../api/_lib/talep/web.js');

const raw = new pg.Client({ connectionString: URL_ }); await raw.connect();
await raw.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
let server, host;
test.before(async () => {
  server = http.createServer((req, res) => req.url.startsWith('/api/teklif-talebi') ? talep(req, res) : admin(req, res));
  await new Promise(r => server.listen(0, r)); host = `127.0.0.1:${server.address().port}`;
  await fetch(`http://${host}/api/admin?r=auth.me`);
  await raw.query(`INSERT INTO users(email,name,role,pass_hash) VALUES ('yonetici@test.local','Yönetici','yonetici',$1)`, [hashPassword('GucluSifre123')]);
});
test.after(async () => { server.close(); await closePool(); await raw.end(); });

let cookie = '';
async function api(r, { body, params } = {}) {
  const res = await fetch(`http://${host}/api/admin/?${new URLSearchParams({ r, ...(params || {}) })}`, { method: body ? 'POST' : 'GET',
    headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json', 'x-kose-yonetim': '1' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const ct = res.headers.get('content-type') || '';
  return { status: res.status, headers: res.headers, data: ct.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
}
const FORM = { firma: 'Kuzeyhan Gıda Makina A.Ş.', yetkili: 'Mert Yalçın', telefon: '0216 555 01 18', eposta: 'satinalma@kuzeyhan.example', aciklama: 'Yıllık bakım için', kvkk: true, web: '', t0: Date.now() - 60000 };
function govde(form = FORM, dosyalar = [], sepet = []) {
  const bas = Buffer.from(JSON.stringify({ form, sepet, files: dosyalar.map(d => ({ name: d.name, size: d.data.length })) }));
  const n = Buffer.alloc(4); n.writeUInt32BE(bas.length);
  return Buffer.concat([n, bas, ...dosyalar.map(d => d.data)]);
}
async function gonder(buf, { ip = '10.0.0.1', origin = true, baslik = true, method = 'POST', ct = 'application/octet-stream' } = {}) {
  const res = await fetch(`http://${host}/api/teklif-talebi/`, { method, body: method === 'POST' ? buf : undefined,
    headers: { 'content-type': ct, 'x-forwarded-for': ip, ...(baslik ? { 'x-kose-talep': '1' } : {}), ...(origin ? { origin: `http://${host}` } : {}) } });
  return { status: res.status, data: await res.json() };
}
const pdf = { name: 'Kuzeyhan talep.pdf', data: fs.readFileSync(new URL('hisar-benzeri.pdf', F)) };
const xlsx = { name: 'liste.xlsx', data: fs.readFileSync(new URL('karisik-talep.xlsx', F)) };
const png = { name: 'IMG_2041.png', data: fs.readFileSync(new URL('ornek-gorsel.png', F)) };

test('dosya türü içeriğe göre belirlenir; sahte uzantılar ve makrolu Excel reddedilir', () => {
  assert.equal(dosyaTuru(pdf.data, 'x.pdf'), 'pdf'); assert.equal(dosyaTuru(xlsx.data, 'x.xlsx'), 'xlsx'); assert.equal(dosyaTuru(png.data, 'x.png'), 'png');
  assert.equal(dosyaTuru(Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00'), 'fatura.pdf'), null, 'exe → pdf adı');
  assert.equal(dosyaTuru(Buffer.from('PK\x03\x04....xl/workbook.xml....xl/vbaProject.bin'), 'a.xlsx'), null, 'makrolu çalışma kitabı');
  assert.equal(dosyaTuru(Buffer.from('PK\x03\x04....word/document.xml'), 'a.xlsx'), null, 'Word belgesi');
  assert.equal(dosyaTuru(Buffer.from('kod;adet\nBD-D01;3\n'), 'a.csv'), 'csv');
  assert.equal(dosyaTuru(Buffer.from('kod;adet\x00\x01\x02'), 'a.csv'), null);
  assert.equal(dosyaTuru(Buffer.from('<svg onload=alert(1)>'), 'a.svg'), null, 'SVG kabul edilmez');
  assert.equal(temizAd('../../etc/passwd'), 'etc passwd'); assert.equal(temizAd('<script>.pdf'), 'script .pdf');
  assert.match(refUret(), /^KT-\d{6}-[A-Z2-9]{5}$/);
});

let ref, talepId;
test('geçerli talep: dosyalar + teklif sepeti kaydedilir, analiz edilir; yanıtta yalnızca referans var', async () => {
  const r = await gonder(govde(FORM, [pdf, xlsx, png], [{ code: 'BD-L01', name: 'Ayarlanabilir Kablo Kilitleme', q: 3 }]));
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(Object.keys(r.data).sort(), ['ok', 'ref']);
  ref = r.data.ref; assert.match(ref, /^KT-\d{6}-[A-Z2-9]{5}$/);
  const q = (await raw.query('SELECT * FROM requests WHERE ref_no=$1', [ref])).rows[0];
  talepId = q.id;
  assert.equal(q.channel, 'web'); assert.equal(q.customer_id, null); assert.equal(q.contact.firma, FORM.firma); assert.equal(q.contact.eposta, FORM.eposta);
  assert.ok(q.contact.kvkk_onay); assert.equal(q.seen_at, null);
  const f = (await raw.query('SELECT filename, kind, size, lines, note, length(data) l FROM request_files WHERE request_id=$1 ORDER BY position', [q.id])).rows;
  assert.deepEqual(f.map(x => x.kind), ['pdf', 'xlsx', 'png']);
  assert.ok(f[0].lines >= 7 && f[1].lines >= 5, JSON.stringify(f));
  assert.equal(f[2].l, png.data.length); assert.match(f[2].note, /Görsel/);
  const l = (await raw.query(`SELECT analysis->>'kaynak_dosya' d, count(*)::int n FROM request_lines WHERE request_id=$1 GROUP BY 1`, [q.id])).rows;
  assert.ok(l.find(x => x.d === 'Web sitesi teklif sepeti')?.n === 1, JSON.stringify(l));
  const sepetSatir = (await raw.query(`SELECT * FROM request_lines WHERE request_id=$1 AND analysis->>'kaynak_dosya'='Web sitesi teklif sepeti'`, [q.id])).rows[0];
  assert.equal(Number(sepetSatir.qty), 3); assert.equal(sepetSatir.decision, 'bekliyor', 'onaysız: müşteriye bir şey gitmez');
  assert.equal((await raw.query(`SELECT count(*)::int n FROM request_lines WHERE request_id=$1 AND decision<>'bekliyor'`, [q.id])).rows[0].n, 0);
  // dosya sistemine bir şey yazılmadı (yalnızca veritabanı)
  assert.ok(!fs.readdirSync(new URL('../', import.meta.url)).some(x => /kuzeyhan|IMG_2041/i.test(x)));
});

test('spam ve güvenlik: tuzak alan, hızlı gönderim, KVKK, başka köken, başlıksız, GET, yanlış içerik türü', async () => {
  assert.equal((await gonder(govde({ ...FORM, web: 'http://spam' }, [pdf]), { ip: '10.0.1.1' })).status, 400);
  assert.equal((await gonder(govde({ ...FORM, t0: Date.now() }, [pdf]), { ip: '10.0.1.2' })).status, 400, '3 sn içinde gönderim');
  const kv = await gonder(govde({ ...FORM, kvkk: false }, [pdf]), { ip: '10.0.1.3' }); assert.equal(kv.status, 400); assert.ok(kv.data.fields.kvkk);
  const al = await gonder(govde({ ...FORM, eposta: 'yanlis', telefon: '12', yetkili: 'Mert' }, [pdf]), { ip: '10.0.1.4' });
  assert.equal(al.status, 400); assert.deepEqual(Object.keys(al.data.fields).sort(), ['eposta', 'telefon', 'yetkili']);
  assert.equal((await gonder(govde(FORM, [pdf]), { ip: '10.0.1.5', origin: false })).status, 403, 'Origin yok');
  assert.equal((await gonder(govde(FORM, [pdf]), { ip: '10.0.1.6', baslik: false })).status, 403, 'özel başlık yok');
  assert.equal((await gonder(null, { method: 'GET' })).status, 405);
  assert.equal((await gonder(govde(FORM, [pdf]), { ip: '10.0.1.7', ct: 'application/json' })).status, 415);
  assert.equal((await gonder(govde(FORM, []), { ip: '10.0.1.8' })).status, 400, 'dosya ve sepet yok');
  const sahte = await gonder(govde(FORM, [{ name: 'fatura.pdf', data: Buffer.from('MZ\x90\x00 sahte yürütülebilir dosya içeriği') }]), { ip: '10.0.1.9' });
  assert.equal(sahte.status, 415); assert.match(sahte.data.error, /desteklenmeyen/);
  const buyuk = await gonder(govde(FORM, [{ name: 'b.pdf', data: Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(4.3 * 1024 * 1024)]) }]), { ip: '10.0.1.10' });
  assert.equal(buyuk.status, 413);
  const alti = await gonder(govde(FORM, Array.from({ length: 6 }, (_, i) => ({ name: `${i}.png`, data: png.data }))), { ip: '10.0.1.11' });
  assert.equal(alti.status, 400); assert.match(alti.data.error, /En fazla 5/);
  // bozuk gövde
  assert.equal((await gonder(Buffer.from([0, 0, 0, 200, 1, 2]), { ip: '10.0.1.12' })).status, 400);
  // reddedilen denemelerin hiçbiri kayıt oluşturmadı
  assert.equal((await raw.query(`SELECT count(*)::int n FROM requests WHERE channel='web'`)).rows[0].n, 1);
});

test('hız sınırı: aynı IP saatte 5 talep; IP adresi açık olarak saklanmaz', async () => {
  const F2 = i => ({ ...FORM, aciklama: 'Talep ' + i });   // her biri farklı içerik (aynı içerik tekrar kaydedilmez)
  for (let i = 0; i < 5; i++) assert.equal((await gonder(govde(F2(i), [png]), { ip: '10.0.2.1' })).status, 200);
  const r6 = await gonder(govde(F2(6), [png]), { ip: '10.0.2.1' }); assert.equal(r6.status, 429);
  assert.equal((await gonder(govde(F2(7), [png]), { ip: '10.0.2.2' })).status, 200, 'başka IP etkilenmez');
  const s = (await raw.query('SELECT ip_hash FROM web_submissions')).rows;
  assert.ok(s.every(x => /^[0-9a-f]{32}$/.test(x.ip_hash) && !x.ip_hash.includes('10.0')));
  assert.equal((await raw.query(`SELECT count(*)::int n FROM audit_log WHERE ip LIKE '10.0%'`)).rows[0].n, 0);
});

test('panel: web talepleri yalnızca oturumla görülür; ekler yetkisiz indirilemez; kanal ve yeni bilgisi', async () => {
  assert.equal((await api('requests')).status, 401);
  const fid = (await raw.query('SELECT id FROM request_files WHERE request_id=$1 ORDER BY position LIMIT 1', [talepId])).rows[0].id;
  assert.equal((await api('request.attachment', { params: { id: fid } })).status, 401, 'oturumsuz ek erişimi yok');
  await api('auth.login', { body: { email: 'yonetici@test.local', password: 'GucluSifre123' } });
  assert.equal((await api('requests.yeni')).data.n, 7);
  const list = (await api('requests')).data.rows; const w = list.find(x => x.ref_no === ref);
  assert.equal(w.channel, 'web'); assert.equal(w.web_firma, FORM.firma); assert.equal(w.dosya, 3); assert.equal(w.seen_at, null);
  const d = (await api('request', { params: { id: talepId } })).data;
  assert.equal(d.files.length, 3); assert.equal(d.contact.telefon, FORM.telefon); assert.ok(!('data' in d.files[0]), 'liste dosya içeriği taşımaz');
  assert.ok((await raw.query('SELECT seen_at FROM requests WHERE id=$1', [talepId])).rows[0].seen_at, 'açılınca görüldü işaretlenir');
  assert.equal((await api('requests.yeni')).data.n, 6);
  const a = await api('request.attachment', { params: { id: fid } });
  assert.equal(a.status, 200); assert.equal(a.data.slice(0, 5).toString(), '%PDF-');
  assert.match(a.headers.get('cache-control'), /no-store/); assert.equal(a.headers.get('x-content-type-options'), 'nosniff');
  assert.match(a.headers.get('content-security-policy'), /sandbox/);
  const xl = (await raw.query(`SELECT id FROM request_files WHERE request_id=$1 AND kind='xlsx'`, [talepId])).rows[0].id;
  assert.match((await api('request.attachment', { params: { id: xl } })).headers.get('content-disposition'), /^attachment/, 'Excel her zaman indirme olarak');
  // müşteri önerisi: aynı e-postayla kayıtlı müşteri varsa yeni talepte gösterilir (otomatik bağlanmaz)
  const m = (await api('customer.save', { body: { company: 'Kuzeyhan Gıda', contact: 'Mert Yalçın', email: FORM.eposta } })).data;
  const r2 = await gonder(govde(FORM, [png]), { ip: '10.0.3.1' });
  const q2 = (await raw.query('SELECT customer_id, contact FROM requests WHERE ref_no=$1', [r2.data.ref])).rows[0];
  assert.equal(q2.customer_id, null); assert.equal(q2.contact.eslesen_musteri.id, m.id);
});

test('yedek: web talepleri ve ekleri yedeklenir, birebir geri yüklenir (ikili veri bozulmaz)', async () => {
  const once = (await raw.query(`SELECT md5(string_agg(md5(data), '' ORDER BY id)) h, count(*)::int n FROM request_files`)).rows[0];
  const dokOnce = (await raw.query(`SELECT count(*)::int n FROM documents`)).rows[0].n;
  const exp = await api('backup.export');
  assert.equal(exp.status, 200);
  const g = await api('backup.import', { body: { confirm: 'GERİ YÜKLE', gz: exp.data.toString('base64') } });
  assert.equal(g.status, 200, JSON.stringify(g.data));
  const sonra = (await raw.query(`SELECT md5(string_agg(md5(data), '' ORDER BY id)) h, count(*)::int n FROM request_files`)).rows[0];
  assert.deepEqual(sonra, once);
  assert.equal((await raw.query(`SELECT count(*)::int n FROM requests WHERE channel='web' AND ref_no=$1`, [ref])).rows[0].n, 1);
  assert.equal((await raw.query(`SELECT count(*)::int n FROM documents`)).rows[0].n, dokOnce);
});

test('teknik belge (documents) yedekten bozulmadan döner', async () => {
  const pdfB64 = pdf.data.toString('base64');
  const d = await api('doc.upload', { body: { filename: 'tf.pdf', data: pdfB64 } }); assert.equal(d.status, 200, JSON.stringify(d.data));
  const exp = await api('backup.export');
  await api('backup.import', { body: { confirm: 'GERİ YÜKLE', gz: exp.data.toString('base64') } });
  const r = (await raw.query('SELECT data FROM documents WHERE id=$1', [d.data.id])).rows[0];
  assert.ok(r.data.equals(pdf.data), 'PDF baytları aynı');
});
}
