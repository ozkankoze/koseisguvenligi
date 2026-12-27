import { q, one, all, tx } from './db.js';
import { V, HttpError, vergiNoGecerli } from './valid.js';
import { login, logout, hashPassword, verifyPassword, passwordProblem, dropOtherSessions } from './auth.js';
import { urunKopyasi, kodBul, katalogListesi } from './katalog.js';
import { denemeBildirimi } from './bildirim.js';
import { yedekVerisi, sikistir, ac, anlikYedek, geriYukle, refCoz, PARCA, YUKLEME_PARCA } from './yedek.js';
import nodeCrypto from 'node:crypto';
import { veritabaniOrtami } from './db.js';
import { videoRotalari } from './video.js';
import { gorselKaydet, katalogGorseli, katalogYoluGecerli, mimeBul } from './gorsel.js';
import { hesapla, DURUMLAR, ACIK_DURUMLAR, PARA_BIRIMLERI, STOK_KODLARI, STOK_TEYITLI } from '../../yonetim/js/hesap.js';

const DURUM_KODLARI = DURUMLAR.map(d => d[0]);
const BUGUN = `(now() AT TIME ZONE 'Europe/Istanbul')::date`;
const ILETISIM_TURLERI = ['telefon', 'whatsapp', 'eposta', 'toplanti', 'ziyaret', 'not'];

const yedekAdi = tarih => `kose-yonetim-yedek-${tarih.toISOString().slice(0, 16).replace(/[-:T]/g, '')}.json.gz`;
async function yedekHazirla(id, dosyalar) {
  if (id) {
    const b = await one('SELECT data, created_at, refs FROM backups WHERE id=$1', [id]);
    if (!b) throw new HttpError(404, 'Yedek bulunamadı.');
    return { gz: b.refs?.length ? sikistir(await refCoz(ac(b.data))) : b.data, tarih: new Date(b.created_at) };
  }
  return { gz: sikistir(await yedekVerisi({ dosyalar })), tarih: new Date() };
}

export const VARSAYILAN_AYARLAR = {
  firma: {
    unvan: 'Köse İş Güvenliği',
    adres: 'Altınşehir Mahallesi, Ermiş Sokak No:12, 34775 Ümraniye / İstanbul',
    telefon: '0542 237 12 83',
    whatsapp: '905422371283',
    eposta: 'info@koseisguvenligi.com',
    web: 'www.koseisguvenligi.com',
    vergi_dairesi: '', vergi_no: '', iban: '',
    // KVKK aydınlatma metninde gösterilir (isteğe bağlı alanlar boşsa metinde yer almaz)
    ticari_unvan: '', posta_kodu: '', kep: '', mersis: '',
  },
  teklif: {
    onek: 'TKL',
    gecerlilik_gun: 7,
    kdv: 20,
    kdv_modu: 'haric',
    para: 'TRY',
    odeme: 'Peşin',
    kargo: 'Alıcı ödemeli',
    teslimat: 'Sipariş onayına istinaden aynı gün kargo.',
    kosullar: 'Fiyatlarımıza KDV dahil değildir (aksi belirtilmedikçe).\nTeklif, geçerlilik tarihine kadar geçerlidir.\nÖzel üretim ve kişiselleştirilmiş ürünlerde iade kabul edilmez.',
  },
};

// ---------- yardımcılar ----------
async function audit(ctx, action, entity, entityId, detail, db) {
  const run = db ? db.q : q;
  await run(`INSERT INTO audit_log(user_id,user_name,action,entity,entity_id,detail,ip) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [ctx.user?.id || null, ctx.user?.name || null, action, entity || null, entityId != null ? String(entityId) : null,
     detail ? JSON.stringify(detail) : null, ctx.ip || null]);
}
const yoneticiMi = ctx => { if (ctx.user.role !== 'yonetici') throw new HttpError(403, 'Bu işlem için yönetici yetkisi gerekir.'); };
const idAl = (src, k = 'id', label = 'Kayıt') => { const v = new V(src); const id = v.int(k, { req: true, label }); v.done(); return id; };

export async function ayarlar(db = { all }) {
  const rows = await db.all('SELECT key, value FROM settings');
  const out = JSON.parse(JSON.stringify(VARSAYILAN_AYARLAR));
  for (const r of rows) if (out[r.key]) Object.assign(out[r.key], r.value);
  return out;
}

async function sureDolanlariIsle() {
  const rows = await all(`UPDATE quotes SET status='suresi_doldu', updated_at=now()
    WHERE superseded_by IS NULL AND status IN ('iletildi','degerlendirmede') AND valid_until < ${BUGUN}
    RETURNING id, status`);
  for (const r of rows) {
    await q(`INSERT INTO quote_events(quote_id,kind,to_status,note) VALUES ($1,'durum','suresi_doldu','Geçerlilik tarihi geçti (otomatik)')`, [r.id]);
  }
}

function musteriAlanlari(src) {
  const v = new V(src);
  const m = {
    company: v.str('company', { req: true, max: 200, label: 'Firma unvanı' }),
    contact: v.str('contact', { max: 120, label: 'Yetkili kişi' }),
    salutation: v.oneOf('salutation', ['otomatik', 'bey', 'hanim', 'hitapsiz'], { req: false, label: 'Hitap' }) || 'otomatik',
    phone: v.phone('phone', { label: 'Telefon' }),
    whatsapp: v.phone('whatsapp', { label: 'WhatsApp' }),
    email: v.email('email'),
    tax_no: v.str('tax_no', { max: 20, label: 'Vergi numarası' }),
    tax_office: v.str('tax_office', { max: 120, label: 'Vergi dairesi' }),
    address: v.str('address', { max: 500, label: 'Adres' }),
    sector: v.str('sector', { max: 80, label: 'Sektör' }),
    notes: v.str('notes', { max: 4000, label: 'Notlar' }),
    follow_up_date: v.date('follow_up_date', { label: 'Takip tarihi' }),
    follow_up_note: v.str('follow_up_note', { max: 300, label: 'Takip notu' }),
  };
  if (m.tax_no && !vergiNoGecerli(m.tax_no)) v.fail('tax_no', 'Vergi numarası 10 (VKN) veya 11 (TCKN) haneli olmalı.');
  if (m.tax_no) m.tax_no = m.tax_no.replace(/\s/g, '');
  v.done();
  return m;
}

async function musteriKaydet(db, m, id) {
  if (m.tax_no) {
    const dup = await db.one('SELECT id, company FROM customers WHERE tax_no=$1 AND deleted_at IS NULL AND id<>$2', [m.tax_no, id || 0]);
    if (dup) throw new HttpError(409, `Bu vergi numarası "${dup.company}" kaydında zaten var.`);
  }
  const cols = Object.keys(m);
  if (id) {
    const r = await db.one(`UPDATE customers SET ${cols.map((c, i) => `${c}=$${i + 1}`).join(',')}, updated_at=now()
      WHERE id=$${cols.length + 1} AND deleted_at IS NULL RETURNING *`, [...cols.map(c => m[c]), id]);
    if (!r) throw new HttpError(404, 'Müşteri bulunamadı.');
    return r;
  }
  return db.one(`INSERT INTO customers(${cols.join(',')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(',')}) RETURNING *`, cols.map(c => m[c]));
}

const snapshotOf = c => ({
  company: c.company, contact: c.contact, salutation: c.salutation || 'otomatik', phone: c.phone, whatsapp: c.whatsapp, email: c.email,
  tax_no: c.tax_no, tax_office: c.tax_office, address: c.address, sector: c.sector,
});

async function teklifNo(db, tarih) {
  const yil = tarih.slice(0, 4);
  const ay = await ayarlar(db); // işlem içindeki bağlantıyla (havuz kilitlenmesin)
  const onek = (ay.teklif.onek || 'TKL').replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 6) || 'TKL';
  const r = await db.one(`INSERT INTO counters(name,value) VALUES ($1,1)
    ON CONFLICT (name) DO UPDATE SET value=counters.value+1 RETURNING value`, ['teklif-' + yil]);
  return `${onek}-${yil}-${String(r.value).padStart(4, '0')}`;
}

function teklifAlanlari(src) {
  const v = new V(src);
  const t = {
    currency: v.oneOf('currency', PARA_BIRIMLERI, { label: 'Para birimi' }),
    quote_date: v.date('quote_date', { req: true, label: 'Teklif tarihi' }),
    valid_until: v.date('valid_until', { req: true, label: 'Geçerlilik tarihi' }),
    vat_rate: v.dec('vat_rate', { req: true, scale: 2, min: 0, max: 100, label: 'KDV oranı' }),
    vat_mode: v.oneOf('vat_mode', ['haric', 'dahil'], { label: 'KDV durumu' }),
    discount_pct: v.dec('discount_pct', { scale: 2, min: 0, max: 100, label: 'Genel iskonto', def: '0.00' }),
    payment_terms: v.str('payment_terms', { max: 300, label: 'Ödeme koşulu' }),
    shipping_terms: v.str('shipping_terms', { max: 300, label: 'Kargo koşulu' }),
    delivery_terms: v.str('delivery_terms', { max: 300, label: 'Sevkiyat' }),
    conditions: v.str('conditions', { max: 4000, label: 'Teklif koşulları' }),
    notes: v.str('notes', { max: 4000, label: 'Özel notlar' }),
    internal_note: v.str('internal_note', { max: 2000, label: 'İç not' }),
    follow_up_date: v.date('follow_up_date', { label: 'Takip tarihi' }),
    follow_up_note: v.str('follow_up_note', { max: 300, label: 'Takip notu' }),
    // isteğe bağlı ihracat / tedarik alanları
    shipping_cost: v.dec('shipping_cost', { scale: 2, min: 0, max: 1e9, label: 'Nakliye ücreti' }),
    dealer_discount_pct: v.dec('dealer_discount_pct', { scale: 2, min: 0, max: 100, label: 'Bayi / tedarikçi indirimi', def: '0.00' }),
    customer_ref: v.str('customer_ref', { max: 120, label: 'Müşteri talep referansı' }),
  };
  if (t.quote_date && t.valid_until && t.valid_until < t.quote_date) v.fail('valid_until', 'Geçerlilik tarihi teklif tarihinden önce olamaz.');
  v.done();
  return t;
}

// Kalemleri doğrula. Katalog ürünlerinde ad, teknik bilgi ve görsel sunucuda katalogdan alınır ve
// teklife sabitlenir (snapshot). Kullanıcı bir kalemi "teklife özel" düzenlediyse (edited) kendi metni ve
// seçtiği görsel kullanılır; ana katalog hiçbir durumda değişmez. Stok durumu kalem bazında teyit edilir.
function specsOku(list) {
  const arr = Array.isArray(list) ? list.slice(0, 12) : [];
  return arr.map(s => ({ k: String(s?.k || '').trim().slice(0, 60), v: String(s?.v || '').trim().slice(0, 300) })).filter(s => s.k && s.v);
}
async function kalemleriHazirla(db, ctx, items, quoteId) {
  if (!Array.isArray(items)) throw new HttpError(400, 'Ürün listesi geçersiz.');
  if (items.length > 400) throw new HttpError(400, 'Bir teklifte en fazla 400 kalem olabilir.');
  const eski = quoteId ? await db.all('SELECT * FROM quote_items WHERE quote_id=$1', [quoteId]) : [];
  const eskiMap = new Map(eski.map(e => [e.id, e]));
  const out = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i] || {};
    const v = new V(it);
    const sat = `${i + 1}. satır`;
    const code = v.str('product_code', { req: true, max: 60, label: `${sat}: ürün kodu` });
    const k = {
      qty: v.dec('qty', { req: true, scale: 2, min: 0.01, max: 1e7, label: `${sat}: adet` }),
      unit: v.str('unit', { max: 20, label: `${sat}: birim` }) || 'Adet',
      unit_price: v.dec('unit_price', { req: true, scale: 4, min: 0, max: 1e9, label: `${sat}: birim fiyat` }),
      discount_pct: v.dec('discount_pct', { scale: 2, min: 0, max: 100, label: `${sat}: iskonto`, def: '0.00' }),
      stock_status: v.oneOf('stock_status', STOK_KODLARI, { req: false, def: 'teyit', label: `${sat}: stok durumu` }) || 'teyit',
      lead_time: v.str('lead_time', { max: 80, label: `${sat}: teslim süresi` }),
      note: v.str('note', { max: 500, label: `${sat}: not` }),
      requested_text: v.str('requested_text', { max: 500 }),
      match_type: v.oneOf('match_type', ['katalog', 'muadil', 'manuel', 'katalog_disi'], { req: false, def: 'katalog' }) || 'katalog',
      // isteğe bağlı: ağırlık, ebat, minimum sipariş, teknik PDF
      weight_kg: v.dec('weight_kg', { scale: 3, min: 0, max: 1e6, label: `${sat}: ağırlık (kg)` }),
      dimensions: v.str('dimensions', { max: 80, label: `${sat}: ebat` }),
      moq: v.dec('moq', { scale: 2, min: 0.01, max: 1e7, label: `${sat}: minimum sipariş miktarı` }),
      doc_id: it.doc_id != null && it.doc_id !== '' ? Number(it.doc_id) : null,
    };
    if (k.doc_id !== null && (!Number.isInteger(k.doc_id) || !(await db.one('SELECT 1 FROM documents WHERE id=$1', [k.doc_id])))) v.fail('doc_id', `${sat}: teknik belge bulunamadı.`);
    const prevId = Number.isInteger(it.id) ? it.id : null;
    const prev = prevId && eskiMap.get(prevId);
    const ayniUrun = prev && prev.product_code === code;
    let snap;
    if (ayniUrun) {
      snap = { product_code: prev.product_code, catalog_code: prev.catalog_code, product_name: prev.product_name, image: prev.image, image_id: prev.image_id,
        category: prev.category, specs: prev.specs, edited: prev.edited };
      k.match_type = ['muadil', 'manuel', 'katalog_disi'].includes(prev.match_type) ? prev.match_type : k.match_type;
    } else if (k.match_type !== 'manuel' && k.match_type !== 'katalog_disi' && (snap = urunKopyasi(code))) {
      snap = { ...snap, image_id: null, edited: false };
    } else {
      snap = { product_code: code, catalog_code: kodBul(code)?.item.code || null, product_name: null, image: null, image_id: null, category: null, specs: [], edited: false };
      if (k.match_type !== 'katalog_disi') k.match_type = 'manuel';
    }
    // Teklife özel düzenleme (veya katalog dışı kalem): ad, teknik bilgi ve görsel istemciden gelir.
    if (it.edited === true || k.match_type === 'manuel' || (k.match_type === 'katalog_disi' && !ayniUrun)) {
      snap.product_name = v.str('product_name', { req: true, max: 300, label: `${sat}: ürün adı` });
      snap.specs = specsOku(it.specs);
      snap.edited = it.edited === true;
      if (it.image_id != null && it.image_id !== '') {
        const gid = Number(it.image_id);
        if (!Number.isInteger(gid) || !(await db.one('SELECT 1 FROM images WHERE id=$1', [gid]))) v.fail('image_id', `${sat}: görsel bulunamadı.`);
        snap.image_id = gid; snap.image = it.image && katalogYoluGecerli(it.image) ? it.image : null;
      } else if (it.image) {
        if (!katalogYoluGecerli(it.image)) v.fail('image', `${sat}: görsel yolu geçersiz.`);
        snap.image = it.image; snap.image_id = null;
      } else { snap.image = null; snap.image_id = null; }
    }
    v.done();
    // Görseli teklife sabitle
    if (!snap.image_id && snap.image) snap.image_id = await katalogGorseli(db, snap.image, ctx.user?.id);
    // Stok teyidi: "stokta / kısmi" seçimi, seçen kullanıcı ve zamanla kaydedilir.
    if (STOK_TEYITLI.includes(k.stock_status)) {
      if (ayniUrun && prev.stock_status === k.stock_status && prev.stock_checked_at) { k.stock_checked_at = prev.stock_checked_at; k.stock_checked_by = prev.stock_checked_by; }
      else { k.stock_checked_at = new Date().toISOString(); k.stock_checked_by = ctx.user?.name || null; }
    } else { k.stock_checked_at = null; k.stock_checked_by = null; }
    out.push({ ...snap, ...k, position: i + 1 });
  }
  return out;
}

async function teklifKaydet(db, ctx, quoteId, t, items, customer) {
  const tot = hesapla(items, t);
  const totals = { ...tot, satirlar: undefined, currency: t.currency };
  let row;
  if (quoteId) {
    row = await db.one(`UPDATE quotes SET customer_id=$1, customer_snapshot=$2, currency=$3, quote_date=$4, valid_until=$5, vat_rate=$6, vat_mode=$7,
      discount_pct=$8, payment_terms=$9, shipping_terms=$10, delivery_terms=$11, conditions=$12, notes=$13, internal_note=$14,
      follow_up_date=$15, follow_up_note=$16, totals=$17, shipping_cost=$19, dealer_discount_pct=$20, customer_ref=$21, updated_at=now() WHERE id=$18 RETURNING *`,
      [customer.id, snapshotOf(customer), t.currency, t.quote_date, t.valid_until, t.vat_rate, t.vat_mode, t.discount_pct,
       t.payment_terms, t.shipping_terms, t.delivery_terms, t.conditions, t.notes, t.internal_note, t.follow_up_date, t.follow_up_note,
       JSON.stringify(totals), quoteId, t.shipping_cost ?? null, t.dealer_discount_pct ?? 0, t.customer_ref ?? null]);
    await db.q('DELETE FROM quote_items WHERE quote_id=$1', [quoteId]);
  } else {
    const number = t.number || await teklifNo(db, t.quote_date);
    row = await db.one(`INSERT INTO quotes(number, revision, root_id, parent_id, customer_id, customer_snapshot, status, currency, quote_date, valid_until,
      vat_rate, vat_mode, discount_pct, payment_terms, shipping_terms, delivery_terms, conditions, notes, internal_note,
      follow_up_date, follow_up_note, totals, request_id, created_by, shipping_cost, dealer_discount_pct, customer_ref)
      VALUES ($1,$2,$3,$4,$5,$6,'taslak',$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26) RETURNING *`,
      [number, t.revision || 0, t.root_id || null, t.parent_id || null, customer.id, snapshotOf(customer), t.currency, t.quote_date, t.valid_until,
       t.vat_rate, t.vat_mode, t.discount_pct, t.payment_terms, t.shipping_terms, t.delivery_terms, t.conditions, t.notes, t.internal_note,
       t.follow_up_date, t.follow_up_note, JSON.stringify(totals), t.request_id || null, ctx.user.id, t.shipping_cost ?? null, t.dealer_discount_pct ?? 0, t.customer_ref ?? null]);
    if (!row.root_id) row = await db.one('UPDATE quotes SET root_id=id WHERE id=$1 RETURNING *', [row.id]);
  }
  for (const it of items) {
    await db.q(`INSERT INTO quote_items(quote_id, position, product_code, catalog_code, product_name, image, image_id, edited, category, specs, qty, unit, unit_price,
      discount_pct, stock_status, stock_checked_at, stock_checked_by, lead_time, match_type, requested_text, note, weight_kg, dimensions, moq, doc_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)`,
      [row.id, it.position, it.product_code, it.catalog_code, it.product_name, it.image, it.image_id || null, !!it.edited, it.category, JSON.stringify(it.specs || []), it.qty, it.unit,
       it.unit_price, it.discount_pct, it.stock_status || 'teyit', it.stock_checked_at || null, it.stock_checked_by || null, it.lead_time, it.match_type, it.requested_text, it.note,
       it.weight_kg ?? null, it.dimensions ?? null, it.moq ?? null, it.doc_id ?? null]);
  }
  return row;
}

async function teklifGetir(id, db = { one, all }) {
  const t = await db.one(`SELECT q.*, u.name AS created_by_name FROM quotes q LEFT JOIN users u ON u.id=q.created_by WHERE q.id=$1`, [id]);
  if (!t) throw new HttpError(404, 'Teklif bulunamadı.');
  t.items = await db.all('SELECT i.*, d.name AS doc_name, d.size AS doc_size FROM quote_items i LEFT JOIN documents d ON d.id=i.doc_id WHERE quote_id=$1 ORDER BY position', [id]);
  t.events = await db.all(`SELECT e.*, u.name AS user_name FROM quote_events e LEFT JOIN users u ON u.id=e.user_id WHERE quote_id=$1 ORDER BY at, e.id`, [id]);
  t.revisions = await db.all(`SELECT id, number, revision, status, created_at, superseded_by, totals FROM quotes WHERE root_id=$1 ORDER BY revision`, [t.root_id]);
  t.label = t.revision ? `${t.number}-R${t.revision}` : t.number;
  return t;
}

async function olay(db, ctx, quoteId, kind, from, to, note) {
  await db.q(`INSERT INTO quote_events(quote_id,kind,from_status,to_status,note,user_id) VALUES ($1,$2,$3,$4,$5,$6)`,
    [quoteId, kind, from || null, to || null, note || null, ctx.user?.id || null]);
}

// ---------- rotalar ----------
export const ROUTES = {
  // Video Yönetimi (yalnızca yönetici)
  ...videoRotalari({ audit, yoneticiMi }),

  // Oturum
  'POST auth.login': { public: true, fn: async ctx => {
    const v = new V(ctx.body); const email = v.str('email', { req: true, max: 160, label: 'E-posta' }); const pw = v.str('password', { req: true, max: 200, label: 'Şifre' }); v.done();
    try {
      const u = await login(ctx.req, ctx.res, email, ctx.body.password);
      ctx.user = u; await audit(ctx, 'giris', 'kullanici', u.id);
      return { user: u };
    } catch (e) {
      await audit({ ip: ctx.ip }, 'giris_basarisiz', 'kullanici', null, { email: String(email).slice(0, 80), status: e.status });
      throw e;
    }
    void pw;
  } },
  'POST auth.logout': { sifreDegisiminde: true, fn: async ctx => { await audit(ctx, 'cikis', 'kullanici', ctx.user.id); await logout(ctx.req, ctx.res); return { ok: true }; } },
  'GET auth.me': { sifreDegisiminde: true, fn: async ctx => ({ user: ctx.user }) },
  'POST auth.password': { sifreDegisiminde: true, fn: async ctx => {
    const u = await one('SELECT * FROM users WHERE id=$1', [ctx.user.id]);
    if (!verifyPassword(String(ctx.body.old || ''), u.pass_hash)) throw new HttpError(400, 'Mevcut şifre yanlış.');
    const p = passwordProblem(ctx.body.new); if (p) throw new HttpError(400, p);
    if (String(ctx.body.new) === String(ctx.body.old)) throw new HttpError(400, 'Yeni şifre mevcut şifreyle aynı olamaz.');
    await q('UPDATE users SET pass_hash=$1, must_change_password=false WHERE id=$2', [hashPassword(ctx.body.new), u.id]);
    await dropOtherSessions(u.id, ctx.req);
    await audit(ctx, 'sifre_degisti', 'kullanici', u.id);
    return { ok: true };
  } },

  // Pano
  'GET dashboard': { fn: async ctx => {
    await sureDolanlariIsle();
    const say = await one(`SELECT
      count(*) FILTER (WHERE TRUE)::int toplam,
      count(*) FILTER (WHERE status='taslak')::int taslak,
      count(*) FILTER (WHERE status IN ('iletildi','degerlendirmede','revizyon'))::int bekleyen,
      count(*) FILTER (WHERE status='onaylandi')::int onaylanan,
      count(*) FILTER (WHERE status='reddedildi')::int reddedilen,
      count(*) FILTER (WHERE status='suresi_doldu')::int suresi_dolan,
      count(*) FILTER (WHERE created_at >= date_trunc('month', now() AT TIME ZONE 'Europe/Istanbul'))::int bu_ay
      FROM quotes WHERE superseded_by IS NULL`);
    const bugunTalep = await all(`SELECT r.id, r.title, r.filename, r.source, r.created_at, c.company,
      (SELECT count(*)::int FROM request_lines l WHERE l.request_id=r.id) satir
      FROM requests r LEFT JOIN customers c ON c.id=r.customer_id
      WHERE (r.created_at AT TIME ZONE 'Europe/Istanbul')::date = ${BUGUN} ORDER BY r.created_at DESC`);
    // Tutarlar para birimine göre ayrı tutulur; kur bilgisi olmadan birleştirilmez.
    const tutarlar = await all(`SELECT currency,
      CASE WHEN status='onaylandi' THEN 'onaylanan' WHEN status IN ('iletildi','degerlendirmede','revizyon') THEN 'bekleyen'
           WHEN status='taslak' THEN 'taslak' WHEN status='reddedildi' THEN 'reddedilen' ELSE 'diger' END grup,
      count(*)::int adet, sum((totals->>'matrah')::bigint)::bigint matrah, sum((totals->>'toplam')::bigint)::bigint toplam
      FROM quotes WHERE superseded_by IS NULL GROUP BY 1,2 ORDER BY 1,2`);
    const takip = await all(`
      SELECT 'teklif' tur, q.id, q.number, q.revision, q.status, q.follow_up_date tarih, q.follow_up_note notu, q.customer_snapshot->>'company' company, q.customer_id,
        q.valid_until, q.totals FROM quotes q
      WHERE q.superseded_by IS NULL AND q.follow_up_date IS NOT NULL AND q.follow_up_date <= ${BUGUN} + 3 AND q.status NOT IN ('onaylandi','reddedildi')
      UNION ALL
      SELECT 'yanit_yok', q.id, q.number, q.revision, q.status, (q.sent_at AT TIME ZONE 'Europe/Istanbul')::date + 5, 'Gönderileli 5 gün oldu, yanıt kaydı yok', q.customer_snapshot->>'company', q.customer_id,
        q.valid_until, q.totals FROM quotes q
      WHERE q.superseded_by IS NULL AND q.status='iletildi' AND q.follow_up_date IS NULL AND q.sent_at < now() - interval '5 days'
      UNION ALL
      SELECT 'sure', q.id, q.number, q.revision, q.status, q.valid_until, 'Geçerlilik süresi doluyor', q.customer_snapshot->>'company', q.customer_id,
        q.valid_until, q.totals FROM quotes q
      WHERE q.superseded_by IS NULL AND q.status IN ('iletildi','degerlendirmede') AND q.valid_until BETWEEN ${BUGUN} AND ${BUGUN} + 2
      UNION ALL
      SELECT 'musteri', NULL, NULL, NULL, NULL, c.follow_up_date, c.follow_up_note, c.company, c.id, NULL, NULL FROM customers c
      WHERE c.deleted_at IS NULL AND c.follow_up_date IS NOT NULL AND c.follow_up_date <= ${BUGUN} + 3
      ORDER BY tarih NULLS LAST LIMIT 30`);
    const sonIslemler = await all(`SELECT id, at, user_name, action, entity, entity_id, detail FROM audit_log
      WHERE action NOT IN ('giris','cikis','giris_basarisiz','yedek_indirildi') ORDER BY at DESC LIMIT 12`);
    const sonTeklifler = await all(`SELECT id, number, revision, status, quote_date, currency, totals, customer_snapshot->>'company' company, updated_at
      FROM quotes WHERE superseded_by IS NULL ORDER BY updated_at DESC LIMIT 8`);
    const bugun = (await one(`SELECT ${BUGUN}::text d`)).d;
    let yedek = null;
    if (ctx.user.role === 'yonetici') {
      yedek = await one(`SELECT (SELECT max(created_at) FROM backups) son_yedek, (SELECT max(created_at) FROM backups WHERE kind='otomatik') son_otomatik,
        (SELECT max(at) FROM audit_log WHERE action='yedek_indirildi') son_indirme`);
      yedek.ortam = await veritabaniOrtami();
    }
    return { say, bugunTalep, tutarlar, takip, sonIslemler, sonTeklifler, bugun, yedek };
  } },

  // Müşteriler
  'GET customers': { fn: async ctx => {
    const v = new V(ctx.query);
    const s = v.str('q', { max: 100 }); const sector = v.str('sector', { max: 80 }); const f = v.oneOf('f', ['acik', 'takip', 'teklifsiz'], { req: false });
    const page = v.int('page', { min: 1, max: 10000 }) || 1; v.done();
    const w = ['c.deleted_at IS NULL']; const p = [];
    if (s) { p.push(`%${s.toLocaleLowerCase('tr')}%`); w.push(`(lower(c.company) LIKE $${p.length} OR lower(coalesce(c.contact,'')) LIKE $${p.length} OR lower(coalesce(c.email,'')) LIKE $${p.length} OR coalesce(c.phone,'') LIKE $${p.length} OR coalesce(c.tax_no,'') LIKE $${p.length})`); }
    if (sector) { p.push(sector); w.push(`c.sector=$${p.length}`); }
    if (f === 'acik') w.push(`EXISTS (SELECT 1 FROM quotes q WHERE q.customer_id=c.id AND q.superseded_by IS NULL AND q.status IN ('iletildi','degerlendirmede','revizyon'))`);
    if (f === 'takip') w.push(`c.follow_up_date IS NOT NULL`);
    if (f === 'teklifsiz') w.push(`NOT EXISTS (SELECT 1 FROM quotes q WHERE q.customer_id=c.id)`);
    const rows = await all(`SELECT c.*,
      (SELECT count(*)::int FROM quotes q WHERE q.customer_id=c.id AND q.superseded_by IS NULL) teklif_sayisi,
      (SELECT count(*)::int FROM quotes q WHERE q.customer_id=c.id AND q.superseded_by IS NULL AND q.status IN ('iletildi','degerlendirmede','revizyon')) acik_teklif,
      (SELECT max(q.quote_date) FROM quotes q WHERE q.customer_id=c.id) son_teklif
      FROM customers c WHERE ${w.join(' AND ')} ORDER BY c.updated_at DESC LIMIT 51 OFFSET ${(page - 1) * 50}`, p);
    const sectors = (await all(`SELECT DISTINCT sector FROM customers WHERE sector IS NOT NULL AND deleted_at IS NULL ORDER BY 1`)).map(r => r.sector);
    return { rows: rows.slice(0, 50), more: rows.length > 50, sectors };
  } },
  'GET customer': { fn: async ctx => {
    const id = idAl(ctx.query);
    const c = await one('SELECT * FROM customers WHERE id=$1 AND deleted_at IS NULL', [id]);
    if (!c) throw new HttpError(404, 'Müşteri bulunamadı.');
    c.quotes = await all(`SELECT id, number, revision, status, quote_date, valid_until, currency, totals, superseded_by FROM quotes WHERE customer_id=$1 ORDER BY created_at DESC`, [id]);
    c.requests = await all(`SELECT id, title, filename, status, created_at, (SELECT count(*)::int FROM request_lines l WHERE l.request_id=r.id) satir FROM requests r WHERE customer_id=$1 ORDER BY created_at DESC`, [id]);
    c.contacts = await all(`SELECT l.*, u.name user_name FROM contact_log l LEFT JOIN users u ON u.id=l.user_id WHERE customer_id=$1 ORDER BY at DESC LIMIT 200`, [id]);
    return c;
  } },
  'POST customer.save': { fn: async ctx => {
    const id = ctx.body.id ? idAl(ctx.body) : null;
    const m = musteriAlanlari(ctx.body);
    const r = await tx(async db => {
      const row = await musteriKaydet(db, m, id);
      await audit(ctx, id ? 'musteri_guncellendi' : 'musteri_eklendi', 'musteri', row.id, { company: row.company }, db);
      return row;
    });
    return r;
  } },
  'POST customer.delete': { fn: async ctx => {
    const id = idAl(ctx.body);
    const n = await one('SELECT count(*)::int n FROM quotes WHERE customer_id=$1', [id]);
    if (n.n) throw new HttpError(409, 'Teklifi olan müşteri silinemez.');
    const r = await one('UPDATE customers SET deleted_at=now() WHERE id=$1 AND deleted_at IS NULL RETURNING company', [id]);
    if (!r) throw new HttpError(404, 'Müşteri bulunamadı.');
    await audit(ctx, 'musteri_silindi', 'musteri', id, { company: r.company });
    return { ok: true };
  } },
  'POST contact.add': { fn: async ctx => {
    const v = new V(ctx.body);
    const cid = v.int('customer_id', { req: true, label: 'Müşteri' });
    const kind = v.oneOf('kind', ILETISIM_TURLERI, { label: 'İletişim türü' });
    const note = v.str('note', { req: true, max: 2000, label: 'Not' });
    const qid = v.int('quote_id'); v.done();
    if (!await one('SELECT 1 FROM customers WHERE id=$1 AND deleted_at IS NULL', [cid])) throw new HttpError(404, 'Müşteri bulunamadı.');
    if (qid && !await one('SELECT 1 FROM quotes WHERE id=$1 AND customer_id=$2', [qid, cid])) throw new HttpError(400, 'Teklif bu müşteriye ait değil.');
    const r = await one(`INSERT INTO contact_log(customer_id, quote_id, kind, note, user_id) VALUES ($1,$2,$3,$4,$5) RETURNING *`, [cid, qid, kind, note, ctx.user.id]);
    await q('UPDATE customers SET updated_at=now() WHERE id=$1', [cid]);
    await audit(ctx, 'iletisim_eklendi', 'musteri', cid, { kind });
    return r;
  } },

  // Teklifler
  'GET quotes': { fn: async ctx => {
    await sureDolanlariIsle();
    const v = new V(ctx.query);
    const s = v.str('q', { max: 100 }); const st = v.oneOf('status', [...DURUM_KODLARI, 'bekleyen'], { req: false });
    const cur = v.oneOf('currency', PARA_BIRIMLERI, { req: false }); const cid = v.int('customer_id');
    const page = v.int('page', { min: 1, max: 10000 }) || 1; v.done();
    const w = ['q.superseded_by IS NULL']; const p = [];
    if (s) { p.push(`%${s.toLocaleLowerCase('tr')}%`); w.push(`(lower(q.number) LIKE $${p.length} OR lower(q.customer_snapshot->>'company') LIKE $${p.length} OR EXISTS (SELECT 1 FROM quote_items i WHERE i.quote_id=q.id AND lower(i.product_code) LIKE $${p.length}))`); }
    if (st === 'bekleyen') w.push(`q.status IN ('iletildi','degerlendirmede','revizyon')`);
    else if (st) { p.push(st); w.push(`q.status=$${p.length}`); }
    if (cur) { p.push(cur); w.push(`q.currency=$${p.length}`); }
    if (cid) { p.push(cid); w.push(`q.customer_id=$${p.length}`); }
    const rows = await all(`SELECT q.id, q.number, q.revision, q.status, q.quote_date, q.valid_until, q.currency, q.totals, q.follow_up_date,
      q.customer_id, q.customer_snapshot->>'company' company, q.updated_at,
      (SELECT count(*)::int FROM quote_items i WHERE i.quote_id=q.id) kalem
      FROM quotes q WHERE ${w.join(' AND ')} ORDER BY q.updated_at DESC LIMIT 51 OFFSET ${(page - 1) * 50}`, p);
    return { rows: rows.slice(0, 50), more: rows.length > 50 };
  } },
  'GET quote': { fn: async ctx => teklifGetir(idAl(ctx.query)) },
  'POST quote.save': { fn: async ctx => {
    const b = ctx.body || {};
    const id = b.id ? idAl(b) : null;
    const t = teklifAlanlari(b);
    const out = await tx(async db => {
      if (id) {
        const cur = await db.one('SELECT status, superseded_by FROM quotes WHERE id=$1 FOR UPDATE', [id]);
        if (!cur) throw new HttpError(404, 'Teklif bulunamadı.');
        if (cur.status !== 'taslak' || cur.superseded_by) throw new HttpError(409, 'Yalnızca taslak teklifler düzenlenebilir. Değişiklik için "Revize et" kullanın.');
      }
      let customer;
      if (b.new_customer) {
        customer = await musteriKaydet(db, musteriAlanlari(b.new_customer), null);
        await audit(ctx, 'musteri_eklendi', 'musteri', customer.id, { company: customer.company }, db);
      } else {
        const cid = idAl(b, 'customer_id', 'Müşteri');
        customer = await db.one('SELECT * FROM customers WHERE id=$1 AND deleted_at IS NULL', [cid]);
        if (!customer) throw new HttpError(400, 'Müşteri bulunamadı.');
      }
      const items = await kalemleriHazirla(db, ctx, b.items, id);
      const row = await teklifKaydet(db, ctx, id, t, items, customer);
      if (!id) await olay(db, ctx, row.id, 'olusturuldu', null, 'taslak', null);
      await audit(ctx, id ? 'teklif_guncellendi' : 'teklif_olusturuldu', 'teklif', row.id, { number: row.number, kalem: items.length, toplam: row.totals.toplam, para: row.currency }, db);
      return teklifGetir(row.id, db);
    });
    return out;
  } },
  'POST quote.status': { fn: async ctx => {
    const v = new V(ctx.body);
    const id = v.int('id', { req: true }); const to = v.oneOf('status', DURUM_KODLARI, { label: 'Durum' });
    const note = v.str('note', { max: 1000, label: 'Not' }); v.done();
    return tx(async db => {
      const cur = await db.one('SELECT id, status, superseded_by, number, customer_id, (SELECT count(*) FROM quote_items i WHERE i.quote_id=quotes.id)::int kalem FROM quotes WHERE id=$1 FOR UPDATE', [id]);
      if (!cur) throw new HttpError(404, 'Teklif bulunamadı.');
      if (cur.superseded_by) throw new HttpError(409, 'Bu teklifin yeni bir revizyonu var; durumu yeni revizyonda değiştirin.');
      if (cur.status === to) return teklifGetir(id, db);
      if (to === 'taslak') throw new HttpError(409, 'Gönderilmiş teklif taslağa döndürülemez; "Revize et" kullanın.');
      if (to !== 'taslak' && !cur.kalem) throw new HttpError(409, 'Ürünü olmayan teklif gönderilemez.');
      // fiyatı girilmemiş (0) kalemli teklif müşteriye iletilmiş / değerlendirmede sayılamaz
      if (['iletildi', 'degerlendirmede', 'onaylandi'].includes(to)) {
        const sifir = await db.all('SELECT product_code FROM quote_items WHERE quote_id=$1 AND unit_price <= 0 ORDER BY position', [id]);
        if (sifir.length) throw new HttpError(409, `Fiyatı girilmemiş kalem var (${sifir.map(x => x.product_code).join(', ')}). 0 fiyatlı teklif gönderilemez; önce birim fiyatı girin.`);
      }
      await db.q(`UPDATE quotes SET status=$1, updated_at=now(), sent_at = CASE WHEN $1='iletildi' AND sent_at IS NULL THEN now() ELSE sent_at END WHERE id=$2`, [to, id]);
      await olay(db, ctx, id, 'durum', cur.status, to, note);
      await audit(ctx, 'teklif_durumu', 'teklif', id, { number: cur.number, from: cur.status, to }, db);
      return teklifGetir(id, db);
    });
  } },
  'POST quote.followup': { fn: async ctx => {
    const v = new V(ctx.body);
    const id = v.int('id', { req: true }); const d = v.date('date', { label: 'Takip tarihi' }); const note = v.str('note', { max: 300, label: 'Not' }); v.done();
    const r = await one('UPDATE quotes SET follow_up_date=$1, follow_up_note=$2, updated_at=now() WHERE id=$3 RETURNING id, number', [d, note, id]);
    if (!r) throw new HttpError(404, 'Teklif bulunamadı.');
    await tx(db => olay(db, ctx, id, 'takip', null, null, d ? `Takip: ${d.split('-').reverse().join('.')}${note ? ' – ' + note : ''}` : 'Takip kaldırıldı'));
    await audit(ctx, 'teklif_takip', 'teklif', id, { date: d });
    return teklifGetir(id);
  } },
  'POST quote.copy': { fn: async ctx => {
    const v = new V(ctx.body); const id = v.int('id', { req: true }); const cid = v.int('customer_id'); v.done();
    const src = await teklifGetir(id);
    const ay = await ayarlar();
    return tx(async db => {
      const customer = await db.one('SELECT * FROM customers WHERE id=$1 AND deleted_at IS NULL', [cid || src.customer_id]);
      if (!customer) throw new HttpError(400, 'Müşteri bulunamadı.');
      const bugun = (await db.one(`SELECT ${BUGUN}::text d, (${BUGUN} + $1::int)::text g`, [ay.teklif.gecerlilik_gun || 7]));
      const t = { ...src, quote_date: bugun.d, valid_until: bugun.g, number: null, revision: 0, root_id: null, parent_id: null, follow_up_date: null, follow_up_note: null, request_id: null };
      // Yeni teklif: önceki stok teyidi geçerli sayılmaz, yeniden teyit edilmeli.
      const items = src.items.map(i => ({ ...i, specs: i.specs, ...(STOK_TEYITLI.includes(i.stock_status) ? { stock_status: 'teyit', stock_checked_at: null, stock_checked_by: null } : {}) }));
      const row = await teklifKaydet(db, ctx, null, t, items, customer);
      await olay(db, ctx, row.id, 'olusturuldu', null, 'taslak', `${src.label} teklifinden kopyalandı`);
      await audit(ctx, 'teklif_kopyalandi', 'teklif', row.id, { from: src.label, number: row.number }, db);
      return teklifGetir(row.id, db);
    });
  } },
  'POST quote.revise': { fn: async ctx => {
    const id = idAl(ctx.body);
    return tx(async db => {
      const src = await teklifGetir(id, db);
      if (src.superseded_by) throw new HttpError(409, 'Bu teklifin zaten daha yeni bir revizyonu var.');
      if (src.status === 'taslak') throw new HttpError(409, 'Taslak teklif doğrudan düzenlenebilir; revizyon gerekmez.');
      const customer = await db.one('SELECT * FROM customers WHERE id=$1', [src.customer_id]);
      const t = { ...src, revision: src.revision + 1, root_id: src.root_id, parent_id: src.id, request_id: src.request_id };
      const row = await teklifKaydet(db, ctx, null, t, src.items, customer);
      await db.q('UPDATE quotes SET superseded_by=$1, updated_at=now() WHERE id=$2', [row.id, src.id]);
      await olay(db, ctx, row.id, 'olusturuldu', null, 'taslak', `${src.label} revize edildi (R${row.revision})`);
      await olay(db, ctx, src.id, 'revize', null, null, `Yeni revizyon: ${row.number}-R${row.revision}`);
      await audit(ctx, 'teklif_revize', 'teklif', row.id, { number: row.number, revision: row.revision }, db);
      return teklifGetir(row.id, db);
    });
  } },
  'POST quote.delete': { fn: async ctx => {
    const id = idAl(ctx.body);
    return tx(async db => {
      const cur = await db.one('SELECT * FROM quotes WHERE id=$1 FOR UPDATE', [id]);
      if (!cur) throw new HttpError(404, 'Teklif bulunamadı.');
      if (cur.status !== 'taslak' || cur.superseded_by) throw new HttpError(409, 'Yalnızca taslak teklifler silinebilir.');
      if (cur.parent_id) await db.q('UPDATE quotes SET superseded_by=NULL WHERE id=$1', [cur.parent_id]);
      await db.q('UPDATE requests SET quote_id=NULL, status=$2 WHERE quote_id=$1', [id, 'inceleniyor']);
      await db.q('DELETE FROM quotes WHERE id=$1', [id]);
      await audit(ctx, 'teklif_silindi', 'teklif', id, { number: cur.number, revision: cur.revision }, db);
      return { ok: true, parent_id: cur.parent_id };
    });
  } },

  // Talepler (PDF / Excel analizi)
  'GET requests.yeni': { fn: async () => one(`SELECT count(*)::int n FROM requests WHERE channel='web' AND seen_at IS NULL`) },
  'GET requests': { fn: async () => ({ rows: await all(`SELECT r.id, r.title, r.filename, r.source, r.status, r.created_at, r.quote_id, r.customer_id, c.company,
      r.channel, r.ref_no, r.seen_at, r.contact->>'firma' web_firma, (SELECT count(*)::int FROM request_files f WHERE f.request_id=r.id) dosya,
      (SELECT count(*)::int FROM request_lines l WHERE l.request_id=r.id) satir,
      (SELECT count(*)::int FROM request_lines l WHERE l.request_id=r.id AND l.decision='bekliyor') bekleyen
      FROM requests r LEFT JOIN customers c ON c.id=r.customer_id ORDER BY r.created_at DESC LIMIT 200`) }) },
  'GET request': { fn: async ctx => {
    const id = idAl(ctx.query);
    const r = await one(`SELECT r.id, r.title, r.filename, r.mime, r.size, r.source, r.status, r.ocr, r.created_at, r.quote_id, r.customer_id, c.company, r.sections, r.method, r.notes, r.doc_info,
      r.channel, r.ref_no, r.contact, r.seen_at,
      (r.file_data IS NOT NULL) has_file FROM requests r LEFT JOIN customers c ON c.id=r.customer_id WHERE r.id=$1`, [id]);
    if (!r) throw new HttpError(404, 'Talep bulunamadı.');
    r.lines = await all('SELECT * FROM request_lines WHERE request_id=$1 ORDER BY position', [id]);
    r.files = await all('SELECT id, position, filename, mime, kind, size, lines, note, created_at FROM request_files WHERE request_id=$1 ORDER BY position', [id]);
    if (r.channel === 'web' && !r.seen_at) {
      await q('UPDATE requests SET seen_at=now() WHERE id=$1 AND seen_at IS NULL', [id]);
      await audit(ctx, 'web_talebi_goruldu', 'talep', id, { ref: r.ref_no });
    }
    return r;
  } },
  'GET request.attachment': { raw: true, fn: async ctx => {
    const id = idAl(ctx.query);
    const r = await one('SELECT f.filename, f.mime, f.kind, f.data, f.request_id, q.ref_no FROM request_files f JOIN requests q ON q.id=f.request_id WHERE f.id=$1', [id]);
    if (!r) throw new HttpError(404, 'Dosya bulunamadı.');
    const IZIN = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv; charset=utf-8', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
    const satirIci = ['pdf', 'jpg', 'png', 'webp'].includes(r.kind) && ctx.query.indir !== '1';
    if (ctx.query.onizleme !== '1') await audit(ctx, 'web_talebi_dosyasi_acildi', 'talep', r.request_id, { ref: r.ref_no, dosya: r.filename });
    ctx.res.setHeader('Content-Type', IZIN[r.kind] || 'application/octet-stream');
    ctx.res.setHeader('Content-Disposition', `${satirIci ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(r.filename)}`);
    ctx.res.setHeader('Cache-Control', 'private, no-store');
    ctx.res.setHeader('X-Content-Type-Options', 'nosniff');
    ctx.res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox");
    ctx.res.statusCode = 200; ctx.res.end(r.data);
  } },
  'GET request.file': { raw: true, fn: async ctx => {
    const id = idAl(ctx.query);
    const r = await one('SELECT filename, mime, file_data FROM requests WHERE id=$1', [id]);
    if (!r?.file_data) throw new HttpError(404, 'Dosya bulunamadı.');
    if (ctx.query.onizleme !== '1') await audit(ctx, 'talep_dosyasi_indirildi', 'talep', id);
    ctx.res.setHeader('Content-Type', r.mime || 'application/octet-stream');
    ctx.res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(r.filename || 'talep')}`);
    ctx.res.end(r.file_data);
  } },
  'POST request.upload': { fn: async ctx => {
    const v = new V(ctx.body);
    const filename = v.str('filename', { max: 200, label: 'Dosya adı' });
    const title = v.str('title', { max: 200, label: 'Başlık' });
    const cid = v.int('customer_id', { label: 'Müşteri' });
    const text = v.str('text', { max: 100000, label: 'Metin' });
    const ocr = ctx.body.ocr === true;
    v.done();
    if (cid && !await one('SELECT 1 FROM customers WHERE id=$1 AND deleted_at IS NULL', [cid])) throw new HttpError(400, 'Müşteri bulunamadı.');
    let buf = null, mime = null, source = 'dosya';
    if (typeof ctx.body.data === 'string' && ctx.body.data) {
      if (ctx.body.data.length > 4.6e6) throw new HttpError(413, 'Dosya 3,4 MB sınırını aşıyor.');
      buf = Buffer.from(ctx.body.data, 'base64');
      if (!buf.length) throw new HttpError(400, 'Dosya boş.');
    }
    const ext = (filename || '').toLowerCase().split('.').pop();
    if (text) {
      source = ocr ? 'ocr' : 'metin';
      if (buf) { mime = buf.slice(0, 5).toString() === '%PDF-' ? 'application/pdf' : mimeBul(buf); if (!mime) throw new HttpError(415, 'OCR için yalnızca PDF veya görsel (JPEG, PNG, WebP) yüklenebilir.'); }
    } else {
      if (!buf) throw new HttpError(400, 'Dosya gelmedi.');
      mime = buf.slice(0, 5).toString() === '%PDF-' ? 'application/pdf' : buf.readUInt32LE(0) === 0x04034b50 ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : ['csv', 'txt', 'tsv'].includes(ext) ? 'text/csv' : null;
    }
    const { talepAnaliz, satirKaydi } = await import('./talep/analiz.js');
    const { tabanGetir, kbSenkron } = await import('./bilgi/kb.js');
    await kbSenkron();
    const taban = await tabanGetir();
    const { ogrenmeHazirla } = await import('./bilgi/motor.js');
    const ogrenilen = ogrenmeHazirla(await all('SELECT * FROM learned_matches WHERE active'));
    const a = await talepAnaliz(text ? { text } : { buf, ext }, taban, { ogrenilen });
    return tx(async db => {
      const r = await db.one(`INSERT INTO requests(customer_id, source, title, filename, mime, size, file_data, created_by, ocr, sections, method, notes, doc_info)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`, [cid, source, title || (a.belge?.talep_no ? `${a.belge.firma ? a.belge.firma + ' ' : ''}${a.belge.talep_no}` : null) || filename || 'Talep listesi', filename, mime, buf ? buf.length : null, buf, ctx.user.id, ocr,
        JSON.stringify(a.bolumler), a.yontem + (ocr ? ' · yerel OCR' : ''), JSON.stringify(a.uyarilar), JSON.stringify(a.belge || {})]);
      let pos = 0;
      for (const s of a.satirlar) {
        const k = satirKaydi(s);
        if (ocr) { k.warnings = ['OCR ile okundu: kod ve adedi asıl belgeyle karşılaştırıp onaylayın', ...k.warnings]; k.confidence = Math.min(k.confidence, 60); }
        await db.q(`INSERT INTO request_lines(request_id, position, raw, req_code, req_desc, qty, attrs, candidates, suggestion, match_kind, confidence, warnings,
          seq, req_name, req_tech, unit, qty_raw, qty_certain, page, image, analysis)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
          [r.id, ++pos, k.raw.slice(0, 2000), k.req_code, k.req_desc, k.qty, JSON.stringify(k.attrs), JSON.stringify(k.candidates), k.suggestion, k.match_kind, k.confidence,
           JSON.stringify(k.warnings), k.seq, k.req_name, k.req_tech, k.unit, k.qty_raw, k.qty_certain, k.page, k.image ? JSON.stringify(k.image) : null, JSON.stringify(k.analysis)]);
      }
      const kullanilan = [...new Set(a.satirlar.flatMap(s => (s.oneri.ogrenilen || []).filter(o => !o.elendi).map(o => o.id)))];
      if (kullanilan.length) await db.q('UPDATE learned_matches SET last_used_at=now() WHERE id = ANY($1::int[])', [kullanilan]);
      await audit(ctx, 'talep_yuklendi', 'talep', r.id, { filename, satir: a.satirlar.length, ocr, yontem: a.yontem }, db);
      return { id: r.id, satir: a.satirlar.length };
    });
  } },
  'POST request.line': { fn: async ctx => {
    const v = new V(ctx.body);
    const lid = v.int('line_id', { req: true });
    const decision = v.oneOf('decision', ['bekliyor', 'onaylandi', 'muadil_onaylandi', 'manuel', 'haric', 'katalog_disi'], { label: 'Karar' });
    const code = v.str('code', { max: 60, label: 'Ürün kodu' });
    const qty = v.dec('qty', { scale: 2, min: 0.01, max: 1e7, label: 'Adet' });
    v.done();
    return tx(async db => {
      const l = await db.one(`SELECT l.*, r.status rstatus FROM request_lines l JOIN requests r ON r.id=l.request_id WHERE l.id=$1 FOR UPDATE`, [lid]);
      if (!l) throw new HttpError(404, 'Satır bulunamadı.');
      if (l.rstatus !== 'inceleniyor') throw new HttpError(409, 'Bu talep teklife dönüştürüldü; satırlar değiştirilemez.');
      let chosen = null;
      if (decision === 'onaylandi') {
        // "Uyumlu" onayı yalnızca birebir kod ya da tam uyumlu öneride ve önerilen kodla verilebilir
        if (!['birebir', 'tam'].includes(l.match_kind)) throw new HttpError(400, 'Bu satır için tam uyumlu öneri yok; muadil olarak onaylayın veya elle seçin.');
        if (code && kodBul(code)?.code !== l.suggestion) throw new HttpError(400, 'Tam uyumlu onay yalnızca önerilen ürün için verilir; başka ürün için "muadil" veya "elle seç" kullanın.');
        chosen = l.suggestion;
      } else if (decision === 'katalog_disi') {
        yoneticiMi(ctx);
        // Sitemizde olmayan, üretici kataloğundaki orijinal ürünü teklif etme kararı (yalnızca yönetici kararıyla)
        const kd = l.analysis?.katalog_disi;
        if (!kd) throw new HttpError(400, 'Bu satırda katalog dışı orijinal ürün bulunmuyor.');
        chosen = kd.kod;
      } else if (decision === 'muadil_onaylandi' || decision === 'manuel') {
        if (!code) throw new HttpError(400, 'Ürün kodu seçin.');
        // müşteri orijinal / birebir ürün istiyorsa muadil sunma kararı yalnızca yöneticidedir
        if (l.analysis?.orijinal_istendi) yoneticiMi(ctx);
        const f = kodBul(code);
        if (!f) throw new HttpError(400, `${code} katalogda bulunamadı.`);
        chosen = f.code;
      }
      await db.q(`UPDATE request_lines SET decision=$1, chosen_code=$2, qty=COALESCE($3, qty), decided_by=$4, decided_at=now() WHERE id=$5`,
        [decision, chosen, qty, decision === 'bekliyor' ? null : ctx.user.id, lid]);
      await audit(ctx, 'talep_satiri_karari', 'talep', l.request_id, { satir: l.position, decision, code: chosen }, db);
      // Önerilen yerine başka ürün seçildiyse: müşteri ifadesi → seçilen kod öğrenilir (sonraki benzer taleplerde
      // aday olarak öne çıkar; teknik uyuşmazlık varsa yine elenir)
      if (chosen && (decision === 'manuel' || decision === 'muadil_onaylandi') && chosen !== l.suggestion) {
        const { ogrenmeMetni, ogrenmeAnahtari, kodlariAyikla } = await import('./bilgi/motor.js');
        const ifade = ogrenmeMetni({ ad: l.req_name || '', teknik: l.req_tech || '', model: l.req_code && !(l.req_name || '').includes(l.req_code) && !(l.req_tech || '').includes(l.req_code) ? l.req_code : '', ham: l.raw }).slice(0, 1000);
        const anahtar = ogrenmeAnahtari(ifade);
        if (anahtar) {
          const dis = kodlariAyikla(ifade).dis;
          await db.q(`INSERT INTO learned_matches(phrase, phrase_norm, ext_codes, code, suggested, aile, source_request, source_line, created_by)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
            ON CONFLICT (phrase_norm, code) DO UPDATE SET uses = learned_matches.uses + 1, active = true, updated_at = now(), suggested = EXCLUDED.suggested`,
            [ifade, anahtar, JSON.stringify(dis), chosen, l.suggestion, l.analysis?.aile || null, l.request_id, l.id, ctx.user.id]);
          await audit(ctx, 'eslestirme_ogrenildi', 'talep', l.request_id, { ifade: ifade.slice(0, 200), code: chosen, onerilen: l.suggestion }, db);
        }
      }
      return db.one('SELECT * FROM request_lines WHERE id=$1', [lid]);
    });
  } },
  'POST request.approveExact': { fn: async ctx => {
    const id = idAl(ctx.body);
    const r = await tx(async db => {
      const rq = await db.one('SELECT status FROM requests WHERE id=$1 FOR UPDATE', [id]);
      if (!rq) throw new HttpError(404, 'Talep bulunamadı.');
      if (rq.status !== 'inceleniyor') throw new HttpError(409, 'Bu talep teklife dönüştürüldü.');
      // Yalnızca uyarısız birebir kod eşleşmeleri toplu onaylanır
      const res = await db.q(`UPDATE request_lines SET decision='onaylandi', chosen_code=suggestion, decided_by=$2, decided_at=now()
        WHERE request_id=$1 AND decision='bekliyor' AND match_kind='birebir' AND jsonb_array_length(warnings)=0 RETURNING id`, [id, ctx.user.id]);
      await audit(ctx, 'talep_toplu_onay', 'talep', id, { satir: res.rowCount }, db);
      return res.rowCount;
    });
    return { approved: r };
  } },
  'POST request.update': { fn: async ctx => {
    const v = new V(ctx.body); const id = v.int('id', { req: true }); const cid = v.int('customer_id'); const title = v.str('title', { max: 200 });
    const status = v.oneOf('status', ['inceleniyor', 'arsiv'], { req: false }); v.done();
    if (cid && !await one('SELECT 1 FROM customers WHERE id=$1 AND deleted_at IS NULL', [cid])) throw new HttpError(400, 'Müşteri bulunamadı.');
    const r = await one(`UPDATE requests SET customer_id=COALESCE($1, customer_id), title=COALESCE($2,title), status=CASE WHEN status='teklife_donustu' THEN status ELSE COALESCE($3,status) END WHERE id=$4 RETURNING id`, [cid, title, status, id]);
    if (!r) throw new HttpError(404, 'Talep bulunamadı.');
    await audit(ctx, 'talep_guncellendi', 'talep', id);
    return { ok: true };
  } },
  'POST request.toQuote': { fn: async ctx => {
    const v = new V(ctx.body); const id = v.int('id', { req: true }); const cur = v.oneOf('currency', PARA_BIRIMLERI, { label: 'Para birimi' }); v.done();
    const ay = await ayarlar();
    return tx(async db => {
      const r = await db.one('SELECT * FROM requests WHERE id=$1 FOR UPDATE', [id]);
      if (!r) throw new HttpError(404, 'Talep bulunamadı.');
      if (r.status === 'teklife_donustu') throw new HttpError(409, 'Bu talep zaten teklife dönüştürüldü.');
      if (!r.customer_id) throw new HttpError(400, 'Önce talebe müşteri seçin.');
      const lines = await db.all('SELECT * FROM request_lines WHERE request_id=$1 ORDER BY position', [id]);
      const onayli = lines.filter(l => ['onaylandi', 'muadil_onaylandi', 'manuel', 'katalog_disi'].includes(l.decision) && l.chosen_code);
      if (!onayli.length) throw new HttpError(400, 'Onaylanmış satır yok. Teklife yalnızca onayladığınız ürünler aktarılır.');
      const bekleyen = lines.filter(l => l.decision === 'bekliyor').length;
      const adetsiz = onayli.filter(l => !(Number(l.qty) > 0));
      if (adetsiz.length) throw new HttpError(400, `Adedi girilmemiş onaylı satır var (${adetsiz.map(l => l.seq || l.position).join(', ')}). Adet belgeden okunamadığı için elle girilmeli.`);
      const items = [];
      let orijinalMuadil = 0;
      for (const l of onayli) {
        if (l.decision === 'katalog_disi') {
          // katalog dışı orijinal ürün: ad ve teknik bilgi üretici kataloğundan; fiyat / stok / teslim tedarikçiden teyit edilecek
          const kd = l.analysis?.katalog_disi || {};
          const { degerYaz } = await import('./bilgi/ozellik.js');
          const marka = (l.analysis?.orijinal_marka || 'BOSHI / BOZZYS');
          items.push({ product_code: l.chosen_code, catalog_code: null, product_name: `${marka} ${l.chosen_code} – ${kd.baslik || 'orijinal ürün'}`.slice(0, 300), image: null, image_id: null,
            edited: false, category: 'Katalog dışı orijinal ürün',
            specs: Object.entries(kd.ozellik || {}).filter(([k]) => k !== 'iletken_degil').slice(0, 10).map(([k, v]) => ({ k: ({ renk: 'Renk', cene_malzeme: 'Kilit kolu', kelepce_yukseklik: 'Kilit kolu yüksekliği', sicaklik: 'Çalışma sıcaklığı' })[k] || k, v: degerYaz(k, v) })),
            qty: l.qty, unit: 'Adet', unit_price: '0', discount_pct: '0', stock_status: 'teyit', lead_time: null, match_type: 'katalog_disi', requested_text: l.raw.slice(0, 500), position: items.length + 1,
            note: 'Katalog dışı orijinal ürün – fiyat, stok, teslim süresi ve sertifika tedarikçiden teyit edilecek.' });
          continue;
        }
        const snap = urunKopyasi(l.chosen_code);
        if (!snap) throw new HttpError(409, `${l.chosen_code} artık katalogda yok; satırı yeniden seçin.`);
        snap.image_id = snap.image ? await katalogGorseli(db, snap.image, ctx.user.id) : null;
        // talepteki kodla aynı ürün mü (renk eki / BD- öneki eksik yazılmış kod dahil)?
        const ayniUrun = l.analysis?.adaylar?.some(c => c.kod === snap.product_code && c.kod_esles) || (l.req_code && kodBul(l.req_code)?.code === snap.product_code);
        const muadil = l.decision !== 'onaylandi' && !ayniUrun;
        if (muadil && l.analysis?.orijinal_istendi) orijinalMuadil++;
        const talepMetni = `${(l.req_code ? l.req_code + ' ' : '') + (l.req_desc || '')}`;
        items.push({ ...snap, qty: l.qty, unit: 'Adet', unit_price: '0', discount_pct: '0', stock_status: 'teyit', lead_time: null,
          match_type: muadil ? 'muadil' : 'katalog', requested_text: l.raw.slice(0, 500), position: items.length + 1,
          note: !muadil ? null : (l.analysis?.orijinal_istendi
            ? `MUADİL ÖNERİ – orijinal ürün değildir. Müşteri orijinal ürün istedi (talep: ${talepMetni}).`
            : `Muadil öneri – talep: ${talepMetni}`).slice(0, 500) });
      }
      const customer = await db.one('SELECT * FROM customers WHERE id=$1', [r.customer_id]);
      const d = await db.one(`SELECT ${BUGUN}::text d, (${BUGUN} + $1::int)::text g`, [ay.teklif.gecerlilik_gun || 7]);
      const t = { currency: cur, quote_date: d.d, valid_until: d.g, vat_rate: String(ay.teklif.kdv), vat_mode: ay.teklif.kdv_modu, discount_pct: '0',
        payment_terms: ay.teklif.odeme, shipping_terms: ay.teklif.kargo, delivery_terms: ay.teklif.teslimat, conditions: ay.teklif.kosullar,
        notes: orijinalMuadil ? `Talebinizde orijinal ürün belirtilmiştir. "MUADİL ÖNERİ" olarak işaretlenen ${orijinalMuadil} kalem talep ettiğiniz orijinal ürün değildir; muadil olarak bilginize sunulmuştur.` : null,
        internal_note: `Talep #${id} üzerinden oluşturuldu.${orijinalMuadil ? ` DİKKAT: müşteri orijinal ürün istedi, ${orijinalMuadil} kalem muadil.` : ''}${bekleyen ? ` ${bekleyen} satır onaylanmadığı için aktarılmadı.` : ''}`, request_id: id,
        customer_ref: r.doc_info?.talep_no || null };
      const row = await teklifKaydet(db, ctx, null, t, items, customer);
      await olay(db, ctx, row.id, 'olusturuldu', null, 'taslak', `Talep #${id} (${r.filename || r.title}) üzerinden oluşturuldu`);
      await db.q(`UPDATE requests SET status='teklife_donustu', quote_id=$1 WHERE id=$2`, [row.id, id]);
      await audit(ctx, 'talep_teklife_donustu', 'talep', id, { quote: row.number, aktarilan: items.length, bekleyen }, db);
      return { quote_id: row.id, aktarilan: items.length, bekleyen };
    });
  } },

  // Ayarlar, kullanıcılar, işlem geçmişi, yedek
  // Teknik ürün bilgi tabanı
  'GET kb.list': { fn: async ctx => {
    const { tabanGetir, kbSenkron } = await import('./bilgi/kb.js');
    await kbSenkron();
    const taban = await tabanGetir();
    const v = new V(ctx.query); const qs = v.str('q', { max: 100 }); const aile = v.str('aile', { max: 20 });
    const filtre = v.oneOf('f', ['eksik', 'celiski', 'onayli', 'duzeltilmis', 'degisen', 'inceleme', 'uretici', 'varyant'], { req: false }); v.done();
    const ureticiBekleyen = u => !u.onayli && (Object.values(u.ozellik).some(x => x.uretici) || u.varyantlar.some(vr => Object.values(vr.ozellik || {}).some(x => x.uretici)) || (u.uretici?.oneriler || []).length > 0);
    const varyantBilinmiyor = u => u.varyantlar.some(vr => vr.fark_bilinmiyor);
    const degisen = new Set((await all(`SELECT DISTINCT kod FROM kb_changes WHERE tur IN ('degisti','yeni') AND at > now() - interval '30 days'`)).map(r => r.kod));
    const n = qs ? qs.toLocaleLowerCase('tr') : '';
    const rows = taban.filter(u => (!aile || u.aile === aile) && (!n || `${u.kod} ${u.ad} ${u.varyantlar.map(x => x.kod).join(' ')}`.toLocaleLowerCase('tr').includes(n))
      && (!filtre || (filtre === 'eksik' && u.eksik.length) || (filtre === 'celiski' && u.celiski.length) || (filtre === 'onayli' && u.onayli)
        || (filtre === 'duzeltilmis' && u.duzeltme) || (filtre === 'degisen' && degisen.has(u.kod)) || (filtre === 'inceleme' && !u.onayli && (u.eksik.length || u.celiski.length)) || (filtre === 'uretici' && ureticiBekleyen(u)) || (filtre === 'varyant' && varyantBilinmiyor(u))))
      .map(u => ({ kod: u.kod, ad: u.ad, aile: u.aile, alt_kategori: u.alt_kategori, gorsel: u.gorsel, varyant: u.varyantlar.length, ozellik: Object.keys(u.ozellik).length,
        eksik: u.eksik, celiski: u.celiski.length, onayli: !!u.onayli, duzeltilmis: !!u.duzeltme, degisti: degisen.has(u.kod), uretici: ureticiBekleyen(u), uretici_var: !!u.uretici?.kaynaklar?.length }));
    const ozet = { urun: taban.length, varyant: taban.reduce((a, u) => a + u.varyantlar.length, 0), eksiksiz: taban.filter(u => !u.eksik.length).length,
      eksik: taban.filter(u => u.eksik.length).length, celiski: taban.filter(u => u.celiski.length).length, onayli: taban.filter(u => u.onayli).length,
      inceleme: taban.filter(u => !u.onayli && (u.eksik.length || u.celiski.length)).length, uretici: taban.filter(ureticiBekleyen).length,
      uretici_kaynakli: taban.filter(u => u.uretici?.kaynaklar?.length).length, varyant_bilinmiyor: taban.filter(varyantBilinmiyor).length };
    return { rows, ozet };
  } },
  'GET kb.item': { fn: async ctx => {
    const { tabanGetir } = await import('./bilgi/kb.js');
    const { otomatikTaban } = await import('./bilgi/tabani.js');
    const v = new V(ctx.query); const kod = v.str('kod', { req: true, max: 80 }); v.done();
    const u = (await tabanGetir()).find(x => x.kod === kod);
    if (!u) throw new HttpError(404, 'Ürün bulunamadı.');
    const oto = otomatikTaban().byKod.get(kod);
    const ov = await one('SELECT o.*, us.name AS updated_by_name FROM kb_overrides o LEFT JOIN users us ON us.id=o.updated_by WHERE kod=$1', [kod]);
    const degisiklik = await all('SELECT id, at, tur, detay, user_name FROM kb_changes WHERE kod=$1 ORDER BY at DESC LIMIT 30', [kod]);
    return { urun: u, otomatik: oto.ozellik, duzeltme: ov, degisiklik };
  } },
  'POST kb.save': { fn: async ctx => {
    yoneticiMi(ctx);
    const { OZELLIKLER } = await import('./bilgi/ozellik.js');
    const { otomatikTaban } = await import('./bilgi/tabani.js');
    const { AILELER } = await import('./bilgi/sozluk.js');
    const b = ctx.body || {};
    const v = new V(b); const kod = v.str('kod', { req: true, max: 80 }); const not = v.str('note', { max: 1000, label: 'Not' }); v.done();
    const oto = otomatikTaban().byKod.get(kod);
    if (!oto) throw new HttpError(404, 'Ürün bulunamadı.');
    const temizOz = (src, alan) => {
      const out = {};
      for (const [k, x] of Object.entries(src || {})) {
        const t = OZELLIKLER[k]; if (!t) throw new HttpError(400, `${alan}: bilinmeyen özellik ${k}`);
        if (x === null) { out[k] = null; continue; }
        const d = x.deger;
        if (t.tur === 'enum') { if (!Array.isArray(d) || !d.length || !d.every(e => t.liste.some(l => l[0] === e))) throw new HttpError(400, `${t.ad}: geçersiz değer`); out[k] = { deger: d }; }
        else if (t.tur === 'bool') { if (typeof d !== 'boolean') throw new HttpError(400, `${t.ad}: geçersiz değer`); out[k] = { deger: d }; }
        else if (t.tur === 'boyut') { if (!Array.isArray(d) || d.length < 2 || d.length > 3 || !d.every(n => Number(n) > 0 && Number(n) < 10000)) throw new HttpError(400, `${t.ad}: 2–3 ölçü girin`); out[k] = { deger: d.map(Number) }; }
        else {
          const mn = d?.min === null || d?.min === '' || d?.min === undefined ? null : Number(d.min), mx = Number(d?.max);
          if (!(mx > 0) || (mn !== null && !(mn >= (k === 'sicaklik' ? -100 : 0) && mn <= mx)) || mx > 1e5) throw new HttpError(400, `${t.ad}: geçersiz sayı`);
          out[k] = { deger: { min: mn, max: mx } };
        }
        if (x.not) out[k].not = String(x.not).slice(0, 200);
      }
      return out;
    };
    const ozellik = temizOz(b.ozellik, 'Özellik');
    const varyant = {};
    for (const [vk, src] of Object.entries(b.varyant || {})) { if (!oto.varyantlar.some(x => x.kod === vk)) throw new HttpError(400, `${vk} bu ürünün varyantı değil`); varyant[vk] = temizOz(src, vk); }
    const liste = (a, max = 30) => (Array.isArray(a) ? a : []).map(x => String(x).trim().slice(0, 80)).filter(Boolean).slice(0, max);
    const es = { tr: liste(b.es_anlamli?.tr), en: liste(b.es_anlamli?.en) };
    const harici = liste(b.harici_kodlar, 50).map(x => x.toUpperCase());
    const aile = b.aile && AILELER[b.aile] ? b.aile : null;
    const onceki = await one('SELECT * FROM kb_overrides WHERE kod=$1', [kod]);
    const r = await one(`INSERT INTO kb_overrides(kod, ozellik, varyant, es_anlamli, harici_kodlar, aile, onayli, note, updated_by, updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,now()) ON CONFLICT (kod) DO UPDATE SET ozellik=EXCLUDED.ozellik, varyant=EXCLUDED.varyant, es_anlamli=EXCLUDED.es_anlamli,
      harici_kodlar=EXCLUDED.harici_kodlar, aile=EXCLUDED.aile, onayli=EXCLUDED.onayli, note=EXCLUDED.note, updated_by=EXCLUDED.updated_by, updated_at=now() RETURNING *`,
      [kod, JSON.stringify(ozellik), JSON.stringify(varyant), JSON.stringify(es), JSON.stringify(harici), aile, b.onayli === true, not, ctx.user.id]);
    await q(`INSERT INTO kb_changes(kod, tur, detay, user_name) VALUES ($1,'duzeltme',$2,$3)`, [kod, JSON.stringify({ onceki: onceki ? { ozellik: onceki.ozellik, onayli: onceki.onayli, harici_kodlar: onceki.harici_kodlar } : null, yeni: { ozellik, onayli: r.onayli, harici_kodlar: harici }, not }), ctx.user.name]);
    await audit(ctx, 'urun_bilgisi_duzeltildi', 'ayar', kod, { kod, ozellik: Object.keys(ozellik), onayli: r.onayli });
    return r;
  } },
  'POST kb.reset': { fn: async ctx => {
    yoneticiMi(ctx);
    const v = new V(ctx.body); const kod = v.str('kod', { req: true, max: 80 }); v.done();
    const r = await one('DELETE FROM kb_overrides WHERE kod=$1 RETURNING *', [kod]);
    if (r) await q(`INSERT INTO kb_changes(kod, tur, detay, user_name) VALUES ($1,'duzeltme',$2,$3)`, [kod, JSON.stringify({ onceki: { ozellik: r.ozellik, onayli: r.onayli }, yeni: null, not: 'Düzeltmeler kaldırıldı; otomatik çıkarıma dönüldü' }), ctx.user.name]);
    await audit(ctx, 'urun_bilgisi_sifirlandi', 'ayar', kod, { kod });
    return { ok: true };
  } },
  'GET kb.changes': { fn: async () => ({ rows: await all('SELECT id, at, kod, tur, detay, user_name FROM kb_changes ORDER BY at DESC, id DESC LIMIT 200') }) },
  'POST kb.test': { fn: async ctx => {
    const v = new V(ctx.body); const ad = v.str('ad', { max: 500 }); const teknik = v.str('teknik', { max: 1000 }); const model = v.str('model', { max: 80 }); v.done();
    if (!ad && !teknik && !model) throw new HttpError(400, 'Ürün tarifi yazın.');
    const { tabanGetir } = await import('./bilgi/kb.js');
    const { urunOner } = await import('./bilgi/motor.js');
    const { ogrenmeHazirla } = await import('./bilgi/motor.js');
    const ogrenilen = ogrenmeHazirla(await all('SELECT * FROM learned_matches WHERE active'));
    return urunOner({ ad: ad || '', teknik: teknik || '', model: model || '' }, await tabanGetir(), { limit: 10, ogrenilen });
  } },

  // Öğrenilen eşleştirmeler (yönetici düzeltmeleri)
  'GET learned.list': { fn: async ctx => {
    const v = new V(ctx.query); const qs = v.str('q', { max: 100 }); v.done();
    const rows = await all(`SELECT m.*, u.name created_by_name FROM learned_matches m LEFT JOIN users u ON u.id=m.created_by
      ${qs ? `WHERE m.phrase ILIKE $1 OR m.code ILIKE $1` : ''} ORDER BY m.updated_at DESC LIMIT 500`, qs ? [`%${qs}%`] : []);
    const { kodBul } = await import('./katalog.js');
    return { items: rows.map(r => ({ ...r, ad: kodBul(r.code)?.item?.name || null, katalogda: !!kodBul(r.code) })), toplam: rows.length };
  } },
  'POST learned.save': { fn: async ctx => {
    yoneticiMi(ctx);
    const v = new V(ctx.body); const id = v.int('id', { req: true }); const code = v.str('code', { max: 60, label: 'Ürün kodu' });
    const phrase = v.str('phrase', { max: 1000, label: 'Müşteri ifadesi' }); const note = v.str('note', { max: 500, label: 'Not' });
    const active = ctx.body?.active; v.done();
    const { kodBul } = await import('./katalog.js');
    const { ogrenmeAnahtari, kodlariAyikla } = await import('./bilgi/motor.js');
    const eski = await one('SELECT * FROM learned_matches WHERE id=$1', [id]);
    if (!eski) throw new HttpError(404, 'Kayıt bulunamadı.');
    let kod = eski.code;
    if (code) { const f = kodBul(code); if (!f) throw new HttpError(400, `${code} katalogda bulunamadı.`); kod = f.code; }
    const ifade = phrase || eski.phrase;
    try {
      const r = await one(`UPDATE learned_matches SET code=$2, phrase=$3, phrase_norm=$4, ext_codes=$5, note=$6, active=$7, updated_at=now() WHERE id=$1 RETURNING *`,
        [id, kod, ifade, ogrenmeAnahtari(ifade), JSON.stringify(kodlariAyikla(ifade).dis), note ?? eski.note, typeof active === 'boolean' ? active : eski.active]);
      await audit(ctx, 'ogrenilen_eslestirme_duzenlendi', 'ayar', String(id), { eski: { code: eski.code, phrase: eski.phrase, active: eski.active }, yeni: { code: r.code, phrase: r.phrase, active: r.active } });
      return r;
    } catch (e) { if (e.code === '23505') throw new HttpError(409, 'Bu ifade için bu ürün zaten öğrenilmiş.'); throw e; }
  } },
  'POST learned.delete': { fn: async ctx => {
    yoneticiMi(ctx);
    const v = new V(ctx.body); const id = v.int('id', { req: true }); v.done();
    const r = await one('DELETE FROM learned_matches WHERE id=$1 RETURNING *', [id]);
    if (!r) throw new HttpError(404, 'Kayıt bulunamadı.');
    await audit(ctx, 'ogrenilen_eslestirme_silindi', 'ayar', String(id), { phrase: r.phrase.slice(0, 200), code: r.code });
    return { ok: true };
  } },

  // Katalog (ürün sayfalarından otomatik)
  'GET katalog': { fn: async () => katalogListesi() },

  // Teklif görselleri
  'GET image': { raw: true, fn: async ctx => {
    const id = idAl(ctx.query, 'id', 'Görsel');
    const g = await one('SELECT mime, data FROM images WHERE id=$1', [id]);
    if (!g) throw new HttpError(404, 'Görsel bulunamadı.');
    ctx.res.statusCode = 200;
    ctx.res.setHeader('Content-Type', g.mime);
    ctx.res.setHeader('Cache-Control', 'private, max-age=31536000, immutable'); // içerik hiç değişmez
    ctx.res.setHeader('Content-Security-Policy', "default-src 'none'");
    ctx.res.end(g.data);
  } },
  // Teknik belgeler (teklif kalemine eklenen PDF veri sayfaları)
  'POST doc.upload': { fn: async ctx => {
    const v = new V(ctx.body); const name = v.str('filename', { req: true, max: 160, label: 'Dosya adı' }); v.done();
    if (typeof ctx.body.data !== 'string') throw new HttpError(400, 'Dosya gelmedi.');
    const buf = Buffer.from(ctx.body.data, 'base64');
    if (buf.length > 3.2 * 1024 * 1024) throw new HttpError(413, 'Teknik belge en fazla 3,2 MB olabilir.');
    if (buf.slice(0, 5).toString() !== '%PDF-') throw new HttpError(415, 'Teknik belge olarak yalnızca PDF yüklenebilir.');
    const r = await one('INSERT INTO documents(name, mime, size, data, created_by) VALUES ($1,$2,$3,$4,$5) RETURNING id, name, size', [name.replace(/[\\/]/g, '_'), 'application/pdf', buf.length, buf, ctx.user.id]);
    await audit(ctx, 'teknik_belge_yuklendi', 'ayar', String(r.id), { name: r.name, size: r.size });
    return r;
  } },
  'GET doc.file': { raw: true, fn: async ctx => {
    const id = idAl(ctx.query);
    const r = await one('SELECT name, mime, data FROM documents WHERE id=$1', [id]);
    if (!r) throw new HttpError(404, 'Belge bulunamadı.');
    ctx.res.setHeader('Content-Type', r.mime);
    ctx.res.setHeader('Content-Disposition', `${ctx.query.indir === '1' ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(r.name)}`);
    // yalnızca oturum açmış panel kullanıcısına; tarayıcı / ara sunucu önbelleğinde tutulmaz
    ctx.res.setHeader('Cache-Control', 'private, no-store');
    ctx.res.setHeader('X-Content-Type-Options', 'nosniff');
    ctx.res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    await audit(ctx, 'teknik_belge_acildi', 'ayar', String(id), { name: r.name });
    ctx.res.end(r.data);
  } },
  'POST image.upload': { fn: async ctx => {
    const v = new V(ctx.body); const data = v.str('data', { req: true, max: 2.2e6, label: 'Görsel' }); const name = v.str('name', { max: 200 }); v.done();
    const m = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(data);
    if (!m) throw new HttpError(415, 'Yalnızca JPEG, PNG veya WebP görsel yüklenebilir.');
    const id = await tx(db => gorselKaydet(db, Buffer.from(m[1], 'base64'), 'yukleme:' + (name || ''), ctx.user.id));
    await audit(ctx, 'gorsel_yuklendi', 'teklif', null, { image_id: id, name });
    return { id };
  } },

  'POST notify.test': { fn: async ctx => {
    yoneticiMi(ctx);
    const r = await denemeBildirimi(ctx.user.name || ctx.user.email);
    await audit(ctx, 'bildirim_denemesi', 'ayar', null, { durum: r.durum, alici: r.alicilar?.length || 0, hata: r.hata || null });
    return r;
  } },
  'GET notify.status': { fn: async ctx => {
    yoneticiMi(ctx);
    const { bildirimAyari } = await import('./bildirim.js');
    const a = bildirimAyari();
    return { ayarli: a.acik, eksik: a.eksik || [], alicilar: a.alicilar || [], form_acik: process.env.WEB_TALEP_FORMU === 'acik' };
  } },
  'GET settings': { fn: async () => ayarlar() },
  // Herkese açık: KVKK aydınlatma metni için veri sorumlusu bilgileri (yalnızca yayımlanmak üzere girilen alanlar)
  'GET site.firma': { public: true, fn: async ctx => {
    const f = (await ayarlar()).firma;
    ctx.res.setHeader('Cache-Control', 'public, max-age=300');
    return { ad: f.unvan, ticari_unvan: f.ticari_unvan || '', adres: f.adres || '', posta_kodu: f.posta_kodu || '', telefon: f.telefon || '', eposta: f.eposta || '', kep: f.kep || '', mersis: f.mersis || '' };
  } },
  'POST settings.save': { fn: async ctx => {
    yoneticiMi(ctx);
    const f = new V(ctx.body.firma); const t = new V(ctx.body.teklif);
    const firma = {
      unvan: f.str('unvan', { req: true, max: 200, label: 'Firma unvanı' }), adres: f.str('adres', { max: 400, label: 'Adres' }),
      telefon: f.str('telefon', { max: 40, label: 'Telefon' }), whatsapp: (f.str('whatsapp', { max: 20, label: 'WhatsApp' }) || '').replace(/\D/g, ''),
      eposta: f.email('eposta'), web: f.str('web', { max: 120, label: 'Web' }), vergi_dairesi: f.str('vergi_dairesi', { max: 120 }),
      vergi_no: f.str('vergi_no', { max: 20 }), iban: f.str('iban', { max: 40, label: 'IBAN' }),
      ticari_unvan: f.str('ticari_unvan', { max: 250, label: 'Ticari unvan' }), posta_kodu: (f.str('posta_kodu', { max: 10, label: 'Posta kodu' }) || '').replace(/\D/g, '').slice(0, 5),
      kep: f.str('kep', { max: 160, label: 'KEP adresi' }), mersis: (f.str('mersis', { max: 20, label: 'MERSİS no' }) || '').replace(/\D/g, ''),
    };
    const teklif = {
      onek: (t.str('onek', { max: 6, label: 'Teklif öneki' }) || 'TKL').toUpperCase(), gecerlilik_gun: t.int('gecerlilik_gun', { min: 1, max: 365, label: 'Geçerlilik' }) || 7,
      kdv: Number(t.dec('kdv', { scale: 2, min: 0, max: 100, label: 'KDV', def: '20' })), kdv_modu: t.oneOf('kdv_modu', ['haric', 'dahil'], { def: 'haric' }),
      para: t.oneOf('para', PARA_BIRIMLERI, { def: 'TRY' }), odeme: t.str('odeme', { max: 300 }), kargo: t.str('kargo', { max: 300 }),
      teslimat: t.str('teslimat', { max: 300 }), kosullar: t.str('kosullar', { max: 4000 }),
    };
    f.done(); t.done();
    await tx(async db => {
      for (const [k, val] of Object.entries({ firma, teklif })) {
        await db.q(`INSERT INTO settings(key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()`, [k, JSON.stringify(val)]);
      }
      await audit(ctx, 'ayarlar_guncellendi', 'ayar', null, null, db);
    });
    return ayarlar();
  } },
  'GET users': { fn: async ctx => { yoneticiMi(ctx); return { rows: await all('SELECT id, email, name, role, active, created_at, last_login FROM users ORDER BY id') }; } },
  'POST user.save': { fn: async ctx => {
    yoneticiMi(ctx);
    const v = new V(ctx.body);
    const id = v.int('id'); const email = v.email('email', { req: !id }); const name = v.str('name', { req: true, max: 120, label: 'Ad' });
    const role = v.oneOf('role', ['yonetici', 'satis'], { label: 'Rol' }); const active = ctx.body.active !== false;
    const pw = ctx.body.password ? String(ctx.body.password) : null; v.done();
    if (pw) { const p = passwordProblem(pw); if (p) throw new HttpError(400, p); }
    if (id === ctx.user.id && (!active || role !== 'yonetici')) throw new HttpError(400, 'Kendi yönetici yetkinizi kaldıramazsınız.');
    if (!id && !pw) throw new HttpError(400, 'Yeni kullanıcı için şifre belirleyin.');
    return tx(async db => {
      let r;
      if (id) {
        r = await db.one(`UPDATE users SET name=$1, role=$2, active=$3 ${pw ? ', pass_hash=$5, must_change_password=(id<>$6)' : ''} WHERE id=$4 RETURNING id,email,name,role,active`,
          pw ? [name, role, active, id, hashPassword(pw), ctx.user.id] : [name, role, active, id]);
        if (!r) throw new HttpError(404, 'Kullanıcı bulunamadı.');
        if (!active || pw) await db.q('DELETE FROM sessions WHERE user_id=$1', [id]);
      } else {
        if (await db.one('SELECT 1 FROM users WHERE lower(email)=$1', [email])) throw new HttpError(409, 'Bu e-posta ile kullanıcı var.');
        r = await db.one('INSERT INTO users(email,name,role,pass_hash,must_change_password) VALUES ($1,$2,$3,$4,true) RETURNING id,email,name,role,active', [email, name, role, hashPassword(pw)]);
      }
      await audit(ctx, id ? 'kullanici_guncellendi' : 'kullanici_eklendi', 'kullanici', r.id, { email: r.email, role, active, sifre: !!pw }, db);
      return r;
    });
  } },
  'GET audit': { fn: async ctx => {
    const v = new V(ctx.query); const page = v.int('page', { min: 1, max: 100000 }) || 1; const ent = v.oneOf('entity', ['musteri', 'teklif', 'talep', 'kullanici', 'video', 'ayar', 'yedek'], { req: false }); v.done();
    const p = []; let w = 'TRUE';
    if (ent) { p.push(ent); w = `entity=$1`; }
    const rows = await all(`SELECT * FROM audit_log WHERE ${w} ORDER BY at DESC LIMIT 101 OFFSET ${(page - 1) * 100}`, p);
    return { rows: rows.slice(0, 100), more: rows.length > 100 };
  } },
  // Sistem testi (yalnızca test/önizleme veritabanı)
  'POST system.test': { fn: async ctx => {
    yoneticiMi(ctx);
    const { sistemTesti } = await import('./sistem-testi.js');
    const r = await sistemTesti();
    await audit(ctx, 'sistem_testi', 'ayar', null, { gecti: r.gecti, basarisiz: r.sonuc.filter(x => !x.ok).map(x => x.ad) });
    return r;
  } },
  'GET system.info': { fn: async ctx => {
    yoneticiMi(ctx);
    const k = katalogListesi();
    return { ortam: await veritabaniOrtami(), vercel_env: process.env.VERCEL_ENV || 'yerel', commit: (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7) || null,
      dal: process.env.VERCEL_GIT_COMMIT_REF || null, katalog: { urun: k.count, surum: k.version, varyant: k.items.reduce((n, i) => n + i.variants.length, 0) } };
  } },

  // Yedekleme
  'GET backups': { fn: async ctx => {
    yoneticiMi(ctx);
    const rows = await all(`SELECT b.id, b.kind, b.size, b.counts, b.created_at, u.name AS user_name, (SELECT coalesce(sum(x.size),0)::bigint FROM backup_blobs x WHERE x.sha256 = ANY(b.refs)) dosya_boyut FROM backups b LEFT JOIN users u ON u.id=b.created_by ORDER BY b.created_at DESC, b.id DESC`);
    const indirme = await one(`SELECT max(at) at FROM audit_log WHERE action='yedek_indirildi'`);
    const depo = await one(`SELECT (SELECT coalesce(sum(size),0)::bigint FROM backups) yedek, (SELECT coalesce(sum(size),0)::bigint FROM backup_blobs) dosya`);
    return { rows, son_indirme: indirme?.at || null, ortam: await veritabaniOrtami(), depo };
  } },
  'POST backup.snapshot': { fn: async ctx => {
    yoneticiMi(ctx);
    const r = await anlikYedek('elle', ctx.user.id);
    await audit(ctx, 'yedek_alindi', 'yedek', r.id, { kind: 'elle', size: r.size });
    return r;
  } },
  // Tek parça indirme (küçük yedekler ve geriye uyumluluk). Vercel yanıt sınırı nedeniyle büyük yedekler parçalı indirilir.
  'GET backup.export': { raw: true, fn: async ctx => {
    yoneticiMi(ctx);
    const v = new V(ctx.query); const id = v.int('id'); v.done();
    const { gz, tarih } = await yedekHazirla(id, ctx.query.files !== '0');
    if (gz.length > 4 * 1024 * 1024) throw new HttpError(413, 'Yedek tek parça indirilemeyecek kadar büyük; panelden "İndir" düğmesini kullanın (parçalı indirme).');
    await audit(ctx, 'yedek_indirildi', 'yedek', id || null, { boyut: gz.length });
    ctx.res.statusCode = 200;
    ctx.res.setHeader('Content-Type', 'application/gzip');
    ctx.res.setHeader('Content-Disposition', `attachment; filename="${yedekAdi(tarih)}"`);
    ctx.res.setHeader('Cache-Control', 'private, no-store');
    ctx.res.end(gz);
  } },
  // Parçalı indirme: 1) hazırla (yedek oluşturulur, geçici olarak saklanır)  2) parçaları sırayla al  3) tarayıcı birleştirip SHA-256 doğrular
  'POST backup.export.prepare': { fn: async ctx => {
    yoneticiMi(ctx);
    const id = ctx.body.id ? idAl(ctx.body) : null;
    const { gz, tarih } = await yedekHazirla(id, true);
    await q(`DELETE FROM backup_transfers WHERE created_at < now() - interval '1 hour' OR (user_id=$1 AND kind='indirme')`, [ctx.user.id]);
    const token = nodeCrypto.randomBytes(18).toString('base64url');
    const ozet = nodeCrypto.createHash('sha256').update(gz).digest('hex');
    await q(`INSERT INTO backup_transfers(token, kind, user_id, name, size, sha256, data) VALUES ($1,'indirme',$2,$3,$4,$5,$6)`, [token, ctx.user.id, yedekAdi(tarih), gz.length, ozet, gz]);
    await audit(ctx, 'yedek_indirildi', 'yedek', id || null, { boyut: gz.length, parcali: true });
    return { token, name: yedekAdi(tarih), size: gz.length, sha256: ozet, parca: Math.ceil(gz.length / PARCA), parca_boyut: PARCA };
  } },
  'GET backup.export.part': { raw: true, fn: async ctx => {
    yoneticiMi(ctx);
    const token = String(ctx.query.token || ''); const i = Number(ctx.query.i);
    if (!/^[\w-]{20,40}$/.test(token) || !Number.isInteger(i) || i < 0 || i > 10000) throw new HttpError(400, 'Geçersiz istek.');
    const r = await one(`SELECT substring(data from $3::int for $4::int) parca FROM backup_transfers WHERE token=$1 AND user_id=$2 AND kind='indirme' AND created_at > now() - interval '1 hour'`,
      [token, ctx.user.id, i * PARCA + 1, PARCA]);
    if (!r) throw new HttpError(404, 'İndirme süresi doldu; tekrar deneyin.');
    ctx.res.statusCode = 200;
    ctx.res.setHeader('Content-Type', 'application/octet-stream');
    ctx.res.setHeader('Cache-Control', 'private, no-store');
    ctx.res.end(r.parca);
  } },
  // Parçalı yükleme (geri yükleme dosyası): her parça ≤ 2,5 MB (base64)
  'POST backup.upload.part': { fn: async ctx => {
    yoneticiMi(ctx);
    const i = Number(ctx.body.i), n = Number(ctx.body.n);
    if (!Number.isInteger(i) || !Number.isInteger(n) || n < 1 || n > 400 || i < 0 || i >= n || typeof ctx.body.data !== 'string') throw new HttpError(400, 'Geçersiz parça.');
    const data = Buffer.from(ctx.body.data, 'base64');
    if (!data.length || data.length > YUKLEME_PARCA) throw new HttpError(413, 'Parça çok büyük.');
    let token = ctx.body.token;
    if (i === 0) {
      await q(`DELETE FROM backup_transfers WHERE created_at < now() - interval '1 hour' OR (user_id=$1 AND kind='yukleme')`, [ctx.user.id]);
      token = nodeCrypto.randomBytes(18).toString('base64url');
      await q(`INSERT INTO backup_transfers(token, kind, user_id, size) VALUES ($1,'yukleme',$2,$3)`, [token, ctx.user.id, n]);
    } else if (!/^[\w-]{20,40}$/.test(String(token)) || !await one(`SELECT 1 FROM backup_transfers WHERE token=$1 AND user_id=$2 AND kind='yukleme' AND created_at > now() - interval '1 hour'`, [token, ctx.user.id])) {
      throw new HttpError(404, 'Yükleme oturumu bulunamadı; baştan deneyin.');
    }
    await q(`INSERT INTO backup_upload_parts(token, i, data) VALUES ($1,$2,$3) ON CONFLICT (token, i) DO UPDATE SET data=EXCLUDED.data`, [token, i, data]);
    return { token, i };
  } },
  'POST backup.import': { fn: async ctx => {
    yoneticiMi(ctx);
    if (ctx.body.confirm !== 'GERİ YÜKLE') throw new HttpError(400, 'Onay için "GERİ YÜKLE" yazın.');
    let d;
    if (ctx.body.snapshot_id) {
      const b = await one('SELECT data FROM backups WHERE id=$1', [Number(ctx.body.snapshot_id)]);
      if (!b) throw new HttpError(404, 'Yedek bulunamadı.');
      d = ac(b.data);
    } else if (typeof ctx.body.upload === 'string') {
      const t = await one(`SELECT size FROM backup_transfers WHERE token=$1 AND user_id=$2 AND kind='yukleme'`, [ctx.body.upload, ctx.user.id]);
      if (!t) throw new HttpError(404, 'Yükleme bulunamadı; dosyayı tekrar seçin.');
      const parcalar = await all('SELECT i, data FROM backup_upload_parts WHERE token=$1 ORDER BY i', [ctx.body.upload]);
      if (parcalar.length !== Number(t.size) || parcalar.some((p, k) => p.i !== k)) throw new HttpError(400, 'Yedek dosyası eksik yüklendi; tekrar deneyin.');
      const buf = Buffer.concat(parcalar.map(p => p.data));
      if (nodeCrypto.createHash('sha256').update(buf).digest('hex') !== String(ctx.body.sha256 || '')) throw new HttpError(400, 'Yüklenen dosya doğrulanamadı (SHA-256 uyuşmuyor); tekrar deneyin.');
      d = ac(buf);
    } else if (typeof ctx.body.gz === 'string') {
      d = ac(Buffer.from(ctx.body.gz, 'base64'));
    } else d = ctx.body.data;
    if (!d || d.format !== 'kose-yonetim-yedek') throw new HttpError(400, 'Geçerli bir yedek dosyası değil.');
    const once = await anlikYedek('geri_yukleme_oncesi', ctx.user.id);
    const counts = await geriYukle(d, { capraz: ctx.body.capraz_onay === true });
    if (typeof ctx.body.upload === 'string') await q('DELETE FROM backup_transfers WHERE token=$1', [ctx.body.upload]);
    await audit(ctx, 'yedek_geri_yuklendi', 'yedek', ctx.body.snapshot_id || null, { ...counts, onceki_yedek: once.id, yedek_tarihi: d.created_at });
    return { ok: true, counts, onceki_yedek: once.id };
  } },
};
