// Uçtan uca API testleri — gerçek Postgres üzerinde çalışır (TEST_DATABASE_URL).
// Çalıştırma: TEST_DATABASE_URL=postgres://... node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import pg from 'pg';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const URL_ = process.env.TEST_DATABASE_URL;
if (!URL_) { test('TEST_DATABASE_URL yok — API testleri atlandı', { skip: true }, () => {}); }
else {
process.env.DATABASE_URL = URL_;
const F = new URL('./fixtures/', import.meta.url);
const { default: handler } = await import('../api/admin.js');
const { ROUTES } = await import('../api/_lib/routes.js');
const { closePool } = await import('../api/_lib/db.js');
const { hashPassword } = await import('../api/_lib/auth.js');
const katalogMod = await import('../api/_lib/katalog.js');

// temiz veritabanı
const raw = new pg.Client({ connectionString: URL_ });
await raw.connect();
await raw.query(`DROP SCHEMA public CASCADE; CREATE SCHEMA public;`);

let server, base;
test.before(async () => {
  server = http.createServer((req, res) => handler(req, res));
  await new Promise(r => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}/api/admin`;
  await fetch(base + '?r=auth.me'); // şema oluşsun
  await raw.query(`INSERT INTO users(email,name,role,pass_hash) VALUES ('yonetici@test.local','Test Yönetici','yonetici',$1),('satis@test.local','Test Satış','satis',$1),('pasif@test.local','Pasif','satis',$1)`, [hashPassword('GucluSifre123')]);
  await raw.query(`UPDATE users SET active=false WHERE email='pasif@test.local'`);
});
test.after(async () => { server.close(); await closePool(); await raw.end(); });

class Istemci {
  constructor() { this.cookie = ''; }
  async req(route, { body, params, headers = {}, method } = {}) {
    const qs = new URLSearchParams({ r: route, ...(params || {}) });
    const m = method || (body ? 'POST' : 'GET');
    const h = { ...(this.cookie ? { cookie: this.cookie } : {}), ...(m !== 'GET' ? { 'content-type': 'application/json', 'x-kose-yonetim': '1' } : {}), ...headers };
    const r = await fetch(`${base}?${qs}`, { method: m, headers: h, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie');
    if (sc) this.cookie = sc.split(';')[0].endsWith('=') ? '' : sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, data: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()), headers: r.headers };
  }
  async login(email, pw = 'GucluSifre123') { return this.req('auth.login', { body: { email, password: pw } }); }
}
const yon = new Istemci(), sat = new Istemci();
const ok = (r, msg) => { assert.equal(r.status, 200, `${msg || ''} ${JSON.stringify(r.data).slice(0, 300)}`); return r.data; };

const HISAR = [['BD-D01', 2, '2'], ['BD-D02', 2, '2'], ['BD-F01', 2, '6'], ['BD-D24W', 2, '4'], ['BD-D43', 1, '7,50'], ['BD-K45', 2, '3,50'], ['BD-G01-RED', 8, '5']];
let hisarMusteri, hisarTeklif;

// ---------------- Erişim kontrolü ----------------
test('oturumsuz tüm korumalı rotalar 401 döner', async () => {
  const anon = new Istemci();
  const korumali = Object.entries(ROUTES).filter(([, v]) => !v.public).map(([k]) => k);
  assert.ok(korumali.length > 25);
  for (const k of korumali) {
    const [m, r] = k.split(' ');
    const res = await anon.req(r, m === 'POST' ? { body: { id: 1 } } : { params: { id: 1 } });
    assert.equal(res.status, 401, `${k} oturumsuz erişilebilir!`);
  }
});

test('CSRF: başlıksız veya yabancı kökenli POST reddedilir', async () => {
  const a = new Istemci();
  let r = await a.req('auth.login', { body: { email: 'yonetici@test.local', password: 'GucluSifre123' }, headers: { 'x-kose-yonetim': '' } });
  assert.equal(r.status, 403);
  r = await a.req('auth.login', { body: { email: 'yonetici@test.local', password: 'GucluSifre123' }, headers: { origin: 'https://kotu-site.example' } });
  assert.equal(r.status, 403);
  r = await a.req('auth.login', { method: 'GET', params: {} });
  assert.equal(r.status, 404, 'GET ile giriş yapılamaz');
});

test('giriş: hatalı şifre, pasif kullanıcı, başarılı giriş, çerez nitelikleri', async () => {
  const a = new Istemci();
  assert.equal((await a.login('yonetici@test.local', 'yanlis-sifre1')).status, 401);
  assert.equal((await a.login('pasif@test.local')).status, 401);
  assert.equal((await a.login('olmayan@test.local')).status, 401);
  const r = await yon.login('yonetici@test.local');
  assert.equal(r.status, 200);
  const sc = r.headers.get('set-cookie');
  assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/);
  assert.equal(r.data.user.role, 'yonetici');
  assert.equal(r.data.user.pass_hash, undefined);
  assert.equal((await sat.login('satis@test.local')).status, 200);
  assert.equal((await yon.req('auth.me')).data.user.email, 'yonetici@test.local');
});

test('kaba kuvvet koruması: 5 hatalı denemeden sonra 429', async () => {
  const a = new Istemci();
  for (let i = 0; i < 5; i++) assert.equal((await a.login('satis@test.local', 'yanlis-' + i + 'xyz1')).status, 401);
  assert.equal((await a.login('satis@test.local', 'GucluSifre123')).status, 429, 'doğru şifre de kilit süresince reddedilmeli');
  await raw.query(`DELETE FROM login_attempts`);
});

test('sahte / süresi geçmiş oturum çerezi reddedilir', async () => {
  const a = new Istemci(); a.cookie = 'kose_yonetim=uydurma-token';
  assert.equal((await a.req('dashboard')).status, 401);
  const b = new Istemci(); await b.login('satis@test.local');
  await raw.query(`UPDATE sessions SET expires_at = now() - interval '1 minute'`);
  assert.equal((await b.req('dashboard')).status, 401);
  await yon.login('yonetici@test.local'); await sat.login('satis@test.local');
});

test('satış rolü yönetici işlemlerini yapamaz', async () => {
  for (const [r, opt] of [['settings.save', { body: { firma: { unvan: 'X' }, teklif: {} } }], ['users', {}], ['user.save', { body: { name: 'x', email: 'x@y.zz', role: 'yonetici', password: 'Abcdefgh123' } }],
    ['backup.export', {}], ['backup.import', { body: { confirm: 'GERİ YÜKLE', data: {} } }]]) {
    assert.equal((await sat.req(r, opt)).status, 403, r);
  }
});

// ---------------- Doğrulama ----------------
test('sunucu tarafı doğrulama: müşteri', async () => {
  let r = await yon.req('customer.save', { body: { company: '' } }); assert.equal(r.status, 400); assert.ok(r.data.fields.company);
  r = await yon.req('customer.save', { body: { company: 'A', email: 'gecersiz' } }); assert.equal(r.status, 400); assert.ok(r.data.fields.email);
  r = await yon.req('customer.save', { body: { company: 'A', tax_no: '12' } }); assert.equal(r.status, 400); assert.ok(r.data.fields.tax_no);
  r = await yon.req('customer.save', { body: { company: 'x'.repeat(201) } }); assert.equal(r.status, 400);
  r = await yon.req('customer.save', { body: { company: { $gt: 1 } } }); assert.equal(r.status, 400);
  r = await yon.req('customer.save', { body: { company: 'A', follow_up_date: '2026-02-31' } }); assert.equal(r.status, 400);
});

test('müşteri oluştur, ara, filtrele, güncelle; vergi no tekrarını engelle', async () => {
  hisarMusteri = ok(await yon.req('customer.save', { body: { company: 'Hisar Makina Ticaret A.Ş.', contact: 'Yusuf Bey', sector: 'Makina', phone: '0212 555 00 00', email: 'satinalma@hisar.example', tax_no: '1234567890', tax_office: 'Başakşehir' } }));
  ok(await yon.req('customer.save', { body: { company: 'Örnek Gıda A.Ş.', sector: 'Gıda', tax_no: '9876543210' } }));
  const dup = await yon.req('customer.save', { body: { company: 'Kopya', tax_no: '1234567890' } }); assert.equal(dup.status, 409);
  let l = ok(await yon.req('customers', { params: { q: 'hisar' } })); assert.equal(l.rows.length, 1);
  l = ok(await yon.req('customers', { params: { q: "'; DROP TABLE customers; --" } })); assert.equal(l.rows.length, 0);
  l = ok(await yon.req('customers', { params: { sector: 'Gıda' } })); assert.equal(l.rows.length, 1);
  assert.deepEqual(l.sectors.sort(), ['Gıda', 'Makina']);
  const u = ok(await yon.req('customer.save', { body: { ...hisarMusteri, notes: 'Peşin çalışır' } })); assert.equal(u.notes, 'Peşin çalışır');
  ok(await yon.req('contact.add', { body: { customer_id: hisarMusteri.id, kind: 'telefon', note: 'Yusuf Bey ile görüşüldü' } }));
  assert.equal((await yon.req('contact.add', { body: { customer_id: hisarMusteri.id, kind: 'faks', note: 'x' } })).status, 400);
});

test('sunucu tarafı doğrulama: teklif', async () => {
  const base = { customer_id: hisarMusteri.id, currency: 'USD', quote_date: '2026-12-25', valid_until: '2026-12-31', vat_rate: '20', vat_mode: 'haric' };
  const dene = async (patch, alan) => { const r = await yon.req('quote.save', { body: { ...base, items: [{ product_code: 'BD-D01', qty: 1, unit_price: '2' }], ...patch } }); assert.equal(r.status, 400, JSON.stringify(patch)); if (alan) assert.ok(r.data.fields?.[alan] || r.data.error, alan); };
  await dene({ currency: 'GBP' }, 'currency');
  await dene({ valid_until: '2026-12-01' }, 'valid_until');
  await dene({ vat_rate: '150' }, 'vat_rate');
  await dene({ items: [{ product_code: 'BD-D01', qty: 0, unit_price: '2' }] }, 'qty');
  await dene({ items: [{ product_code: 'BD-D01', qty: 1, unit_price: '-5' }] }, 'unit_price');
  await dene({ items: [{ product_code: 'BD-D01', qty: 1, unit_price: 'bedava' }] }, 'unit_price');
  await dene({ items: [{ product_code: 'YOK-123', qty: 1, unit_price: '1' }] }, 'product_name');
  await dene({ items: 'x' });
  const r = await yon.req('quote.save', { body: { ...base, customer_id: 99999, items: [] } }); assert.equal(r.status, 400);
});

// ---------------- Hisar Makina kabul testi ----------------
test('Hisar Makina: teklif doğru hesaplanır, katalog verisi ve görseller gelir', async () => {
  const t = ok(await yon.req('quote.save', { body: {
    customer_id: hisarMusteri.id, currency: 'USD', quote_date: '2026-12-25', valid_until: '2026-12-31', vat_rate: '20', vat_mode: 'haric',
    payment_terms: 'Peşin', shipping_terms: 'Alıcı ödemeli', delivery_terms: 'Sipariş onayına istinaden aynı gün kargo.',
    items: HISAR.map(([product_code, qty, unit_price]) => ({ product_code, qty, unit_price, stock_status: 'stokta', lead_time: 'Aynı gün kargo' })),
  } }));
  hisarTeklif = t;
  assert.match(t.number, /^TKL-2026-\d{4}$/);
  assert.equal(t.items.length, 7);
  assert.equal(t.totals.kalem, 7); assert.equal(t.totals.adet, 19);
  assert.equal(t.totals.matrah, 8250); assert.equal(t.totals.kdv, 1650); assert.equal(t.totals.toplam, 9900);
  assert.deepEqual(t.items.map(i => i.product_code), HISAR.map(h => h[0]));
  for (const it of t.items) {
    assert.ok(it.image && fs.existsSync(new URL('..' + it.image, import.meta.url)), `${it.product_code} görseli yok`);
    assert.ok(it.product_name.length > 5); assert.ok(it.specs.length > 0, `${it.product_code} teknik bilgi yok`);
    assert.equal(it.match_type, 'katalog');
  }
  assert.equal(t.items.find(i => i.product_code === 'BD-D24W').catalog_code, 'BD-D24');
  assert.equal(t.items.find(i => i.product_code === 'BD-K45').catalog_code, 'BD-K45/K46');
  assert.equal(t.customer_snapshot.company, 'Hisar Makina Ticaret A.Ş.');
});

test('teklif kopyası katalog değişse bile korunur', async () => {
  const kat = katalogMod.katalog();
  const it = kat.items.find(i => i.code === 'BD-D01');
  const eskiAd = it.name; it.name = 'DEĞİŞTİRİLMİŞ AD';
  try {
    const t = ok(await yon.req('quote', { params: { id: hisarTeklif.id } }));
    assert.equal(t.items[0].product_name, eskiAd);
    // taslağı yeniden kaydet: mevcut kalemler (id ile) eski kopyasını korur
    const t2 = ok(await yon.req('quote.save', { body: { ...t, items: t.items.map(i => ({ ...i })) } }));
    assert.equal(t2.items[0].product_name, eskiAd);
    assert.equal(t2.totals.matrah, 8250);
  } finally { it.name = eskiAd; }
});

test('durum akışı, düzenleme kilidi, revizyon geçmişi, kopyalama', async () => {
  const id = hisarTeklif.id;
  const s = ok(await yon.req('quote.status', { body: { id, status: 'iletildi', note: 'WhatsApp ile' } }));
  assert.equal(s.status, 'iletildi'); assert.ok(s.sent_at);
  const kilit = await yon.req('quote.save', { body: { ...s, items: s.items } }); assert.equal(kilit.status, 409);
  assert.equal((await yon.req('quote.status', { body: { id, status: 'taslak' } })).status, 409);
  ok(await yon.req('quote.status', { body: { id, status: 'revizyon', note: 'Fiyat revizyonu istendi' } }));
  const r1 = ok(await yon.req('quote.revise', { body: { id } }));
  assert.equal(r1.number, hisarTeklif.number); assert.equal(r1.revision, 1); assert.equal(r1.status, 'taslak'); assert.equal(r1.label, `${hisarTeklif.number}-R1`);
  assert.equal(r1.revisions.length, 2);
  const eski = ok(await yon.req('quote', { params: { id } })); assert.equal(eski.superseded_by, r1.id); assert.equal(eski.status, 'revizyon');
  assert.equal((await yon.req('quote.revise', { body: { id } })).status, 409, 'aynı sürüm iki kez revize edilemez');
  // revizyonda fiyat değişikliği; eski sürüm aynen kalır
  const items = r1.items.map(i => i.product_code === 'BD-G01-RED' ? { ...i, unit_price: '4.75' } : i);
  const r1b = ok(await yon.req('quote.save', { body: { ...r1, items } }));
  assert.equal(r1b.totals.matrah, 8050);
  assert.equal(ok(await yon.req('quote', { params: { id } })).totals.matrah, 8250);
  // liste yalnızca güncel sürümü gösterir
  const l = ok(await yon.req('quotes', { params: { q: hisarTeklif.number } })); assert.equal(l.rows.length, 1); assert.equal(l.rows[0].revision, 1);
  // kopyala -> yeni numara
  const k = ok(await yon.req('quote.copy', { body: { id: r1b.id } }));
  assert.notEqual(k.number, hisarTeklif.number); assert.equal(k.revision, 0); assert.equal(k.totals.matrah, 8050); assert.equal(k.status, 'taslak');
  // taslak silinebilir, gönderilmiş silinemez
  ok(await yon.req('quote.delete', { body: { id: k.id } }));
  assert.equal((await yon.req('quote.delete', { body: { id } })).status, 409);
  // takip
  const tk = ok(await yon.req('quote.followup', { body: { id: r1b.id, date: '2026-12-20', note: 'Yusuf Bey aranacak' } }));
  assert.equal(tk.follow_up_date, '2026-12-20');
  // olay geçmişi
  assert.ok(eski.events.some(e => e.to_status === 'iletildi') && eski.events.some(e => e.kind === 'revize'));
});

test('pano: gerçek verilerden sayılar; para birimleri ayrı; süresi dolan otomatik işaretlenir', async () => {
  const eur = ok(await yon.req('quote.save', { body: { customer_id: hisarMusteri.id, currency: 'EUR', quote_date: '2026-12-01', valid_until: '2026-12-05', vat_rate: '20', vat_mode: 'haric',
    items: [{ product_code: 'BD-K01', qty: 3, unit_price: '10' }] } }));
  ok(await yon.req('quote.status', { body: { id: eur.id, status: 'iletildi' } }));
  const d = ok(await yon.req('dashboard'));
  assert.equal(ok(await yon.req('quote', { params: { id: eur.id } })).status, 'suresi_doldu');
  assert.ok(d.tutarlar.some(t => t.currency === 'EUR') && d.tutarlar.some(t => t.currency === 'USD'));
  assert.ok(!d.tutarlar.some(t => !['TRY', 'USD', 'EUR'].includes(t.currency)));
  assert.equal(d.say.suresi_dolan, 1);
  assert.ok(d.takip.some(t => t.notu === 'Yusuf Bey aranacak'), 'gecikmiş takip listelenmeli');
  assert.ok(d.sonIslemler.length > 0);
});

// ---------------- Talep listesi analizi ----------------
const yukle = async (file, extra = {}) => yon.req('request.upload', { body: { filename: file, data: fs.readFileSync(new URL(file, F)).toString('base64'), ...extra } });

test('Excel talebi: Hisar listesi birebir eşleşir, onay olmadan teklife aktarılmaz', async () => {
  const up = ok(await yukle('hisar-talep.xlsx', { customer_id: hisarMusteri.id }));
  let r = ok(await yon.req('request', { params: { id: up.id } }));
  assert.equal(r.lines.length, 7, 'Toplam satırı ürün sayılmamalı');
  assert.deepEqual(r.lines.map(l => l.suggestion), HISAR.map(h => h[0]));
  assert.ok(r.lines.every(l => l.match_kind === 'birebir'));
  assert.deepEqual(r.lines.map(l => Number(l.qty)), HISAR.map(h => h[1]));
  assert.ok(r.lines.every(l => l.decision === 'bekliyor'), 'hiçbir satır otomatik onaylanmamalı');
  assert.equal((await yon.req('request.toQuote', { body: { id: up.id, currency: 'USD' } })).status, 400, 'onaysız teklif oluşmamalı');
  // uyarısız birebirler toplu onaylanır, uyarılı olanlar (varyant / ölçü notu) beklemede kalır
  const t = ok(await yon.req('request.approveExact', { body: { id: up.id } }));
  r = ok(await yon.req('request', { params: { id: up.id } }));
  const bekleyen = r.lines.filter(l => l.decision === 'bekliyor');
  assert.equal(t.approved + bekleyen.length, 7);
  assert.ok(bekleyen.every(l => l.warnings.length > 0));
  for (const l of bekleyen) ok(await yon.req('request.line', { body: { line_id: l.id, decision: 'onaylandi' } }));
  const q = ok(await yon.req('request.toQuote', { body: { id: up.id, currency: 'USD' } }));
  assert.equal(q.aktarilan, 7); assert.equal(q.bekleyen, 0);
  const tq = ok(await yon.req('quote', { params: { id: q.quote_id } }));
  assert.deepEqual(tq.items.map(i => i.product_code), HISAR.map(h => h[0]));
  assert.ok(tq.items.every(i => i.match_type === 'katalog'));
  assert.equal((await yon.req('request.line', { body: { line_id: r.lines[0].id, decision: 'haric' } })).status, 409, 'dönüşen talep kilitlenir');
});

test('karışık liste: tam/muadil/eksik/yok ayrımı, farklar açıkça yazılır, onaysız satır teklife girmez', async () => {
  const up = ok(await yukle('karisik-talep.xlsx', { customer_id: hisarMusteri.id }));
  const r = ok(await yon.req('request', { params: { id: up.id } }));
  assert.equal(r.lines.length, 10);
  const by = s => r.lines.find(l => l.raw.includes(s));
  // harici marka/kod: tek başına uyum sayılmaz; teyit edilmeyen kritik özellik uyarısı
  const s31 = by('S31');
  assert.equal(s31.suggestion, 'BD-G01-RED'); assert.notEqual(s31.match_kind, 'birebir'); assert.notEqual(s31.match_kind, 'tam');
  assert.ok(s31.warnings.some(w => w.includes('Kilit kolu')));
  assert.equal(by('Hidrolik').match_kind, 'yok'); assert.equal(by('Hidrolik').suggestion, null);
  // katalog kodu verilmiş ama özellikler çelişiyor: birebir sayılmaz, farklar listelenir
  const mavi = by('alüminyum 76 mm mavi');
  assert.equal(mavi.match_kind, 'muadil'); assert.ok(mavi.confidence <= 50);
  for (const k of ['Renk', 'Malzeme', 'Kelepçe (kilit kolu) yüksekliği']) assert.ok(mavi.warnings.some(w => w.startsWith(k)), k);
  // öneksiz kod: eşleşir ama teyit uyarısı taşır (toplu onaya girmez)
  const g = by('G01-RED |'); assert.equal(g.match_kind, 'birebir'); assert.ok(g.warnings.some(w => w.includes('öneki')));
  const kel = by('Kelebek'); assert.equal(kel.suggestion, 'BD-BVL31'); assert.equal(kel.analysis.aile, 'vana');
  assert.ok(kel.analysis.adaylar.every(a => !['BD-F01', 'BD-F05'].includes(a.kod)), 'küresel vana kilidi kelebek talebine önerilmez');
  assert.ok(r.lines.every(l => l.analysis && Array.isArray(l.analysis.adaylar)), 'her satırda gerekçeli analiz');
  // kesin onay yalnızca tam / birebir önerilere
  assert.equal((await yon.req('request.line', { body: { line_id: s31.id, decision: 'onaylandi' } })).status, 400);
  assert.equal((await yon.req('request.line', { body: { line_id: mavi.id, decision: 'onaylandi' } })).status, 400);
  const t = ok(await yon.req('request.approveExact', { body: { id: up.id } })); assert.equal(t.approved, 0);
  ok(await yon.req('request.line', { body: { line_id: s31.id, decision: 'muadil_onaylandi', code: s31.suggestion } }));
  ok(await yon.req('request.line', { body: { line_id: kel.id, decision: 'manuel', code: 'BD-F36-1' } }));
  assert.equal((await yon.req('request.line', { body: { line_id: kel.id, decision: 'manuel', code: 'UYDURMA-1' } })).status, 400);
  const q = ok(await yon.req('request.toQuote', { body: { id: up.id, currency: 'TRY' } }));
  assert.equal(q.aktarilan, 2); assert.equal(q.bekleyen, 8);
  const tq = ok(await yon.req('quote', { params: { id: q.quote_id } }));
  assert.ok(tq.items.every(i => i.match_type === 'muadil'));
  assert.ok(tq.items[0].note.startsWith('Muadil öneri'));
  assert.ok(tq.internal_note.includes('8 satır onaylanmadığı için aktarılmadı'));
});

test('PDF ve CSV talepleri okunur; metin yapıştırma çalışır; koşullar ayrı kaydedilir', async () => {
  const p = ok(await yukle('talep.pdf'));
  const r = ok(await yon.req('request', { params: { id: p.id } }));
  assert.equal(r.lines.length, 5);
  assert.deepEqual(r.lines.map(l => l.match_kind), ['birebir', 'birebir', 'muadil', 'birebir', 'yok']);
  assert.deepEqual(r.lines.map(l => Number(l.qty)), [12, 4, 3, 2, 1]);
  assert.ok(r.lines[4].warnings.some(w => w.includes('BD-ZZ99 katalogda bulunamadı')));
  const dosya = await yon.req('request.file', { params: { id: p.id } });
  assert.equal(dosya.status, 200); assert.equal(dosya.data.slice(0, 5).toString(), '%PDF-');
  const c = ok(await yukle('talep.csv'));
  const rc = ok(await yon.req('request', { params: { id: c.id } }));
  assert.equal(rc.lines.length, 3); assert.equal(rc.lines[2].suggestion, 'BD-Q01');
  const h = ok(await yukle('hisar-benzeri.pdf'));
  const rh = ok(await yon.req('request', { params: { id: h.id } }));
  assert.equal(rh.lines.length, 7); assert.equal(rh.lines.reduce((s, l) => s + Number(l.qty), 0), 19);
  assert.deepEqual(rh.lines.slice(0, 2).map(l => l.suggestion), ['BD-D01', 'BD-D02']);
  assert.ok(rh.sections.some(b => b.tur === 'kosullar'));
  assert.ok(rh.lines.every(l => l.req_code !== 'TIPI2' && l.req_code !== 'X50'));
  const tx = ok(await yon.req('request.upload', { body: { text: 'BD-G01-RED kırmızı asma kilit  10 adet\nKüresel vana kilidi DN25  4 adet' } }));
  const rt = ok(await yon.req('request', { params: { id: tx.id } }));
  assert.deepEqual(rt.lines.map(l => [l.match_kind, Number(l.qty)]), [['birebir', 10], ['tam', 4]]);
  // adetsiz satır teklife aktarılamaz
  const ta = ok(await yon.req('request.upload', { body: { text: 'Küresel vana kilidi DN25' } }));
  const ra = ok(await yon.req('request', { params: { id: ta.id } }));
  assert.equal(ra.lines[0].qty, null);
  ok(await yon.req('request.line', { body: { line_id: ra.lines[0].id, decision: 'onaylandi' } }));
  assert.equal((await yon.req('request.toQuote', { body: { id: ta.id, currency: 'TRY' } })).status, 400);
});

test('öğrenme: önerilen yerine seçilen ürün kaydedilir, sonraki benzer talepte öne çıkar; düzenlenir, pasifleştirilir, silinir', async () => {
  const metin = 'Kurgusal hasp ZQ-881 6 mm kelepçeli dielektrik  2 adet';
  const t1 = ok(await yon.req('request.upload', { body: { text: metin } }));
  const r1 = ok(await yon.req('request', { params: { id: t1.id } }));
  const l = r1.lines[0];
  assert.notEqual(l.suggestion, 'BD-K42');
  // yönetici önerilen yerine başka ürünü seçer → öğrenilir
  ok(await yon.req('request.line', { body: { line_id: l.id, decision: 'manuel', code: 'BD-K42' } }));
  const list = ok(await yon.req('learned.list'));
  const k = list.items.find(x => x.code === 'BD-K42');
  assert.ok(k && k.phrase.includes('ZQ-881') && k.ext_codes.includes('ZQ-881') && k.suggested === l.suggestion);
  // aynı rakip kodlu yeni talep: öğrenilen ürün öne çıkar, gerekçesi yazılır
  const t2 = ok(await yon.req('request.upload', { body: { text: 'ZQ-881 dielektrik çoklayıcı 6 mm  5 adet' } }));
  const l2 = ok(await yon.req('request', { params: { id: t2.id } })).lines[0];
  assert.equal(l2.suggestion, 'BD-K42');
  assert.ok(l2.analysis.adaylar[0].gerekce.some(g => /Öğrenilen eşleştirme/.test(g)));
  assert.notEqual(l2.match_kind, 'birebir');
  // aynı ifade için ikinci seçim sayacı artırır
  ok(await yon.req('request.line', { body: { line_id: l.id, decision: 'bekliyor' } }));
  ok(await yon.req('request.line', { body: { line_id: l.id, decision: 'muadil_onaylandi', code: 'BD-K42' } }));
  assert.equal(ok(await yon.req('learned.list')).items.find(x => x.id === k.id).uses, 2);
  // düzenle, pasifleştir, sil
  assert.equal((await yon.req('learned.save', { body: { id: k.id, code: 'UYDURMA-9' } })).status, 400);
  ok(await yon.req('learned.save', { body: { id: k.id, code: 'BD-K44', note: 'kontrol edildi' } }));
  ok(await yon.req('learned.save', { body: { id: k.id, active: false } }));
  const t3 = ok(await yon.req('request.upload', { body: { text: 'ZQ-881 dielektrik çoklayıcı 6 mm  5 adet' } }));
  const l3 = ok(await yon.req('request', { params: { id: t3.id } })).lines[0];
  assert.ok(!l3.analysis.adaylar[0].gerekce.some(g => /Öğrenilen/.test(g)), 'pasif kayıt kullanılmaz');
  ok(await yon.req('learned.delete', { body: { id: k.id } }));
  assert.ok(!ok(await yon.req('learned.list')).items.some(x => x.id === k.id));
  const g = ok(await yon.req('audit', { params: {} }));
  void g;
});

test('ihracat / tedarik alanları: nakliye, bayi indirimi, talep referansı, ağırlık, ebat, MOQ, teknik PDF; revizyonda korunur', async () => {
  const base = { customer_id: hisarMusteri.id, currency: 'USD', quote_date: '2026-12-25', valid_until: '2026-12-31', vat_rate: '20', vat_mode: 'haric' };
  // geçersiz değerler
  assert.equal((await yon.req('quote.save', { body: { ...base, dealer_discount_pct: '150', items: [{ product_code: 'BD-D01', qty: 1, unit_price: '2' }] } })).status, 400);
  assert.equal((await yon.req('quote.save', { body: { ...base, shipping_cost: '-1', items: [{ product_code: 'BD-D01', qty: 1, unit_price: '2' }] } })).status, 400);
  assert.equal((await yon.req('quote.save', { body: { ...base, items: [{ product_code: 'BD-D01', qty: 1, unit_price: '2', moq: '0' }] } })).status, 400);
  assert.equal((await yon.req('quote.save', { body: { ...base, items: [{ product_code: 'BD-D01', qty: 1, unit_price: '2', doc_id: 999999 }] } })).status, 400);
  // teknik belge: yalnızca PDF
  assert.equal((await yon.req('doc.upload', { body: { filename: 'x.exe', data: Buffer.from('MZ....').toString('base64') } })).status, 415);
  const doc = ok(await yon.req('doc.upload', { body: { filename: 'BD-G01 veri sayfası.pdf', data: fs.readFileSync(new URL('talep.pdf', F)).toString('base64') } }));
  const t = ok(await yon.req('quote.save', { body: { ...base, discount_pct: '10', dealer_discount_pct: '5', shipping_cost: '12,30', customer_ref: 'TR-REF-0001',
    items: [{ product_code: 'BD-G01-RED', qty: '10', unit_price: '5,50', weight_kg: '0,105', dimensions: '38 × 76 × 19 mm', moq: '10', doc_id: doc.id }] } }));
  // 55,00 − %10 = 49,50 − %5 bayi (2,48) = 47,02 + 12,30 nakliye = 59,32; KDV %20 = 11,86
  assert.equal(t.totals.genelIskonto, 550); assert.equal(t.totals.bayiIskonto, 248); assert.equal(t.totals.nakliye, 1230);
  assert.equal(t.totals.matrah, 5932); assert.equal(t.totals.kdv, 1186); assert.equal(t.totals.toplam, 7118);
  assert.equal(t.customer_ref, 'TR-REF-0001'); assert.equal(Number(t.shipping_cost), 12.3); assert.equal(Number(t.dealer_discount_pct), 5);
  const it = t.items[0];
  assert.equal(Number(it.weight_kg), 0.105); assert.equal(it.dimensions, '38 × 76 × 19 mm'); assert.equal(Number(it.moq), 10); assert.equal(it.doc_name, 'BD-G01 veri sayfası.pdf');
  const f = await yon.req('doc.file', { params: { id: doc.id } }); assert.equal(f.status, 200); assert.equal(f.data.slice(0, 5).toString(), '%PDF-');
  // erişim: yalnızca oturum açmış panel kullanıcıları; önbelleğe alınmaz
  assert.equal((await new Istemci().req('doc.file', { params: { id: doc.id } })).status, 401, 'oturumsuz erişim yok');
  assert.equal((await new Istemci().req('doc.upload', { body: { filename: 'x.pdf', data: 'JVBERi0=' } })).status, 401);
  const fs2 = await sat.req('doc.file', { params: { id: doc.id } }); assert.equal(fs2.status, 200, 'satış kullanıcısı (yetkili personel) erişir');
  assert.match(f.headers.get('cache-control'), /no-store/); assert.equal(f.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await yon.req('doc.file', { params: { id: 999999 } })).status, 404);
  // fiyatı 0 olan kalemle teklif müşteriye iletilemez
  const sifir = ok(await yon.req('quote.save', { body: { ...base, items: [{ product_code: 'BD-D01', qty: 1, unit_price: '0' }, { product_code: 'BD-D02', qty: 1, unit_price: '3' }] } }));
  const red = await yon.req('quote.status', { body: { id: sifir.id, status: 'iletildi' } });
  assert.equal(red.status, 409); assert.match(red.data.error, /BD-D01/);
  // gönder → revize: alanlar yeni revizyonda korunur
  ok(await yon.req('quote.status', { body: { id: t.id, status: 'iletildi' } }));
  const rv = ok(await yon.req('quote.revise', { body: { id: t.id } }));
  assert.equal(rv.customer_ref, 'TR-REF-0001'); assert.equal(rv.totals.toplam, 7118); assert.equal(rv.items[0].doc_id, doc.id); assert.equal(Number(rv.items[0].moq), 10);
  // eski teklifler: yeni alanlar boş, hesap değişmez
  const eski = ok(await yon.req('quote', { params: { id: hisarTeklif.id } }));
  assert.equal(eski.totals.toplam, 9900); assert.equal(eski.customer_ref, null); assert.equal(Number(eski.dealer_discount_pct), 0);
});

test('tedarikçi formu: talep bilgileri kaydedilir; katalog dışı orijinal ürün yalnızca yönetici kararıyla teklife alınır', async () => {
  const up = ok(await yukle('cerceveli-tedarikci.pdf', { customer_id: hisarMusteri.id }));
  const r = ok(await yon.req('request', { params: { id: up.id } }));
  assert.equal(r.lines.length, 1); assert.equal(r.doc_info.talep_no, 'KP1234'); assert.equal(r.doc_info.firma, 'KURGUPARTS');
  assert.ok(r.title.includes('KP1234'));
  assert.ok(r.sections.some(b => b.baslik === 'Ticari koşullar (ürün değil)'));
  // BD-G12 → katalogdaki BD-G12-YLW; orijinal istendiği için muadil kararı yalnızca yönetici
  const l = r.lines[0];
  assert.equal(l.suggestion, 'BD-G12-YLW');
  // bu satırda katalog dışı ürün yok
  assert.equal((await yon.req('request.line', { body: { line_id: l.id, decision: 'katalog_disi', qty: '6' } })).status, 400);
  assert.equal((await sat.req('request.line', { body: { line_id: l.id, decision: 'muadil_onaylandi', code: 'BD-G13-BLUE', qty: '6' } })).status, 403, 'orijinal istendiğinde muadil kararı satışta değil');
  ok(await yon.req('request.line', { body: { line_id: l.id, decision: 'manuel', code: 'BD-G12-YLW', qty: '6' } }));
  const q = ok(await yon.req('request.toQuote', { body: { id: up.id, currency: 'TRY' } }));
  const tq = ok(await yon.req('quote', { params: { id: q.quote_id } }));
  assert.equal(tq.customer_ref, 'KP1234', 'müşteri talep referansı teklife taşınır');
  assert.equal(tq.items[0].stock_status, 'teyit', 'stok garantisi verilmez');
});

test('katalog dışı orijinal ürün (sitede sayfası olmayan BD-G52): satış ekler, yönetici onaylar; fiyat / stok teyitsiz kalır', async () => {
  const up = ok(await yon.req('request.upload', { body: { text: 'BDG52 BOSHI güvenlik kilidi kelepçe iç boşluğu 25 mm, kanca tipi çelik  3 adet', customer_id: hisarMusteri.id } }));
  const l = ok(await yon.req('request', { params: { id: up.id } })).lines[0];
  assert.equal(l.match_kind, 'katalog_disi'); assert.equal(l.suggestion, null); assert.equal(l.analysis.katalog_disi.kod, 'BD-G52');
  assert.equal((await sat.req('request.line', { body: { line_id: l.id, decision: 'katalog_disi' } })).status, 403, 'katalog dışı ürün kararı yöneticide');
  ok(await yon.req('request.line', { body: { line_id: l.id, decision: 'katalog_disi' } }));
  const q = ok(await yon.req('request.toQuote', { body: { id: up.id, currency: 'EUR' } }));
  const it = ok(await yon.req('quote', { params: { id: q.quote_id } })).items[0];
  assert.equal(it.product_code, 'BD-G52'); assert.equal(it.match_type, 'katalog_disi'); assert.equal(it.catalog_code, null);
  assert.equal(Number(it.unit_price), 0); assert.equal(it.stock_status, 'teyit'); assert.match(it.note, /tedarikçiden teyit/);
});

test('orijinal ürün isteyen müşteriye muadil: teklifte kalem ve genel notta açıkça "orijinal değil" yazılır', async () => {
  const up = ok(await yon.req('request.upload', { body: { text: 'BDG52 BOSHI güvenlik kilidi kelepçe iç boşluğu 25 mm, kanca tipi çelik. Birebir aynı ürün istenmektedir.  4 adet', customer_id: hisarMusteri.id } }));
  const l = ok(await yon.req('request', { params: { id: up.id } })).lines[0];
  assert.ok(l.analysis.orijinal_istendi === true || l.analysis.katalog_disi, 'orijinal / katalog dışı tespit');
  ok(await yon.req('request.line', { body: { line_id: l.id, decision: 'muadil_onaylandi', code: 'BD-G51' } }));
  const q = ok(await yon.req('request.toQuote', { body: { id: up.id, currency: 'TRY' } }));
  const t = ok(await yon.req('quote', { params: { id: q.quote_id } }));
  assert.equal(t.items[0].match_type, 'muadil');
  if (l.analysis.orijinal_istendi) {
    assert.match(t.items[0].note, /MUADİL ÖNERİ – orijinal ürün değildir/);
    assert.match(t.notes, /orijinal ürün değildir/); assert.match(t.internal_note, /müşteri orijinal ürün istedi/);
  }
  // fiyat girilmeden gönderilemez
  assert.equal((await yon.req('quote.status', { body: { id: t.id, status: 'iletildi' } })).status, 409);
});

test('kötü dosyalar reddedilir', async () => {
  const b64 = s => Buffer.from(s).toString('base64');
  assert.equal((await yon.req('request.upload', { body: { filename: 'x.exe', data: b64('MZ....') } })).status, 415);
  assert.equal((await yon.req('request.upload', { body: { filename: 'x.xls', data: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]).toString('base64') } })).status, 415);
  assert.equal((await yon.req('request.upload', { body: { filename: 'x.pdf', data: b64('%PDF-1.4 bozuk') } })).status, 400);
  assert.equal((await yon.req('request.upload', { body: { filename: 'x.xlsx', data: b64('PK\u0003\u0004bozuk') } })).status, 400);
  assert.equal((await yon.req('request.upload', { body: { filename: 'buyuk.pdf', data: 'A'.repeat(4.7e6) } })).status, 413);
});

// ---------------- Ayarlar, kullanıcılar, işlem geçmişi, yedek ----------------
test('ayarlar ve kullanıcı yönetimi', async () => {
  const a = ok(await yon.req('settings'));
  assert.equal(a.teklif.onek, 'TKL');
  const n = ok(await yon.req('settings.save', { body: { firma: { ...a.firma, vergi_no: '1112223334' }, teklif: { ...a.teklif, gecerlilik_gun: 10 } } }));
  assert.equal(n.firma.vergi_no, '1112223334'); assert.equal(n.teklif.gecerlilik_gun, 10);
  assert.equal((await yon.req('user.save', { body: { name: 'Zayıf', email: 'z@test.local', role: 'satis', password: '123' } })).status, 400);
  const u = ok(await yon.req('user.save', { body: { name: 'Yeni Satış', email: 'yeni@test.local', role: 'satis', password: 'YeniSifre2026' } }));
  const me = ok(await yon.req('auth.me')).user;
  assert.equal((await yon.req('user.save', { body: { id: me.id, name: me.name, role: 'satis' } })).status, 400, 'kendi yetkisini düşüremez');
  const yeni = new Istemci(); ok(await yeni.login('yeni@test.local', 'YeniSifre2026'));
  ok(await yon.req('user.save', { body: { id: u.id, name: 'Yeni Satış', role: 'satis', active: false } }));
  assert.equal((await yeni.req('dashboard')).status, 401, 'pasifleştirilen kullanıcının oturumu kapanır');
});

test('şifre değişimi diğer oturumları kapatır', async () => {
  const a = new Istemci(), b = new Istemci();
  ok(await a.login('satis@test.local')); ok(await b.login('satis@test.local'));
  assert.equal((await a.req('auth.password', { body: { old: 'yanlis', new: 'YeniGuclu2027' } })).status, 400);
  ok(await a.req('auth.password', { body: { old: 'GucluSifre123', new: 'YeniGuclu2027' } }));
  assert.equal((await b.req('dashboard')).status, 401);
  assert.equal((await a.req('dashboard')).status, 200);
});

test('işlem geçmişi tutulur', async () => {
  const l = ok(await yon.req('audit', { params: { entity: 'teklif' } }));
  const acts = new Set(l.rows.map(r => r.action));
  for (const a of ['teklif_olusturuldu', 'teklif_durumu', 'teklif_revize', 'teklif_kopyalandi', 'teklif_silindi', 'teklif_takip']) assert.ok(acts.has(a), a);
  const g = ok(await yon.req('audit', { params: { entity: 'kullanici' } }));
  assert.ok(g.rows.some(r => r.action === 'giris_basarisiz') && g.rows.some(r => r.action === 'giris'));
});

test('yedek al ve geri yükle (gidiş-dönüş)', async () => {
  const ex = await yon.req('backup.export', { params: { files: '1' } });
  assert.equal(ex.status, 200);
  const data = JSON.parse(zlib.gunzipSync(ex.data).toString('utf8'));
  assert.match(ex.headers.get('content-disposition'), /attachment; filename="kose-yonetim-yedek-\d+\.json\.gz"/);
  assert.ok(data.tables.images.length >= 7, 'teklif görselleri yedekte');
  assert.equal(data.format, 'kose-yonetim-yedek');
  assert.ok(!JSON.stringify(data).includes('scrypt$'), 'şifre özetleri yedekte olmamalı');
  const sayi = Object.fromEntries(Object.entries(data.tables).map(([k, v]) => [k, v.length]));
  await raw.query(`DELETE FROM quote_items; DELETE FROM contact_log`);
  assert.equal((await yon.req('backup.import', { body: { data, confirm: 'evet' } })).status, 400);
  const r = ok(await yon.req('backup.import', { body: { gz: ex.data.toString('base64'), confirm: 'GERİ YÜKLE' } }));
  for (const t of ['customers', 'quotes', 'quote_items', 'requests', 'request_lines', 'contact_log', 'images']) assert.equal(r.counts[t], sayi[t], t);
  assert.ok(r.onceki_yedek, 'geri yüklemeden önce otomatik yedek alınır');
  const img = await yon.req('image', { params: { id: ok(await yon.req('quote', { params: { id: hisarTeklif.id } })).items[0].image_id } });
  assert.equal(img.status, 200, 'görsel geri yüklendi');
  const t = ok(await yon.req('quote', { params: { id: hisarTeklif.id } }));
  assert.equal(t.items.length, 7); assert.equal(t.totals.matrah, 8250);
  const f = await yon.req('request.file', { params: { id: 3 } }); assert.equal(f.status, 200);
  // yeni kayıtlar çakışmadan eklenebilmeli (sequence ayarı)
  ok(await yon.req('customer.save', { body: { company: 'Yedek Sonrası Ltd.' } }));
});

test('API yanıtları güvenlik başlıkları taşır, ayrıntılı hata sızdırmaz', async () => {
  const r = await yon.req('quote', { params: { id: 'abc' } });
  assert.equal(r.status, 400);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.match(r.headers.get('x-robots-tag'), /noindex/);
  const bad = await fetch(`${base}?r=customer.save`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-kose-yonetim': '1', cookie: yon.cookie }, body: '{bozuk' });
  assert.equal(bad.status, 400);
  assert.equal((await yon.req('olmayan.rota')).status, 404);
});

// ---------------- V1.1 ----------------
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const yeniTeklif = (items, extra = {}) => yon.req('quote.save', { body: { customer_id: hisarMusteri.id, currency: 'TRY', quote_date: '2026-12-25', valid_until: '2027-01-01', vat_rate: '20', vat_mode: 'haric', items, ...extra } });

test('V1.1 hazırlık: satış kullanıcısı yeni şifresiyle giriş yapar', async () => { ok(await sat.login('satis@test.local', 'YeniGuclu2027')); });

test('V1.1 katalog: ürün sayfalarından otomatik okunur (varyantlar dahil)', async () => {
  const k = ok(await yon.req('katalog'));
  assert.equal(k.count, 347); assert.equal(k.items.length, 347); assert.match(k.version, /^[0-9a-f]{16}$/);
  assert.ok(k.items.find(i => i.code === 'BD-D24').variants.includes('BD-D24W'));
  assert.ok(k.items.find(i => i.code === 'BD-K45/K46').variants.includes('BD-K46'));
});

test('V1.1 görsel teklif sürümüne sabitlenir; katalog görseli değişse de eski teklif değişmez', async () => {
  const t = ok(await yon.req('quote', { params: { id: hisarTeklif.id } }));
  for (const it of t.items) {
    assert.ok(Number.isInteger(it.image_id), `${it.product_code} görseli sabitlenmedi`);
    const g = await yon.req('image', { params: { id: it.image_id } });
    assert.equal(g.status, 200); assert.equal(g.headers.get('content-type'), 'image/webp');
    assert.equal(sha(g.data), sha(fs.readFileSync(new URL('..' + it.image, import.meta.url))), 'kopya dosyayla aynı');
  }
  // Katalogdaki görsel değişti (ör. BD-K01 görseli başka bir dosya oldu)
  const kat = katalogMod.katalog();
  const urun = kat.items.find(i => i.code === 'BD-K01');
  const eskiImg = urun.img; urun.img = '/urunler/bd-d01.webp';
  try {
    const yeni = ok(await yeniTeklif([{ product_code: 'BD-K01', qty: 1, unit_price: '1' }]));
    const eski = ok(await yon.req('quote', { params: { id: hisarTeklif.id } }));
    const eskiK01 = await raw.query(`SELECT qi.image_id FROM quote_items qi JOIN quotes q ON q.id=qi.quote_id WHERE qi.product_code='BD-K01' AND q.id<>$1 ORDER BY qi.id LIMIT 1`, [yeni.id]);
    assert.equal(yeni.items[0].image, '/urunler/bd-d01.webp');
    if (eskiK01.rows[0]) assert.notEqual(eskiK01.rows[0].image_id, yeni.items[0].image_id, 'eski teklifin görseli korunur');
    assert.ok(eski.items.every((it, i) => it.image_id === t.items[i].image_id));
    // taslak yeniden kaydedilse bile sabit görsel korunur
    const tekrar = ok(await yon.req('quote.save', { body: { ...yeni, items: yeni.items } }));
    assert.equal(tekrar.items[0].image_id, yeni.items[0].image_id);
    ok(await yon.req('quote.delete', { body: { id: yeni.id } }));
  } finally { urun.img = eskiImg; }
  // olmayan görsel 404, oturumsuz 401
  assert.equal((await yon.req('image', { params: { id: 999999 } })).status, 404);
  assert.equal((await new Istemci().req('image', { params: { id: t.items[0].image_id } })).status, 401);
});

test('V1.1 teklife özel ad, teknik açıklama ve görsel; ana katalog değişmez', async () => {
  const png = fs.readFileSync(new URL('./fixtures/ornek-gorsel.png', import.meta.url));
  const up = ok(await yon.req('image.upload', { body: { data: 'data:image/png;base64,' + png.toString('base64'), name: 'ozel.png' } }));
  assert.ok(Number.isInteger(up.id));
  assert.equal((await yon.req('image.upload', { body: { data: 'data:image/png;base64,' + Buffer.from('<svg/>').toString('base64') } })).status, 415, 'içerik gerçek görsel olmalı');
  const katOnce = JSON.stringify(ok(await yon.req('katalog')).items.find(i => i.code === 'BD-D24'));
  const t = ok(await yeniTeklif([
    { product_code: 'BD-D24W', qty: 2, unit_price: '4', edited: true, product_name: 'Minyatür sigorta kilidi – beyaz', specs: [{ k: 'Renk', v: 'Beyaz' }, { k: 'Kilit deliği', v: 'Ø8,6 mm' }], image_id: up.id },
    { product_code: 'BD-D24', qty: 1, unit_price: '4', edited: true, product_name: 'Görselsiz özel kalem', specs: [], image: null },
    { product_code: 'BD-D01', qty: 1, unit_price: '2', edited: true, product_name: 'Katalog görseli seçilmiş', specs: [{ k: 'Not', v: 'x' }], image: '/urunler/bd-d02.webp' },
  ]));
  assert.equal(t.items[0].product_name, 'Minyatür sigorta kilidi – beyaz'); assert.equal(t.items[0].edited, true); assert.equal(t.items[0].image_id, up.id);
  assert.deepEqual(t.items[0].specs, [{ k: 'Renk', v: 'Beyaz' }, { k: 'Kilit deliği', v: 'Ø8,6 mm' }]);
  assert.equal(t.items[0].catalog_code, 'BD-D24'); assert.equal(t.items[0].match_type, 'katalog');
  assert.equal(t.items[1].image_id, null);
  assert.equal(t.items[2].image, '/urunler/bd-d02.webp'); assert.ok(t.items[2].image_id);
  assert.equal(JSON.stringify(ok(await yon.req('katalog')).items.find(i => i.code === 'BD-D24')), katOnce, 'katalog değişmedi');
  // düzenlenmiş kalem yeniden kaydedilince düzenleme korunur; düzenleme kaldırılınca katalog kopyası geri gelmez, açıkça "edited:false" + yeni kalem gerekir
  const t2 = ok(await yon.req('quote.save', { body: { ...t, items: t.items } }));
  assert.equal(t2.items[0].product_name, 'Minyatür sigorta kilidi – beyaz');
  assert.equal((await yeniTeklif([{ product_code: 'BD-D01', qty: 1, unit_price: '1', edited: true, product_name: '' }])).status, 400);
  assert.equal((await yeniTeklif([{ product_code: 'BD-D01', qty: 1, unit_price: '1', edited: true, product_name: 'x', image: '/../../etc/passwd' }])).status, 400);
  assert.equal((await yeniTeklif([{ product_code: 'BD-D01', qty: 1, unit_price: '1', edited: true, product_name: 'x', image_id: 999999 }])).status, 400);
  ok(await yon.req('quote.delete', { body: { id: t.id } }));
});

test('V1.1 stok teklif özelinde teyit edilir; varsayılan teyit edilecek; kopyada sıfırlanır', async () => {
  const t = ok(await yeniTeklif([{ product_code: 'BD-D01', qty: 1, unit_price: '1' }, { product_code: 'BD-D02', qty: 1, unit_price: '1', stock_status: 'stokta' }, { product_code: 'BD-F01', qty: 1, unit_price: '1', stock_status: 'siparis', lead_time: '2 hafta' }]));
  assert.equal(t.items[0].stock_status, 'teyit'); assert.equal(t.items[0].stock_checked_at, null);
  assert.equal(t.items[1].stock_status, 'stokta'); assert.ok(t.items[1].stock_checked_at); assert.equal(t.items[1].stock_checked_by, 'Test Yönetici');
  assert.equal(t.items[2].stock_checked_at, null);
  const t2 = ok(await yon.req('quote.save', { body: { ...t, items: t.items } }));
  assert.equal(new Date(t2.items[1].stock_checked_at).getTime(), new Date(t.items[1].stock_checked_at).getTime(), 'teyit zamanı korunur');
  assert.equal((await yeniTeklif([{ product_code: 'BD-D01', qty: 1, unit_price: '1', stock_status: 'Stokta garanti' }])).status, 400);
  const k = ok(await yon.req('quote.copy', { body: { id: t.id } }));
  assert.equal(k.items[1].stock_status, 'teyit', 'kopyada eski teyit geçerli sayılmaz'); assert.equal(k.items[1].stock_checked_at, null);
  const a = ok(await yon.req('settings')); assert.equal(a.teklif.stok, undefined, 'katalog geneli stok varsayılanı yok');
  for (const id of [k.id, t.id]) ok(await yon.req('quote.delete', { body: { id } }));
});

test('V1.1 eşzamanlı teklif kaydında numaralar çakışmaz', async () => {
  const N = 15;
  const sonuc = await Promise.all(Array.from({ length: N }, () => yeniTeklif([{ product_code: 'BD-D01', qty: 1, unit_price: '1' }], { quote_date: '2098-01-02', valid_until: '2098-01-09' })));
  const nolar = sonuc.map(r => ok(r).number);
  assert.equal(new Set(nolar).size, N);
  assert.deepEqual(nolar.map(n => Number(n.slice(-4))).sort((a, b) => a - b), Array.from({ length: N }, (_, i) => i + 1));
  for (const r of sonuc) ok(await yon.req('quote.delete', { body: { id: r.data.id } }));
});

test('V1.1 yeni kullanıcı ilk girişte şifresini değiştirmeden veri göremez', async () => {
  ok(await yon.req('user.save', { body: { name: 'İlk Giriş', email: 'ilk@test.local', role: 'satis', password: 'GeciciSifre2026' } }));
  const c = new Istemci();
  const l = ok(await c.login('ilk@test.local', 'GeciciSifre2026'));
  assert.equal(l.user.must_change_password, true);
  assert.equal((await c.req('customers')).status, 403);
  assert.equal(ok(await c.req('auth.me')).user.must_change_password, true);
  assert.equal((await c.req('auth.password', { body: { old: 'GeciciSifre2026', new: 'GeciciSifre2026' } })).status, 400, 'aynı şifre olmaz');
  ok(await c.req('auth.password', { body: { old: 'GeciciSifre2026', new: 'KalıcıSifre2027' } }));
  assert.equal((await c.req('customers')).status, 200);
});

test('V1.1 veritabanı içi yedek, indirme, geri yükleme ve ortam koruması', async () => {
  const s = ok(await yon.req('backup.snapshot', { body: {} }));
  assert.equal(s.kind, 'elle'); assert.ok(s.size > 100); assert.ok(s.counts.quotes > 0);
  assert.equal((await sat.req('backup.snapshot', { body: {} })).status, 403);
  const l = ok(await yon.req('backups'));
  assert.ok(l.rows.some(r => r.id === s.id)); assert.equal(l.ortam, 'test');
  const dl = await yon.req('backup.export', { params: { id: s.id } });
  assert.equal(dl.status, 200); assert.equal(dl.data[0], 0x1f);
  const musteriSay = (await raw.query('SELECT count(*)::int n FROM customers')).rows[0].n;
  ok(await yon.req('customer.save', { body: { company: 'Yedekten Sonra Eklenen' } }));
  const r = ok(await yon.req('backup.import', { body: { snapshot_id: s.id, confirm: 'GERİ YÜKLE' } }));
  assert.equal(r.counts.customers, musteriSay);
  assert.equal((await raw.query('SELECT count(*)::int n FROM customers')).rows[0].n, musteriSay);
  // üretim ortamından alınmış bir yedek test veritabanına onaysız yüklenmez (ve tersi)
  const d = JSON.parse(zlib.gunzipSync(dl.data)); d.ortam = 'uretim';
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(d))).toString('base64');
  assert.equal((await yon.req('backup.import', { body: { gz, confirm: 'GERİ YÜKLE' } })).status, 409);
  ok(await yon.req('backup.import', { body: { gz, confirm: 'GERİ YÜKLE', capraz_onay: true } }));
  // saklama sınırı: elle yedekler en fazla 10
  for (let i = 0; i < 11; i++) ok(await yon.req('backup.snapshot', { body: {} }));
  assert.equal((await raw.query(`SELECT count(*)::int n FROM backups WHERE kind='elle'`)).rows[0].n, 10);
});

test('V1.1 veritabanı ortam etiketi: test veritabanı üretim dağıtımında kullanılamaz', async () => {
  const db = await import('../api/_lib/db.js');
  await db.ortamKontrol(); // test == test
  const eski = process.env.VERCEL_ENV;
  process.env.VERCEL_ENV = 'production';
  try { await assert.rejects(db.ortamKontrol(), e => e.status === 503 && e.ortam); }
  finally { if (eski === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = eski; }
});

test('V1.1 sistem testi uçtan uca geçer ve geçici kayıtları temizler', async () => {
  const usersOnce = (await raw.query('SELECT count(*)::int n FROM users')).rows[0].n;
  assert.equal((await sat.req('system.test', { body: {} })).status, 403);
  const r = ok(await yon.req('system.test', { body: {} }));
  const kotu = r.sonuc.filter(x => !x.ok);
  assert.ok(r.gecti, JSON.stringify(kotu));
  assert.ok(r.sonuc.length >= 18);
  assert.equal((await raw.query('SELECT count(*)::int n FROM users')).rows[0].n, usersOnce);
  assert.equal((await raw.query(`SELECT count(*)::int n FROM counters WHERE name='teklif-2099'`)).rows[0].n, 0);
  const info = ok(await yon.req('system.info'));
  assert.equal(info.ortam, 'test'); assert.equal(info.katalog.urun, 347);
});


test('şema betiği tekrar çalıştırılabilir: yeni durum değerlerini (katalog dışı) taşıyan kayıtlar varken soğuk başlatma bozulmaz', async () => {
  const { _sema } = await import('../api/_lib/db.js');
  const c = new pg.Client({ connectionString: URL_ }); await c.connect();
  try {
    const n = (await c.query(`SELECT count(*)::int n FROM request_lines WHERE match_kind='katalog_disi' OR decision='katalog_disi'`)).rows[0].n;
    const m = (await c.query(`SELECT count(*)::int n FROM quote_items WHERE match_type='katalog_disi'`)).rows[0].n;
    assert.ok(n > 0 && m > 0, 'önceki testler katalog dışı kayıt oluşturmuş olmalı');
    await c.query(_sema()); await c.query(_sema());
  } finally { await c.end(); }
});

test('müşteri hitabı: kaydedilir, geçersiz değer reddedilir, teklife (anlık kopya) taşınır; eski kayıtlar "otomatik"', async () => {
  assert.equal((await yon.req('customer.save', { body: { company: 'Hitap Deneme', contact: 'Deniz Aksoy', salutation: 'bayan' } })).status, 400);
  const c = ok(await yon.req('customer.save', { body: { company: 'Hitap Deneme', contact: 'Deniz Aksoy', salutation: 'hanim' } }));
  assert.equal(c.salutation, 'hanim');
  const c2 = ok(await yon.req('customer.save', { body: { company: 'Hitap Yok', contact: 'Yusuf' } }));
  assert.equal(c2.salutation, 'otomatik', 'seçim gönderilmezse otomatik');
  const q = ok(await yon.req('quote.save', { body: { customer_id: c.id, currency: 'TRY', quote_date: '2026-12-25', valid_until: '2026-12-31', vat_rate: '20', vat_mode: 'haric',
    items: [{ product_code: 'BD-D01', qty: 1, unit_price: '2', stock_status: 'stokta' }] } }));
  const t = ok(await yon.req('quote', { params: { id: q.id } }));
  assert.equal(t.customer_snapshot.salutation, 'hanim');
  assert.equal(t.items[0].stock_status, 'stokta'); assert.ok(t.items[0].stock_checked_at, 'stokta teyidi damgalanır');
  ok(await yon.req('customer.save', { body: { id: c.id, company: 'Hitap Deneme', contact: 'Deniz Aksoy', salutation: 'hitapsiz' } }));
  assert.equal(ok(await yon.req('customer', { params: { id: c.id } })).customer?.salutation ?? ok(await yon.req('customer', { params: { id: c.id } })).salutation, 'hitapsiz');
});
} // URL_
