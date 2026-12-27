import pg from 'pg';

// numeric -> string (hassasiyet kaybı olmasın), date -> 'YYYY-MM-DD' metni
pg.types.setTypeParser(1700, v => v);
pg.types.setTypeParser(1082, v => v);
pg.types.setTypeParser(20, v => Number(v));

let pool;
// Hangi bağlantı adresi kullanılacak? Üretim dağıtımı: DATABASE_URL. Önizleme / geliştirme dağıtımı (Vercel):
// yalnızca PREVIEW_DATABASE_URL; DATABASE_URL (üretim) önizlemede HİÇBİR koşulda kullanılmaz.
const dbAnahtar = u => { try { const x = new URL(u); return `${x.hostname.replace(/-pooler(?=\.)/, '')}/${x.pathname.replace(/^\//, '')}`.toLowerCase(); } catch { return String(u); } };
export function baglantiAdresi(env = process.env) {
  const vercelde = env.VERCEL === '1' || !!env.VERCEL_ENV;
  if (!vercelde || env.VERCEL_ENV === 'production') return env.DATABASE_URL;
  const url = env.PREVIEW_DATABASE_URL;
  if (!url) throw Object.assign(new Error('Önizleme ortamında veritabanı kapalı (PREVIEW_DATABASE_URL tanımlı değil). Üretim veritabanı önizlemede kullanılamaz.'), { status: 503, ortam: true });
  if (env.DATABASE_URL && dbAnahtar(url) === dbAnahtar(env.DATABASE_URL)) {
    throw Object.assign(new Error('PREVIEW_DATABASE_URL üretim veritabanını gösteriyor; bağlantı reddedildi.'), { status: 503, ortam: true });
  }
  return url;
}
export function getPool() {
  if (!pool) {
    const url = baglantiAdresi();
    if (!url) throw Object.assign(new Error('DATABASE_URL tanımlı değil'), { status: 503 });
    const local = /@(localhost|127\.0\.0\.1)|host=\/|\?host=/.test(url);
    pool = new pg.Pool({
      connectionString: url,
      max: 3,
      idleTimeoutMillis: 10000,
      ssl: local ? false : { rejectUnauthorized: true },
    });
  }
  return pool;
}

export async function q(text, params = []) {
  const r = await getPool().query(text, params);
  return r;
}
export const one = async (t, p) => (await q(t, p)).rows[0] || null;
export const all = async (t, p) => (await q(t, p)).rows;

export async function tx(fn) {
  const c = await getPool().connect();
  try {
    await c.query('BEGIN');
    const db = {
      q: (t, p = []) => c.query(t, p),
      one: async (t, p = []) => (await c.query(t, p)).rows[0] || null,
      all: async (t, p = []) => (await c.query(t, p)).rows,
    };
    const out = await fn(db);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

const SCHEMA_VERSION = 9;
const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key text PRIMARY KEY, value jsonb NOT NULL);

CREATE TABLE IF NOT EXISTS users (
  id serial PRIMARY KEY,
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  role text NOT NULL DEFAULT 'satis' CHECK (role IN ('yonetici','satis')),
  pass_hash text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login timestamptz
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  ip text, ua text
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS login_attempts (
  id bigserial PRIMARY KEY,
  key text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  ok boolean NOT NULL
);
CREATE INDEX IF NOT EXISTS login_attempts_key ON login_attempts(key, at);

CREATE TABLE IF NOT EXISTS customers (
  id serial PRIMARY KEY,
  company text NOT NULL,
  contact text, phone text, whatsapp text, email text,
  tax_no text, tax_office text, address text, sector text, notes text,
  follow_up_date date, follow_up_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS customers_company ON customers(lower(company));

CREATE TABLE IF NOT EXISTS contact_log (
  id serial PRIMARY KEY,
  customer_id int NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  quote_id int,
  kind text NOT NULL,
  note text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  user_id int REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS contact_log_customer ON contact_log(customer_id, at DESC);

CREATE TABLE IF NOT EXISTS quotes (
  id serial PRIMARY KEY,
  number text NOT NULL,
  revision int NOT NULL DEFAULT 0,
  root_id int,
  parent_id int REFERENCES quotes(id),
  superseded_by int REFERENCES quotes(id),
  customer_id int NOT NULL REFERENCES customers(id),
  customer_snapshot jsonb NOT NULL,
  status text NOT NULL DEFAULT 'taslak',
  currency text NOT NULL CHECK (currency IN ('TRY','USD','EUR')),
  quote_date date NOT NULL,
  valid_until date NOT NULL,
  vat_rate numeric(5,2) NOT NULL DEFAULT 20,
  vat_mode text NOT NULL DEFAULT 'haric' CHECK (vat_mode IN ('haric','dahil')),
  discount_pct numeric(5,2) NOT NULL DEFAULT 0,
  payment_terms text, shipping_terms text, delivery_terms text,
  conditions text, notes text, internal_note text,
  follow_up_date date, follow_up_note text,
  totals jsonb NOT NULL DEFAULT '{}',
  request_id int,
  created_by int REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  UNIQUE (number, revision)
);
CREATE INDEX IF NOT EXISTS quotes_customer ON quotes(customer_id);
CREATE INDEX IF NOT EXISTS quotes_status ON quotes(status);

CREATE TABLE IF NOT EXISTS quote_items (
  id serial PRIMARY KEY,
  quote_id int NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  position int NOT NULL,
  product_code text NOT NULL,
  catalog_code text,
  product_name text NOT NULL,
  image text,
  category text,
  specs jsonb NOT NULL DEFAULT '[]',
  qty numeric(12,2) NOT NULL CHECK (qty > 0),
  unit text NOT NULL DEFAULT 'Adet',
  unit_price numeric(14,4) NOT NULL CHECK (unit_price >= 0),
  discount_pct numeric(5,2) NOT NULL DEFAULT 0,
  stock_status text, lead_time text,
  match_type text NOT NULL DEFAULT 'katalog' CHECK (match_type IN ('katalog','muadil','manuel')),
  requested_text text,
  note text
);
CREATE INDEX IF NOT EXISTS quote_items_quote ON quote_items(quote_id, position);

CREATE TABLE IF NOT EXISTS quote_events (
  id serial PRIMARY KEY,
  quote_id int NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  kind text NOT NULL,
  from_status text, to_status text,
  note text,
  at timestamptz NOT NULL DEFAULT now(),
  user_id int REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS quote_events_quote ON quote_events(quote_id, at);

CREATE TABLE IF NOT EXISTS requests (
  id serial PRIMARY KEY,
  customer_id int REFERENCES customers(id),
  source text NOT NULL DEFAULT 'dosya',
  title text,
  filename text, mime text, size int,
  file_data bytea,
  raw_text text,
  status text NOT NULL DEFAULT 'inceleniyor' CHECK (status IN ('inceleniyor','teklife_donustu','arsiv')),
  quote_id int REFERENCES quotes(id),
  created_by int REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS request_lines (
  id serial PRIMARY KEY,
  request_id int NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  position int NOT NULL,
  raw text NOT NULL,
  req_code text, req_desc text,
  qty numeric(12,2),
  attrs jsonb NOT NULL DEFAULT '{}',
  candidates jsonb NOT NULL DEFAULT '[]',
  suggestion text,
  match_kind text NOT NULL DEFAULT 'yok' CHECK (match_kind IN ('birebir','muadil','belirsiz','yok')),
  confidence int NOT NULL DEFAULT 0,
  warnings jsonb NOT NULL DEFAULT '[]',
  decision text NOT NULL DEFAULT 'bekliyor' CHECK (decision IN ('bekliyor','onaylandi','muadil_onaylandi','manuel','haric')),
  chosen_code text,
  decided_by int REFERENCES users(id),
  decided_at timestamptz
);
CREATE INDEX IF NOT EXISTS request_lines_req ON request_lines(request_id, position);

CREATE TABLE IF NOT EXISTS audit_log (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  user_id int,
  user_name text,
  action text NOT NULL,
  entity text, entity_id text,
  detail jsonb,
  ip text
);
CREATE INDEX IF NOT EXISTS audit_at ON audit_log(at DESC);

CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS counters (name text PRIMARY KEY, value int NOT NULL);

-- V1.1: teklif sürümüne sabitlenen görseller (içerik özetine göre tekil)
CREATE TABLE IF NOT EXISTS images (
  id serial PRIMARY KEY,
  sha256 text NOT NULL UNIQUE,
  mime text NOT NULL CHECK (mime IN ('image/webp','image/jpeg','image/png')),
  size int NOT NULL,
  data bytea NOT NULL,
  source text,
  created_by int,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS image_id int REFERENCES images(id);
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS edited boolean NOT NULL DEFAULT false;
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS stock_checked_at timestamptz;
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS stock_checked_by text;
UPDATE quote_items SET stock_status='teyit' WHERE stock_status IS NULL OR stock_status NOT IN ('teyit','stokta','kismi','siparis');
ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS ocr boolean NOT NULL DEFAULT false;

-- V1.2: yapısal talep analizi ve teknik ürün bilgi tabanı
ALTER TABLE requests ADD COLUMN IF NOT EXISTS sections jsonb NOT NULL DEFAULT '[]';
ALTER TABLE requests ADD COLUMN IF NOT EXISTS method text;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS notes jsonb NOT NULL DEFAULT '[]';
ALTER TABLE request_lines ADD COLUMN IF NOT EXISTS seq text;
ALTER TABLE request_lines ADD COLUMN IF NOT EXISTS req_name text;
ALTER TABLE request_lines ADD COLUMN IF NOT EXISTS req_tech text;
ALTER TABLE request_lines ADD COLUMN IF NOT EXISTS unit text;
ALTER TABLE request_lines ADD COLUMN IF NOT EXISTS qty_raw text;
ALTER TABLE request_lines ADD COLUMN IF NOT EXISTS qty_certain boolean NOT NULL DEFAULT false;
ALTER TABLE request_lines ADD COLUMN IF NOT EXISTS page int;
ALTER TABLE request_lines ADD COLUMN IF NOT EXISTS image jsonb;
ALTER TABLE request_lines ADD COLUMN IF NOT EXISTS analysis jsonb;
-- NOT: Bu betik her soğuk başlatmada baştan sona çalışır. Bir CHECK kısıtının yalnızca SON hâli
-- (dosyanın sonunda) yazılmalıdır; ara sürümlerin dar kısıtları yeniden eklenirse yeni değerleri
-- taşıyan satırlar yüzünden geçiş hata verir ve panel açılmaz.
CREATE TABLE IF NOT EXISTS kb_overrides (
  kod text PRIMARY KEY,
  ozellik jsonb NOT NULL DEFAULT '{}',
  varyant jsonb NOT NULL DEFAULT '{}',
  es_anlamli jsonb NOT NULL DEFAULT '{}',
  harici_kodlar jsonb NOT NULL DEFAULT '[]',
  aile text,
  onayli boolean NOT NULL DEFAULT false,
  note text,
  updated_by int,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS kb_state (kod text PRIMARY KEY, hash text NOT NULL, ozet jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS kb_changes (
  id bigserial PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), kod text NOT NULL,
  tur text NOT NULL CHECK (tur IN ('yeni','degisti','kaldirildi','duzeltme')), detay jsonb, user_name text
);
CREATE INDEX IF NOT EXISTS kb_changes_kod ON kb_changes(kod, at DESC);

-- V1.3: yönetici düzeltmelerinden öğrenilen eşleştirmeler (müşteri ifadesi → seçilen ürün)
CREATE TABLE IF NOT EXISTS learned_matches (
  id serial PRIMARY KEY,
  phrase text NOT NULL,
  phrase_norm text NOT NULL,
  ext_codes jsonb NOT NULL DEFAULT '[]',
  code text NOT NULL,
  suggested text,
  aile text,
  uses int NOT NULL DEFAULT 1,
  active boolean NOT NULL DEFAULT true,
  note text,
  source_request int,
  source_line int,
  created_by int,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS learned_matches_u ON learned_matches(phrase_norm, code);

-- V1.4: ihracat / endüstriyel tedarik teklif alanları (hepsi isteğe bağlı), teknik belgeler, katalog dışı orijinal ürün
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS shipping_cost numeric(14,2);
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS dealer_discount_pct numeric(5,2) NOT NULL DEFAULT 0;
ALTER TABLE quotes ADD COLUMN IF NOT EXISTS customer_ref text;
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS weight_kg numeric(10,3);
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS dimensions text;
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS moq numeric(12,2);
ALTER TABLE quote_items ADD COLUMN IF NOT EXISTS doc_id int;
ALTER TABLE quote_items DROP CONSTRAINT IF EXISTS quote_items_match_type_check;
ALTER TABLE quote_items ADD CONSTRAINT quote_items_match_type_check CHECK (match_type IN ('katalog','muadil','manuel','katalog_disi'));
CREATE TABLE IF NOT EXISTS documents (
  id serial PRIMARY KEY,
  name text NOT NULL,
  mime text NOT NULL,
  size int NOT NULL,
  data bytea NOT NULL,
  created_by int,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE requests ADD COLUMN IF NOT EXISTS doc_info jsonb;
ALTER TABLE request_lines DROP CONSTRAINT IF EXISTS request_lines_decision_check;
ALTER TABLE request_lines ADD CONSTRAINT request_lines_decision_check CHECK (decision IN ('bekliyor','onaylandi','muadil_onaylandi','manuel','haric','katalog_disi'));
ALTER TABLE request_lines DROP CONSTRAINT IF EXISTS request_lines_match_kind_check;
ALTER TABLE request_lines ADD CONSTRAINT request_lines_match_kind_check CHECK (match_kind IN ('birebir','tam','muadil','belirsiz','eksik','yok','katalog_disi'));

-- V1.1: veritabanı içi yedekler (sıkıştırılmış JSON)
CREATE TABLE IF NOT EXISTS backups (
  id serial PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('otomatik','elle','geri_yukleme_oncesi')),
  size int NOT NULL,
  counts jsonb NOT NULL DEFAULT '{}',
  data bytea NOT NULL,
  created_by int,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- V1.5: müşteri hitabı (otomatik | bey | hanim | hitapsiz)
ALTER TABLE customers ADD COLUMN IF NOT EXISTS salutation text NOT NULL DEFAULT 'otomatik' CHECK (salutation IN ('otomatik','bey','hanim','hitapsiz'));

-- V2: web sitesinden gelen teklif talepleri (dosyalar yalnızca veritabanında saklanır)
ALTER TABLE requests ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'panel' CHECK (channel IN ('panel','web'));
ALTER TABLE requests ADD COLUMN IF NOT EXISTS ref_no text;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS contact jsonb;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS seen_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS requests_ref_no ON requests(ref_no) WHERE ref_no IS NOT NULL;
CREATE INDEX IF NOT EXISTS requests_channel ON requests(channel, created_at DESC);
CREATE TABLE IF NOT EXISTS request_files (
  id serial PRIMARY KEY,
  request_id int NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  position int NOT NULL DEFAULT 1,
  filename text NOT NULL,
  mime text NOT NULL,
  kind text NOT NULL,
  size int NOT NULL,
  sha256 text NOT NULL,
  data bytea NOT NULL,
  lines int NOT NULL DEFAULT 0,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS request_files_req ON request_files(request_id);
-- spam / hız sınırı: IP adresi saklanmaz, yalnızca tuzlu özeti (günlük temizlenir)
CREATE TABLE IF NOT EXISTS web_submissions (
  id bigserial PRIMARY KEY,
  ip_hash text NOT NULL,
  ok boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS web_submissions_ip ON web_submissions(ip_hash, created_at);
-- yedeklerdeki büyük ikili alanlar (dosyalar) içerik özetine göre tek kopya saklanır
ALTER TABLE backups ADD COLUMN IF NOT EXISTS refs text[] NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS backup_blobs (sha256 text PRIMARY KEY, data bytea NOT NULL, size int NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
-- parçalı yedek indirme / yükleme (Vercel istek-yanıt sınırı 4,5 MB); 1 saat sonra silinir
CREATE TABLE IF NOT EXISTS backup_transfers (token text PRIMARY KEY, kind text NOT NULL CHECK (kind IN ('indirme','yukleme')), user_id int, name text, size bigint, sha256 text, data bytea, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS backup_upload_parts (token text NOT NULL REFERENCES backup_transfers(token) ON DELETE CASCADE, i int NOT NULL, data bytea NOT NULL, PRIMARY KEY (token, i));

-- V9: Video Yönetimi. Yalnızca yeni iki tablo; mevcut tablolar değişmez. Video dosyaları burada tutulmaz (yalnızca küçük kapaklar).
CREATE TABLE IF NOT EXISTS videos (
  id serial PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  durum text NOT NULL DEFAULT 'taslak' CHECK (durum IN ('taslak','yayinda')),
  surum int NOT NULL DEFAULT 1,
  data jsonb NOT NULL,
  onay jsonb,
  yayin jsonb,
  yayin_ozet text,
  yayin_surum int,
  ilk_yayin date,
  yayinlandi timestamptz,
  eski_dosyalar jsonb NOT NULL DEFAULT '[]',
  created_by int,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE TABLE IF NOT EXISTS video_kapak (
  id serial PRIMARY KEY,
  video_id int NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  ad text NOT NULL,
  mime text NOT NULL,
  data bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (video_id, ad)
);
`;

// Test / üretim ayrımı: veritabanı ilk kullanıldığı ortamla etiketlenir. Önizleme (test) dağıtımı üretim
// veritabanına ya da üretim dağıtımı test veritabanına bağlanırsa panel çalışmayı reddeder.
export const beklenenOrtam = () => (process.env.VERCEL_ENV === 'production' ? 'uretim' : 'test');
export async function ortamKontrol() {
  const ist = beklenenOrtam();
  await q(`INSERT INTO meta(key,value) VALUES('ortam',$1) ON CONFLICT (key) DO NOTHING`, [JSON.stringify(ist)]);
  const r = await one(`SELECT value FROM meta WHERE key='ortam'`);
  if (r.value !== ist) {
    throw Object.assign(new Error(`Veritabanı "${r.value}" ortamına ait; bu dağıtım "${ist}" ortamı.`), { status: 503, ortam: true });
  }
}
export async function ortamOnKontrol() {
  const r = await one(`SELECT to_regclass('meta') IS NOT NULL var`);
  if (!r.var) return;
  const m = await one(`SELECT value FROM meta WHERE key='ortam'`);
  if (m && m.value !== beklenenOrtam()) {
    throw Object.assign(new Error(`Veritabanı "${m.value}" ortamına ait; bu dağıtım "${beklenenOrtam()}" ortamı. Hiçbir değişiklik yapılmadı.`), { status: 503, ortam: true });
  }
}
export async function veritabaniOrtami() { return (await one(`SELECT value FROM meta WHERE key='ortam'`))?.value || null; }

let migrated = null;
export const _sema = () => SCHEMA; // testler: betiğin tekrar çalıştırılabilirliği
export function migrate() {
  if (!migrated) {
    migrated = (async () => {
      await ortamOnKontrol(); // şemaya dokunmadan ÖNCE: başka ortamın veritabanıysa hiçbir değişiklik yapılmaz
      await q(SCHEMA);
      await ortamKontrol();
      await q(`INSERT INTO meta(key,value) VALUES('schema_version',$1)
               ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`, [JSON.stringify(SCHEMA_VERSION)]);
    })().catch(e => { migrated = null; throw e; });
  }
  return migrated;
}

// Testler için
export async function closePool() { if (pool) { await pool.end(); pool = null; migrated = null; } }
