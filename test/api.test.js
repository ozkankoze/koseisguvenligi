// Uçtan uca API testleri — gerçek Postgres üzerinde çalışır (TEST_DATABASE_URL).
// Çalıştırma: TEST_DATABASE_URL=postgres://... node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import pg from 'pg';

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
    items: HISAR.map(([product_code, qty, unit_price]) => ({ product_code, qty, unit_price, stock_status: 'Stokta', lead_time: 'Aynı gün kargo' })),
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

test('karışık liste: muadil/belirsiz ayrımı, uyarılar, onaysız satır teklife girmez', async () => {
  const up = ok(await yukle('karisik-talep.xlsx', { customer_id: hisarMusteri.id }));
  const r = ok(await yon.req('request', { params: { id: up.id } }));
  const by = s => r.lines.find(l => l.raw.includes(s));
  assert.equal(by('S31').match_kind, 'muadil'); assert.ok(by('S31').confidence <= 80);
  assert.ok(by('S31').warnings.some(w => w.includes('katalogda yok')));
  assert.equal(by('Hidrolik').match_kind, 'yok');
  const mavi = by('alüminyum 76 mm mavi');
  assert.equal(mavi.match_kind, 'birebir');
  assert.ok(mavi.warnings.some(w => w.startsWith('Malzeme')) && mavi.warnings.some(w => w.startsWith('Ölçü')) && mavi.warnings.some(w => w.startsWith('Renk')));
  assert.ok(mavi.confidence < 70);
  assert.ok(by('G01-RED |').warnings.some(w => w.includes('öneki')));
  const kel = by('Kelebek'); assert.equal(kel.match_kind, 'muadil'); assert.ok(kel.candidates[0].type.includes('Vana'));
  assert.ok(r.lines.every(l => l.match_kind === 'birebir' || l.confidence <= 80), 'muadil güveni %80 üstüne çıkmaz');
  // birebir onayı yalnız kod eşleşmesinde
  assert.equal((await yon.req('request.line', { body: { line_id: by('S31').id, decision: 'onaylandi' } })).status, 400);
  // toplu onay uyarılı birebirleri atlar
  const t = ok(await yon.req('request.approveExact', { body: { id: up.id } })); assert.equal(t.approved, 0);
  // muadil onayı + elle seçim
  ok(await yon.req('request.line', { body: { line_id: by('S31').id, decision: 'muadil_onaylandi', code: by('S31').suggestion } }));
  ok(await yon.req('request.line', { body: { line_id: kel.id, decision: 'manuel', code: 'BD-F36-1' } }));
  assert.equal((await yon.req('request.line', { body: { line_id: kel.id, decision: 'manuel', code: 'UYDURMA-1' } })).status, 400);
  const q = ok(await yon.req('request.toQuote', { body: { id: up.id, currency: 'TRY' } }));
  assert.equal(q.aktarilan, 2); assert.equal(q.bekleyen, 8);
  const tq = ok(await yon.req('quote', { params: { id: q.quote_id } }));
  assert.ok(tq.items.every(i => i.match_type === 'muadil'));
  assert.ok(tq.items[0].note.startsWith('Muadil öneri'));
  assert.ok(tq.internal_note.includes('8 satır onaylanmadığı için aktarılmadı'));
});

test('PDF ve CSV talepleri okunur; metin yapıştırma çalışır', async () => {
  const p = ok(await yukle('talep.pdf'));
  const r = ok(await yon.req('request', { params: { id: p.id } }));
  assert.equal(r.lines.length, 5);
  assert.deepEqual(r.lines.map(l => l.match_kind), ['birebir', 'birebir', 'muadil', 'birebir', 'belirsiz']);
  assert.deepEqual(r.lines.map(l => Number(l.qty)), [12, 4, 3, 2, 1]);
  const dosya = await yon.req('request.file', { params: { id: p.id } });
  assert.equal(dosya.status, 200); assert.equal(dosya.data.slice(0, 5).toString(), '%PDF-');
  const c = ok(await yukle('talep.csv'));
  const rc = ok(await yon.req('request', { params: { id: c.id } }));
  assert.equal(rc.lines.length, 3); assert.equal(rc.lines[2].match_kind, 'muadil');
  const tx = ok(await yon.req('request.upload', { body: { text: 'BD-G01-RED kırmızı asma kilit  10 adet\nKüresel vana kilidi DN25  4 adet' } }));
  const rt = ok(await yon.req('request', { params: { id: tx.id } }));
  assert.deepEqual(rt.lines.map(l => [l.match_kind, Number(l.qty)]), [['birebir', 10], ['muadil', 4]]);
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
  const data = ex.data;
  assert.match(ex.headers.get('content-disposition'), /attachment/);
  assert.equal(data.format, 'kose-yonetim-yedek');
  assert.ok(!JSON.stringify(data).includes('scrypt$'), 'şifre özetleri yedekte olmamalı');
  const sayi = Object.fromEntries(Object.entries(data.tables).map(([k, v]) => [k, v.length]));
  await raw.query(`DELETE FROM quote_items; DELETE FROM contact_log`);
  assert.equal((await yon.req('backup.import', { body: { data, confirm: 'evet' } })).status, 400);
  const r = ok(await yon.req('backup.import', { body: { data, confirm: 'GERİ YÜKLE' } }));
  for (const t of ['customers', 'quotes', 'quote_items', 'requests', 'request_lines', 'contact_log']) assert.equal(r.counts[t], sayi[t], t);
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
}
