// Yedekleme ve geri yükleme.
// 1) Veritabanı içi günlük yedek (Vercel Cron, yalnızca üretimde) — son 14 gün tutulur.
// 2) Elle alınan yedek (panelden) ve her geri yüklemeden önce otomatik "geri yükleme öncesi" yedek.
// 3) İndirilebilir dosya (.json.gz) — veritabanı dışında, bilgisayarda/harici diskte saklanması için.
// Neon'un kendi anlık geri alma (instant restore) özelliği bunlara ek bir katmandır.
import zlib from 'node:zlib';
import { one, all, tx, veritabaniOrtami } from './db.js';
import { HttpError } from './valid.js';

export const TABLOLAR = ['settings', 'counters', 'customers', 'contact_log', 'images', 'quotes', 'quote_items', 'quote_events', 'requests', 'request_lines', 'kb_overrides', 'kb_state', 'kb_changes', 'learned_matches', 'documents', 'request_files', 'audit_log'];
const SAKLA = { otomatik: 14, elle: 10, geri_yukleme_oncesi: 5 };
const MAKS_ACIK = 300 * 1024 * 1024;

export async function yedekVerisi({ dosyalar = true } = {}, db = { all }) {
  const data = { format: 'kose-yonetim-yedek', version: 2, created_at: new Date().toISOString(), ortam: await veritabaniOrtami(), tables: {} };
  for (const t of TABLOLAR) {
    let rows = await db.all(`SELECT * FROM ${t} ORDER BY 1`);
    if (t === 'requests') rows = rows.map(r => ({ ...r, file_data: dosyalar && r.file_data ? r.file_data.toString('base64') : null }));
    if (t === 'images') rows = rows.map(r => ({ ...r, data: r.data.toString('base64') }));
    // diğer ikili (bytea) alanlar: {$b64} olarak taşınır (aksi halde JSON'da bayt dizisine dönüşür)
    rows = rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Buffer.isBuffer(v) ? { $b64: v.toString('base64') } : v])));
    if (t === 'request_files' && !dosyalar) rows = [];
    data.tables[t] = rows;
  }
  // Kullanıcılar şifre özeti olmadan yedeklenir; geri yüklemede mevcut kullanıcılar korunur.
  data.tables.users = await db.all('SELECT id, email, name, role, active, created_at FROM users ORDER BY id');
  return data;
}

export const sayilar = d => Object.fromEntries(Object.entries(d.tables).map(([k, v]) => [k, v.length]));
export const sikistir = d => zlib.gzipSync(Buffer.from(JSON.stringify(d)), { level: 9 });
export function ac(buf) {
  let raw;
  try { raw = buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf, { maxOutputLength: MAKS_ACIK }) : buf; }
  catch { throw new HttpError(400, 'Yedek dosyası açılamadı (bozuk veya çok büyük).'); }
  try { return JSON.parse(raw.toString('utf8')); } catch { throw new HttpError(400, 'Geçerli bir yedek dosyası değil.'); }
}

export async function anlikYedek(kind, userId) {
  const d = await yedekVerisi({ dosyalar: true });
  const gz = sikistir(d);
  const r = await one(`INSERT INTO backups(kind, size, counts, data, created_by) VALUES ($1,$2,$3,$4,$5) RETURNING id, kind, size, counts, created_at`,
    [kind, gz.length, JSON.stringify(sayilar(d)), gz, userId || null]);
  await all(`DELETE FROM backups WHERE kind=$1 AND id NOT IN (SELECT id FROM backups WHERE kind=$1 ORDER BY created_at DESC, id DESC LIMIT $2) RETURNING id`, [kind, SAKLA[kind]]);
  return r;
}

// Yedeği veritabanına yükler (mevcut kullanıcılar ve oturumlar korunur; denetim kaydı silinmez).
export async function geriYukle(d, { capraz = false } = {}) {
  if (!d || d.format !== 'kose-yonetim-yedek' || typeof d.tables !== 'object') throw new HttpError(400, 'Geçerli bir yedek dosyası değil.');
  const ortam = await veritabaniOrtami();
  if (d.ortam && ortam && d.ortam !== ortam && !capraz) {
    throw new HttpError(409, `Bu yedek "${d.ortam}" ortamından; şu anki veritabanı "${ortam}". Test verisinin üretime karışmaması için ayrıca onay gerekir.`);
  }
  const users = new Set((await all('SELECT id FROM users')).map(u => u.id));
  return tx(async db => {
    const sil = [...TABLOLAR].reverse().filter(t => t !== 'audit_log');
    await db.q(`TRUNCATE ${sil.join(', ')} RESTART IDENTITY CASCADE`);
    const out = {};
    for (const t of TABLOLAR) {
      if (t === 'audit_log') continue;
      const rows = Array.isArray(d.tables[t]) ? d.tables[t] : [];
      const cols = await db.all(`SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=$1 ORDER BY ordinal_position`, [t]);
      for (const r of rows) {
        const row = { ...r };
        for (const k of ['user_id', 'created_by', 'decided_by']) if (k in row && row[k] && !users.has(row[k])) row[k] = null;
        if (t === 'quotes') { row.superseded_by = null; row.parent_id = null; }
        if (t === 'requests' && row.file_data) row.file_data = Buffer.from(row.file_data, 'base64');
        if (t === 'images') row.data = Buffer.from(row.data || '', 'base64');
        for (const [k, v] of Object.entries(row)) {
          if (v && typeof v === 'object' && typeof v.$b64 === 'string') row[k] = Buffer.from(v.$b64, 'base64');
          else if (v && typeof v === 'object' && v.type === 'Buffer' && Array.isArray(v.data)) row[k] = Buffer.from(v.data);   // eski yedeklerle uyum
        }
        const use = cols.filter(c => c.column_name in row);
        await db.q(`INSERT INTO ${t}(${use.map(c => c.column_name).join(',')}) VALUES (${use.map((_, i) => '$' + (i + 1)).join(',')})`,
          use.map(c => { const val = row[c.column_name]; return val !== null && typeof val === 'object' && !Buffer.isBuffer(val) && !(val instanceof Date) ? JSON.stringify(val) : val; }));
      }
      if (t === 'quotes') for (const r of rows) await db.q('UPDATE quotes SET superseded_by=$1, parent_id=$2 WHERE id=$3', [r.superseded_by || null, r.parent_id || null, r.id]);
      if (cols.some(c => c.column_name === 'id')) await db.q(`SELECT setval(pg_get_serial_sequence('${t}','id'), GREATEST(1, m), m > 0) FROM (SELECT coalesce(max(id),0) m FROM ${t}) x`);
      out[t] = rows.length;
    }
    return out;
  });
}
