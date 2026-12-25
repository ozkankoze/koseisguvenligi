// Kullanım: eski sürümle oluşturulmuş bir test veritabanında önce "eski", yeni sürümle "yeni" aşamasını çalıştırın:
//   node tools/gecis-testi.mjs eski <port>   (eski sürüm sunucusu)  →  node tools/gecis-testi.mjs yeni <port>   (yeni sürüm sunucusu)
// GECIS_DB ortam değişkeni test veritabanı adresidir; ÜRETİM VERİTABANINDA ÇALIŞTIRMAYIN (geri yükleme yapar).
// Veritabanı geçişi ve yedek testi: eski sürümle (V1.1) oluşmuş veritabanı → yeni sürüm (V1.4) ile açılır.
import pg from 'pg';
import fs from 'node:fs';
const [, , asama, port] = process.argv;
const DB = process.env.GECIS_DB || 'postgresql://postgres@localhost/kose_mig?host=/tmp&port=5433';
const base = `http://localhost:${port}/api/admin/`;
let cookie = '';
async function req(route, { body, params } = {}) {
  const qs = new URLSearchParams({ r: route, ...(params || {}) }); const m = body ? 'POST' : 'GET';
  const r = await fetch(`${base}?${qs}`, { method: m, headers: { ...(cookie ? { cookie } : {}), ...(m !== 'GET' ? { 'content-type': 'application/json', 'x-kose-yonetim': '1' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer());
  if (r.status !== 200) throw new Error(`${route} ${r.status} ${JSON.stringify(data).slice(0, 200)}`);
  return data;
}
// eski sürümde de var olan sütunlar üzerinden parmak izi
const TABLO = { customers: 'id', quotes: 'id', quote_items: 'id', quote_events: 'id', requests: 'id', request_lines: 'id', images: 'id', settings: 'key', counters: 'name', contact_log: 'id' };
async function izler(c, kolonlar) {
  const out = {};
  for (const [t, k] of Object.entries(TABLO)) {
    const cols = kolonlar?.[t] || (await c.query(`SELECT column_name FROM information_schema.columns WHERE table_name=$1 ORDER BY ordinal_position`, [t])).rows.map(r => r.column_name);
    const tip = Object.fromEntries((await c.query(`SELECT column_name, data_type FROM information_schema.columns WHERE table_name=$1`, [t])).rows.map(r => [r.column_name, r.data_type]));
    // yedek biçimi zaman damgalarını milisaniye hassasiyetinde taşır (JSON); karşılaştırma milisaniye düzeyinde
    const sec = cols.map(x => (tip[x] || '').startsWith('timestamp') ? `date_trunc('milliseconds', "${x}") AS "${x}"` : `"${x}"`);
    const r = await c.query(`SELECT count(*)::int n, md5(coalesce(string_agg(row_to_json(x)::text, '|' ORDER BY x.${k}), '')) h FROM (SELECT ${sec.join(',')} FROM ${t}) x`);
    out[t] = { n: r.rows[0].n, h: r.rows[0].h, cols };
  }
  return out;
}
const c = new pg.Client({ connectionString: DB }); await c.connect();
if (!process.env.GECIS_EPOSTA || !process.env.GECIS_SIFRE) throw new Error('GECIS_EPOSTA ve GECIS_SIFRE (test kullanıcısı) gerekli');
await req('auth.login', { body: { email: process.env.GECIS_EPOSTA, password: process.env.GECIS_SIFRE } });
if (asama === 'eski') {
  const sv = (await c.query(`SELECT value FROM meta WHERE key='schema_version'`)).rows[0].value;
  const snap = await req('backup.snapshot', { body: {} });
  fs.writeFileSync('./test-out/gecis-eski-yedek.json.gz', await req('backup.export', { params: { id: snap.id } }));
  const iz = await izler(c);
  const tek = (await req('quotes', {})).rows || (await req('quotes', {}));
  fs.writeFileSync('./test-out/gecis-eski.json', JSON.stringify({ sv, iz, snap: snap.id }));
  console.log('eski şema', sv, Object.fromEntries(Object.entries(iz).map(([t, v]) => [t, v.n])), 'yedek', snap.id);
} else {
  const eski = JSON.parse(fs.readFileSync('./test-out/gecis-eski.json'));
  const kolon = Object.fromEntries(Object.entries(eski.iz).map(([t, v]) => [t, v.cols]));
  const sv = (await c.query(`SELECT value FROM meta WHERE key='schema_version'`)).rows[0].value;
  const iz = await izler(c, kolon);
  const fark = Object.entries(iz).filter(([t, v]) => v.h !== eski.iz[t].h || v.n !== eski.iz[t].n).map(([t]) => t);
  console.log('yeni şema', sv, '| geçişten sonra değişen tablo:', fark.length ? fark : 'yok');
  // yeni sütunların varsayılanları
  const q = (await c.query(`SELECT id, dealer_discount_pct, shipping_cost, customer_ref FROM quotes`)).rows;
  console.log('eski tekliflerde yeni alanlar:', JSON.stringify(q));
  // eski teklif API üzerinden açılır, toplamlar aynı
  for (const r of q) { const t = await req('quote', { params: { id: r.id } }); console.log(' teklif', t.label, 'toplam', t.totals.toplam, 'kalem', t.items.length); }
  for (const r of (await c.query('SELECT id FROM requests')).rows) { const t = await req('request', { params: { id: r.id } }); console.log(' talep', r.id, 'satır', t.lines.length); }
  // yedekler: eski sürümün aldığı anlık yedek ve dışa aktarılmış dosya yeni şemaya geri yüklenir
  const liste = await req('backups'); console.log('yedek listesi', liste.rows.length);
  const yeni = await req('backup.snapshot', { body: {} }); console.log('yeni anlık yedek', yeni.id, JSON.stringify(yeni.counts || {}).slice(0, 200));
  await c.query(`UPDATE quotes SET notes='GEÇİCİ DEĞİŞİKLİK' WHERE id=(SELECT min(id) FROM quotes)`);
  const g1 = await req('backup.import', { body: { confirm: 'GERİ YÜKLE', snapshot_id: eski.snap } });
  const iz2 = await izler(c, kolon);
  const fark2 = Object.entries(iz2).filter(([t, v]) => v.h !== eski.iz[t].h || v.n !== eski.iz[t].n).map(([t]) => t);
  console.log('eski sürüm yedeğinden geri yükleme:', JSON.stringify(g1.counts).slice(0, 160), '| eski veriyle fark:', fark2.length ? fark2 : 'yok');
  const g2 = await req('backup.import', { body: { confirm: 'GERİ YÜKLE', gz: fs.readFileSync('./test-out/gecis-eski-yedek.json.gz').toString('base64') } });
  const iz3 = await izler(c, kolon);
  console.log('dışa aktarılmış eski yedek dosyasından geri yükleme:', Object.entries(iz3).filter(([t, v]) => v.h !== eski.iz[t].h).length ? 'FARK VAR' : 'eski veriyle aynı');
  const g3 = await req('backup.import', { body: { confirm: 'GERİ YÜKLE', snapshot_id: yeni.id } });
  const iz4 = await izler(c, kolon);
  console.log('yeni sürüm yedeğinden geri yükleme:', Object.entries(iz4).filter(([t, v]) => v.h !== eski.iz[t].h).length ? 'FARK VAR' : 'eski veriyle aynı', '| sayılar', JSON.stringify(g3.counts).slice(0, 120));
  const st = await req('system.test', { body: {} }).catch(e => ({ hata: e.message }));
  console.log('sistem testi:', JSON.stringify(st).slice(0, 300));
}
await c.end();
