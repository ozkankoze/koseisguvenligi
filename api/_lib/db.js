import pg from 'pg';

// numeric -> string (hassasiyet kaybı olmasın), date -> 'YYYY-MM-DD' metni
pg.types.setTypeParser(1700, v => v);
pg.types.setTypeParser(1082, v => v);
pg.types.setTypeParser(20, v => Number(v));

let pool;
export function getPool() {
  if (!pool) {
    const url = process.env.DATABASE_URL;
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

const SCHEMA_VERSION = 1;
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
`;

let migrated = null;
export function migrate() {
  if (!migrated) {
    migrated = (async () => {
      await q(SCHEMA);
      await q(`INSERT INTO meta(key,value) VALUES('schema_version',$1)
               ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`, [JSON.stringify(SCHEMA_VERSION)]);
    })().catch(e => { migrated = null; throw e; });
  }
  return migrated;
}

// Testler için
export async function closePool() { if (pool) { await pool.end(); pool = null; migrated = null; } }
