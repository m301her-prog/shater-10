// Shater site worker (Cloudflare Pages advanced mode)
// - serves the static site from env.ASSETS
// - serves /api/v2/* from Neon (one schema per signed-in Google user) with KV caching
// Bindings: DB_URL, SHATER_KV, DEFAULT_SCHEMA, GOOGLE_CLIENT_IDS

const JSON_H = { 'content-type': 'application/json; charset=utf-8' };
const CACHE_TTL = 60;
const SCHEMA_SQL = `-- Shater API schema (per-user). Replace :schema with the user's schema name.
CREATE SCHEMA IF NOT EXISTS :schema;
-- @@
SET search_path TO :schema;
-- @@
CREATE TABLE IF NOT EXISTS factories (
  id bigserial PRIMARY KEY,
  name text NOT NULL,
  phone text,
  whatsapp text,
  address text,
  notes text,
  opening_balance_cents bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- @@
CREATE TABLE IF NOT EXISTS customers (
  id bigserial PRIMARY KEY,
  name text NOT NULL,
  phone text,
  whatsapp text,
  address text,
  notes text,
  opening_balance_cents bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- @@
CREATE TABLE IF NOT EXISTS variants (
  id bigserial PRIMARY KEY,
  sku text,
  name text NOT NULL,
  category text NOT NULL DEFAULT 'عام',
  spec text NOT NULL DEFAULT '',
  cost_price_cents bigint NOT NULL DEFAULT 0,
  selling_price_cents bigint NOT NULL DEFAULT 0,
  low_stock_threshold integer NOT NULL DEFAULT 5,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- @@
CREATE TABLE IF NOT EXISTS variant_stock (
  variant_id bigint PRIMARY KEY REFERENCES variants(id) ON DELETE CASCADE,
  qty numeric(14,3) NOT NULL DEFAULT 0
);
-- @@
CREATE TABLE IF NOT EXISTS stock_moves (
  id bigserial PRIMARY KEY,
  variant_id bigint NOT NULL REFERENCES variants(id) ON DELETE CASCADE,
  qty_delta numeric(14,3) NOT NULL,
  unit_cost_cents bigint NOT NULL DEFAULT 0,
  ref_type text NOT NULL CHECK (ref_type IN ('adjustment','purchase','sale')),
  ref_id bigint,
  note text,
  moved_at timestamptz NOT NULL DEFAULT now()
);
-- @@
CREATE INDEX IF NOT EXISTS stock_moves_variant_idx ON stock_moves (variant_id);
-- @@
CREATE TABLE IF NOT EXISTS invoices (
  id bigserial PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('purchase','sale')),
  invoice_number text,
  factory_id bigint REFERENCES factories(id) ON DELETE RESTRICT,
  customer_id bigint REFERENCES customers(id) ON DELETE RESTRICT,
  subtotal_cents bigint NOT NULL DEFAULT 0,
  discount_cents bigint NOT NULL DEFAULT 0,
  tax_cents bigint NOT NULL DEFAULT 0,
  total_cents bigint NOT NULL DEFAULT 0,
  method text NOT NULL DEFAULT 'cash',
  notes text,
  voided_at timestamptz,
  issued_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- @@
CREATE INDEX IF NOT EXISTS invoices_kind_idx ON invoices (kind, issued_at DESC);
-- @@
CREATE TABLE IF NOT EXISTS invoice_items (
  id bigserial PRIMARY KEY,
  invoice_id bigint NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  kind text,
  variant_id bigint REFERENCES variants(id) ON DELETE SET NULL,
  product_name text,
  qty numeric(14,3) NOT NULL CHECK (qty > 0),
  unit_price_cents bigint NOT NULL DEFAULT 0,
  unit_cost_cents bigint NOT NULL DEFAULT 0,
  line_total_cents bigint NOT NULL DEFAULT 0
);
-- @@
CREATE INDEX IF NOT EXISTS invoice_items_invoice_idx ON invoice_items (invoice_id);
-- @@
CREATE TABLE IF NOT EXISTS invoice_proofs (
  invoice_id bigint PRIMARY KEY REFERENCES invoices(id) ON DELETE CASCADE,
  mime text NOT NULL DEFAULT 'image/jpeg',
  data text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- @@
CREATE TABLE IF NOT EXISTS doc_counters (
  kind text PRIMARY KEY,
  next_no bigint NOT NULL DEFAULT 1
);
-- @@
CREATE TABLE IF NOT EXISTS payments (
  id bigserial PRIMARY KEY,
  invoice_id bigint NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  direction text NOT NULL CHECK (direction IN ('in','out')),
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  method text NOT NULL DEFAULT 'cash',
  note text,
  paid_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- @@
CREATE INDEX IF NOT EXISTS payments_invoice_idx ON payments (invoice_id);
-- @@
CREATE TABLE IF NOT EXISTS expenses (
  id bigserial PRIMARY KEY,
  category text NOT NULL DEFAULT 'أخرى',
  description text,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  method text NOT NULL DEFAULT 'cash',
  spent_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- @@
-- ---------------------------------------------------------------- triggers
CREATE OR REPLACE FUNCTION sh_touch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
-- @@
CREATE OR REPLACE FUNCTION sh_item_before() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- the line total is qty x the price on the line; a zero price stays zero (a free line)
  -- unless it is a purchase line with no price, where the cost is the price
  NEW.line_total_cents := round(NEW.qty * CASE
      WHEN COALESCE(NEW.unit_price_cents,0) <> 0 THEN NEW.unit_price_cents
      WHEN COALESCE(NEW.kind,'') = 'purchase' THEN COALESCE(NEW.unit_cost_cents,0)
      ELSE 0 END)::bigint;
  RETURN NEW;
END $$;
-- @@
CREATE OR REPLACE FUNCTION sh_item_after() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_kind text; v_inv bigint;
BEGIN
  v_kind := COALESCE(NEW.kind, OLD.kind);
  v_inv := COALESCE(NEW.invoice_id, OLD.invoice_id);

  IF TG_OP IN ('INSERT','UPDATE') AND NEW.variant_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM variants WHERE id = NEW.variant_id) THEN
    INSERT INTO stock_moves(variant_id, qty_delta, unit_cost_cents, ref_type, ref_id)
    VALUES (NEW.variant_id,
            CASE WHEN v_kind = 'purchase' THEN NEW.qty ELSE -NEW.qty END,
            NEW.unit_cost_cents, v_kind, v_inv);
  END IF;
  IF TG_OP IN ('UPDATE','DELETE') AND OLD.variant_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM variants WHERE id = OLD.variant_id) THEN
    INSERT INTO stock_moves(variant_id, qty_delta, unit_cost_cents, ref_type, ref_id)
    VALUES (OLD.variant_id,
            CASE WHEN v_kind = 'purchase' THEN -OLD.qty ELSE OLD.qty END,
            OLD.unit_cost_cents, v_kind, v_inv);
  END IF;

  UPDATE invoices i SET
    subtotal_cents = COALESCE((SELECT sum(line_total_cents) FROM invoice_items WHERE invoice_id = v_inv),0),
    total_cents = GREATEST(0, COALESCE((SELECT sum(line_total_cents) FROM invoice_items WHERE invoice_id = v_inv),0)
                             - i.discount_cents + i.tax_cents),
    updated_at = now()
  WHERE i.id = v_inv;
  RETURN NULL;
END $$;
-- @@
CREATE OR REPLACE FUNCTION sh_stock_after() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO variant_stock(variant_id, qty) VALUES (NEW.variant_id, NEW.qty_delta)
  ON CONFLICT (variant_id) DO UPDATE SET qty = variant_stock.qty + EXCLUDED.qty;
  RETURN NULL;
END $$;
-- @@
CREATE OR REPLACE FUNCTION sh_payment_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_total bigint; v_paid bigint;
BEGIN
  SELECT i.total_cents INTO v_total FROM invoices i WHERE i.id = NEW.invoice_id;
  IF v_total IS NULL THEN RAISE EXCEPTION 'invoice % not found', NEW.invoice_id; END IF;
  SELECT COALESCE(sum(p.amount_cents),0) INTO v_paid FROM payments p
   WHERE p.invoice_id = NEW.invoice_id AND (TG_OP = 'INSERT' OR p.id <> NEW.id);
  IF v_paid + NEW.amount_cents > v_total THEN
    RAISE EXCEPTION 'over-payment: total %, already paid %, new %', v_total, v_paid, NEW.amount_cents;
  END IF;
  RETURN NEW;
END $$;
-- @@
DROP TRIGGER IF EXISTS trg_factories_touch ON factories;
-- @@
CREATE TRIGGER trg_factories_touch BEFORE UPDATE ON factories FOR EACH ROW EXECUTE FUNCTION sh_touch();
-- @@
DROP TRIGGER IF EXISTS trg_customers_touch ON customers;
-- @@
CREATE TRIGGER trg_customers_touch BEFORE UPDATE ON customers FOR EACH ROW EXECUTE FUNCTION sh_touch();
-- @@
DROP TRIGGER IF EXISTS trg_variants_touch ON variants;
-- @@
CREATE TRIGGER trg_variants_touch BEFORE UPDATE ON variants FOR EACH ROW EXECUTE FUNCTION sh_touch();
-- @@
DROP TRIGGER IF EXISTS trg_invoices_touch ON invoices;
-- @@
CREATE TRIGGER trg_invoices_touch BEFORE UPDATE ON invoices FOR EACH ROW EXECUTE FUNCTION sh_touch();
-- @@
DROP TRIGGER IF EXISTS trg_items_before ON invoice_items;
-- @@
CREATE TRIGGER trg_items_before BEFORE INSERT OR UPDATE ON invoice_items FOR EACH ROW EXECUTE FUNCTION sh_item_before();
-- @@
DROP TRIGGER IF EXISTS trg_items_after ON invoice_items;
-- @@
CREATE TRIGGER trg_items_after AFTER INSERT OR UPDATE OR DELETE ON invoice_items FOR EACH ROW EXECUTE FUNCTION sh_item_after();
-- @@
DROP TRIGGER IF EXISTS trg_stock_after ON stock_moves;
-- @@
CREATE TRIGGER trg_stock_after AFTER INSERT ON stock_moves FOR EACH ROW EXECUTE FUNCTION sh_stock_after();
-- @@
DROP TRIGGER IF EXISTS trg_payment_guard ON payments;
-- @@
CREATE TRIGGER trg_payment_guard BEFORE INSERT OR UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION sh_payment_guard();
-- @@
CREATE OR REPLACE VIEW invoice_balances AS
SELECT i.id, i.kind, i.invoice_number, i.total_cents,
       COALESCE((SELECT sum(p.amount_cents) FROM payments p WHERE p.invoice_id = i.id),0) AS paid_cents,
       i.total_cents - COALESCE((SELECT sum(p.amount_cents) FROM payments p WHERE p.invoice_id = i.id),0) AS remaining_cents
  FROM invoices i;`;

const json = (o, s = 200, extra = {}) => new Response(JSON.stringify(o), { status: s, headers: { ...JSON_H, ...extra } });
const err = (m, s = 400) => json({ error: m }, s);

// ---------------------------------------------------------------- Neon over HTTP
function connFor(env, schema) {
  const sep = env.DB_URL.includes('?') ? '&' : '?';
  return `${env.DB_URL}${sep}options=-csearch_path%3D${schema}`;
}

async function rawSql(connStr, text, params = []) {
  const host = new URL(connStr).host;
  const res = await fetch(`https://${host}/sql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'neon-connection-string': connStr, 'neon-pool-opt-in': 'true' },
    body: JSON.stringify(params && params.length ? { query: text, params } : { query: text })
  });
  const body = await res.text();
  let data;
  try { data = body ? JSON.parse(body) : {}; } catch { data = { message: body }; }
  if (!res.ok) throw new Error(data.message || `SQL ${res.status}`);
  return data.rows || [];
}

const TABLES = ['invoice_items','variant_stock','stock_moves','invoice_balances','doc_counters','invoice_proofs','sh_payment_guard','sh_item_before','sh_item_after','sh_stock_after','sh_touch','factories','customers','variants','invoices','payments','expenses'];
const TABLE_RE = new RegExp('\\b(?:' + TABLES.join('|') + ')\\b', 'g');
const qualify = (text, schema) => text.replace(TABLE_RE, (m, off, all) => (all.slice(Math.max(0, off - 1), off) === '.' ? m : `"${schema}".${m}`));
const sqlFor = (env, schema) => (text, params) => rawSql(env.DB_URL, qualify(text, schema), params);

// ---------------------------------------------------------------- auth
async function verifyToken(env, cred) {
  const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(cred));
  if (!r.ok) throw new Error('invalid token');
  const p = await r.json();
  const auds = (env.GOOGLE_CLIENT_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (auds.length && !auds.includes(p.aud)) throw new Error('audience mismatch');
  if (!p.sub) throw new Error('no subject');
  return { sub: p.sub, email: p.email, name: p.name, picture: p.picture };
}

async function schemaNameFor(sub) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sub));
  return 'u_' + [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

// one-time fixes applied to schemas that were created before the fix
const MIGRATIONS = {
  'whatsapp-factories': 'ALTER TABLE factories ADD COLUMN IF NOT EXISTS whatsapp text',
  'whatsapp-customers': 'ALTER TABLE customers ADD COLUMN IF NOT EXISTS whatsapp text',
  'invoice-void': 'ALTER TABLE invoices ADD COLUMN IF NOT EXISTS voided_at timestamptz',
  'doc-counters': 'CREATE TABLE IF NOT EXISTS doc_counters (kind text PRIMARY KEY, next_no bigint NOT NULL DEFAULT 1)',
  'invoice-proofs': `CREATE TABLE IF NOT EXISTS invoice_proofs (invoice_id bigint PRIMARY KEY REFERENCES invoices(id) ON DELETE CASCADE, mime text NOT NULL DEFAULT 'image/jpeg', data text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  'item-after-v3': `CREATE OR REPLACE FUNCTION sh_item_after() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_kind text; v_inv bigint;
BEGIN
  v_kind := COALESCE(NEW.kind, OLD.kind);
  v_inv := COALESCE(NEW.invoice_id, OLD.invoice_id);
  IF TG_OP IN ('INSERT','UPDATE') AND NEW.variant_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM variants WHERE id = NEW.variant_id) THEN
    INSERT INTO stock_moves(variant_id, qty_delta, unit_cost_cents, ref_type, ref_id)
    VALUES (NEW.variant_id, CASE WHEN v_kind = 'purchase' THEN NEW.qty ELSE -NEW.qty END,
            NEW.unit_cost_cents, v_kind, v_inv);
  END IF;
  IF TG_OP IN ('UPDATE','DELETE') AND OLD.variant_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM variants WHERE id = OLD.variant_id) THEN
    INSERT INTO stock_moves(variant_id, qty_delta, unit_cost_cents, ref_type, ref_id)
    VALUES (OLD.variant_id, CASE WHEN v_kind = 'purchase' THEN -OLD.qty ELSE OLD.qty END,
            OLD.unit_cost_cents, v_kind, v_inv);
  END IF;
  UPDATE invoices i SET
    subtotal_cents = COALESCE((SELECT sum(line_total_cents) FROM invoice_items WHERE invoice_id = v_inv),0),
    total_cents = GREATEST(0, COALESCE((SELECT sum(line_total_cents) FROM invoice_items WHERE invoice_id = v_inv),0)
                             - i.discount_cents + i.tax_cents),
    updated_at = now()
  WHERE i.id = v_inv;
  RETURN NULL;
END $$;`,
  'item-before-v2': `CREATE OR REPLACE FUNCTION sh_item_before() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.line_total_cents := round(NEW.qty * CASE
      WHEN COALESCE(NEW.unit_price_cents,0) <> 0 THEN NEW.unit_price_cents
      WHEN COALESCE(NEW.kind,'') = 'purchase' THEN COALESCE(NEW.unit_cost_cents,0)
      ELSE 0 END)::bigint;
  RETURN NEW;
END $$;`
};

async function ensureSchema(env, schema) {
  const admin = (t, p) => rawSql(env.DB_URL, t, p);
  const rows = await admin('SELECT to_regclass($1) IS NOT NULL AS ok', [schema + '.factories']);
  if (!rows.length || rows[0].ok !== true) {
    const ddl = SCHEMA_SQL.split(':schema').join(schema);
    for (const stmt of ddl.split('\n-- @@\n').map(x => x.trim()).filter(Boolean)) {
      if (/^SET search_path/i.test(stmt)) continue;
      await admin(qualify(stmt, schema));
    }
  }
  for (const [key, ddl] of Object.entries(MIGRATIONS)) {
    const flag = 'mig:' + key + ':' + schema;
    if (await env.SHATER_KV.get(flag)) continue;
    try {
      await admin(qualify(ddl, schema));
      await env.SHATER_KV.put(flag, '1');
    } catch (e) { /* retried on the next request */ }
  }
}

const getCookie = (req, n) => {
  const m = (req.headers.get('cookie') || '').match(new RegExp('(?:^|; )' + n + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : null;
};

const SESSION_TTL = 60 * 60 * 24 * 60; // 60 days
async function createSession(env, u) {
  const sid = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
  await env.SHATER_KV.put('sess:' + sid, JSON.stringify({ sub: u.sub, email: u.email, name: u.name }), { expirationTtl: SESSION_TTL });
  return sid;
}

async function resolveUser(request, env) {
  const sess = request.headers.get('x-shater-session') || getCookie(request, 'shater_sess');
  if (sess) {
    const raw = await env.SHATER_KV.get('sess:' + sess);
    let s = null;
    try { s = raw ? JSON.parse(raw) : null; } catch { s = null; }
    if (!s || !s.sub) { const e = new Error('invalid token'); e.code = 'token_expired'; throw e; }
    const schema = await schemaNameFor(s.sub);
    await ensureSchema(env, schema);
    return { schema, user: { sub: s.sub, email: s.email, name: s.name } };
  }
  const cred = request.headers.get('x-shater-credential') || getCookie(request, 'shater_id');
  if (cred) {
    const u = await verifyToken(env, cred);
    const schema = await schemaNameFor(u.sub);
    await ensureSchema(env, schema);
    return { schema, user: u };
  }
  const schema = env.DEFAULT_SCHEMA || 'u_main';
  await ensureSchema(env, schema);
  return { schema, user: null };
}

// ---------------------------------------------------------------- cache
async function cacheKeyFor(env, schema, req) {
  if (req.method !== 'GET') return null;
  const ver = (await env.SHATER_KV.get('ver:' + schema)) || '1';
  const url = new URL(req.url);
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url.pathname + url.search));
  return `c:${schema}:${ver}:` + [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
}
async function bump(env, schema) {
  const cur = Number((await env.SHATER_KV.get('ver:' + schema)) || '1');
  await env.SHATER_KV.put('ver:' + schema, String(cur + 1));
}

// ---------------------------------------------------------------- public trial reset
// The guest space (no Google sign-in) is a shared demo area, so its data is wiped
// automatically once every 24 hours. Pages has no cron trigger, so the check runs on
// the first /api request after the window has passed.
const GUEST_RESET_MS = 24 * 60 * 60 * 1000;
const GUEST_TABLES = ['invoice_items','payments','expenses','stock_moves','invoices','factories','customers','variants','variant_stock'];

async function wipeSchema(env, schema) {
  const list = GUEST_TABLES.map(t => `"${schema}".${t}`).join(', ');
  await rawSql(env.DB_URL, `TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

async function guestResetIfDue(env) {
  const schema = env.DEFAULT_SCHEMA || 'u_main';
  const now = Date.now();
  const last = Number(await env.SHATER_KV.get('guest:last_reset')) || 0;
  if (!last) { await env.SHATER_KV.put('guest:last_reset', String(now)); return false; }
  if (now - last < GUEST_RESET_MS) return false;
  if (await env.SHATER_KV.get('guest:reset_lock')) return false;
  await env.SHATER_KV.put('guest:reset_lock', '1', { expirationTtl: 120 });
  try {
    await wipeSchema(env, schema);
    await env.SHATER_KV.put('guest:last_reset', String(now));
    await bump(env, schema);
    return true;
  } finally {
    await env.SHATER_KV.delete('guest:reset_lock');
  }
}

// ---------------------------------------------------------------- queries
const listVariants = (q) => q(`SELECT v.id, v.sku, v.name, v.category, v.spec, v.cost_price_cents, v.selling_price_cents,
        v.low_stock_threshold, COALESCE(s.qty,0)::float8 AS quantity, v.created_at, v.updated_at
   FROM variants v LEFT JOIN variant_stock s ON s.variant_id = v.id ORDER BY v.name`);

const createVariant = async (q, b) => {
  const rows = await q(`INSERT INTO variants (sku, name, category, spec, cost_price_cents, selling_price_cents, low_stock_threshold)
    VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, sku, name, category, spec, cost_price_cents, selling_price_cents, low_stock_threshold`,
    [b.sku || null, b.name, b.category || 'عام', b.spec || '', Number(b.cost_price_cents) || 0,
     Number(b.selling_price_cents) || 0, Number(b.low_stock_threshold) || 5]);
  return { variant: { ...rows[0], quantity: 0 } };
};

// moving average: keep the variant's cost price equal to the real cost of the stock on hand
async function avgCostAfterInbound(q, variantId, qtyIn, unitCost) {
  const qty = Number(qtyIn) || 0, cost = Number(unitCost) || 0;
  if (!variantId || qty <= 0 || cost <= 0) return;
  const st = await q(`SELECT COALESCE(s.qty,0)::float8 AS qty, v.cost_price_cents::bigint AS cost
                        FROM variants v LEFT JOIN variant_stock s ON s.variant_id = v.id WHERE v.id = $1`, [variantId]);
  if (!st.length) return;
  const qtyNow = Number(st[0].qty), qtyBefore = qtyNow - qty, oldCost = Number(st[0].cost) || 0;
  const newCost = (qtyBefore > 0 && qtyNow > 0) ? Math.round((qtyBefore * oldCost + qty * cost) / qtyNow) : Math.round(cost);
  if (newCost > 0 && newCost !== oldCost) await q('UPDATE variants SET cost_price_cents = $2 WHERE id = $1', [variantId, newCost]);
}

const addAdjustment = async (q, b) => {
  const qty = Number(b.qty) || 0;
  if (!b.variant_id || !qty) throw new Error('variant_id و qty مطلوبين');
  const unitCost = Number(b.unit_cost_cents) || 0;
  await q(`INSERT INTO stock_moves (variant_id, qty_delta, unit_cost_cents, ref_type, note)
           VALUES ($1,$2,$3,'adjustment',$4)`, [b.variant_id, qty, unitCost, b.note || null]);
  if (qty > 0) await avgCostAfterInbound(q, b.variant_id, qty, unitCost);
  const rows = await q('SELECT COALESCE(qty,0)::float8 AS quantity FROM variant_stock WHERE variant_id = $1', [b.variant_id]);
  return { ok: true, quantity: rows[0] ? rows[0].quantity : qty };
};

const partyList = (q, table) => {
  const col = table === 'customers' ? 'customer_id' : 'factory_id';
  return q(`SELECT p.id, p.name, p.phone, p.whatsapp, p.address, p.notes, p.opening_balance_cents, p.created_at, p.updated_at,
      (COALESCE(p.opening_balance_cents,0) + COALESCE((
        SELECT sum(i.total_cents - COALESCE((SELECT sum(pay.amount_cents) FROM payments pay WHERE pay.invoice_id = i.id),0))
        FROM invoices i WHERE i.${col} = p.id AND i.voided_at IS NULL),0))::bigint AS balance_cents
    FROM ${table} p ORDER BY p.name`);
};

const createParty = async (q, table, b, key) => {
  const rows = await q(`INSERT INTO ${table} (name, phone, whatsapp, address, notes, opening_balance_cents)
    VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, name, phone, whatsapp, address, notes, opening_balance_cents, created_at, updated_at`,
    [b.name, b.phone || null, b.whatsapp || null, b.address || null, b.notes || null, Number(b.opening_balance_cents) || 0]);
  return { [key]: rows[0] };
};

const updateParty = async (q, table, id, b, key) => {
  const rows = await q(`UPDATE ${table} SET name = $2, phone = $3, whatsapp = $4, address = $5, notes = $6,
      opening_balance_cents = COALESCE($7, opening_balance_cents), updated_at = now()
    WHERE id = $1
    RETURNING id, name, phone, whatsapp, address, notes, opening_balance_cents, created_at, updated_at`,
    [id, b.name, b.phone || null, b.whatsapp || null, b.address || null, b.notes || null,
     b.opening_balance_cents === undefined || b.opening_balance_cents === null ? null : Number(b.opening_balance_cents)]);
  if (!rows.length) throw new Error('الطرف غير موجود');
  return { [key]: rows[0] };
};

async function invoiceWithItems(q, id) {
  const inv = await q(`SELECT i.*, COALESCE((SELECT sum(p.amount_cents) FROM payments p WHERE p.invoice_id = i.id),0)::bigint AS paid_cents
                         FROM invoices i WHERE i.id = $1`, [id]);
  if (!inv.length) return null;
  const items = await q(`SELECT id, invoice_id, variant_id, product_name, qty::float8 AS qty, unit_price_cents, unit_cost_cents, line_total_cents
                           FROM invoice_items WHERE invoice_id = $1 ORDER BY id`, [id]);
  const row = inv[0];
  const remaining = Number(row.total_cents) - Number(row.paid_cents);
  const partyId = row.kind === 'purchase' ? row.factory_id : row.customer_id;
  const col = row.kind === 'purchase' ? 'factory_id' : 'customer_id';
  let partyBalance = 0;
  if (partyId) {
    const b = await q(`SELECT COALESCE(sum(i.total_cents - COALESCE((SELECT sum(p.amount_cents) FROM payments p WHERE p.invoice_id = i.id),0)),0)::bigint AS v
                         FROM invoices i WHERE i.${col} = $1 AND i.voided_at IS NULL`, [partyId]);
    const ob = await q(`SELECT COALESCE(opening_balance_cents,0)::bigint AS v FROM ${row.kind === 'purchase' ? 'factories' : 'customers'} WHERE id = $1`, [partyId]);
    partyBalance = Number(b[0].v) + Number(ob.length ? ob[0].v : 0);
  }
  return { ...row, items, remaining_cents: remaining,
           party_balance_cents: partyBalance,
           previous_balance_cents: partyBalance - remaining,
           balance_after_cents: partyBalance };
}

async function createInvoice(q, kind, b) {
  const items = Array.isArray(b.items) ? b.items : [];
  if (!items.length) throw new Error('الفاتورة من غير أصناف');
  const when = b.issued_at ? new Date(b.issued_at) : new Date();
  const issuedAt = isNaN(when.getTime()) ? new Date().toISOString() : when.toISOString();
  // a fixed counter per kind: a number is never reused, even after a void
  await q(`INSERT INTO doc_counters (kind, next_no)
           VALUES ($1, (SELECT COALESCE(max(NULLIF(regexp_replace(COALESCE(invoice_number,''),'[^0-9]','','g'),'')::bigint),0) + 1 FROM invoices WHERE kind = $1))
           ON CONFLICT (kind) DO NOTHING`, [kind]);
  const n = await q('UPDATE doc_counters SET next_no = next_no + 1 WHERE kind = $1 RETURNING next_no - 1 AS n', [kind]);
  const number = (kind === 'purchase' ? 'P-' : 'S-') + String(Number(n[0].n)).padStart(4, '0');
  const inv = await q(`INSERT INTO invoices (kind, invoice_number, factory_id, customer_id, discount_cents, tax_cents, method, notes, issued_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [kind, number, kind === 'purchase' ? (b.factory_id || null) : null,
     kind === 'sale' ? (b.customer_id || null) : null,
     Number(b.discount_cents) || 0, Number(b.tax_cents) || 0, b.method || 'cash', b.notes || b.note || null, issuedAt]);
  const id = inv[0].id;
  for (const it of items) {
    const price = kind === 'purchase'
      ? (Number(it.unit_cost_cents) || Number(it.unit_price_cents) || 0)
      : (Number(it.unit_price_cents) || 0);
    let cost = Number(it.unit_cost_cents) || 0;
    let pname = it.product_name || null;
    if (it.variant_id) {
      const v = await q('SELECT name, cost_price_cents FROM variants WHERE id = $1', [it.variant_id]);
      if (v.length) {
        if (!pname) pname = v[0].name;
        // a sale's cost is the item's stock cost, never the price the seller typed
        if (kind === 'sale') cost = Number(v[0].cost_price_cents) || 0;
      }
    }
    if (!cost) cost = kind === 'purchase' ? price : 0;
    await q(`INSERT INTO invoice_items (invoice_id, kind, variant_id, product_name, qty, unit_price_cents, unit_cost_cents)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [id, kind, it.variant_id || null, pname, Number(it.qty) || 0, price, cost]);
    // a purchase fixes the real cost of the goods: blend it into the item's average cost
    if (kind === 'purchase' && it.variant_id) await avgCostAfterInbound(q, it.variant_id, Number(it.qty) || 0, cost);
  }
  const paid = Number(b.paid_cents) || 0;
  if (paid > 0) {
    await q(`INSERT INTO payments (invoice_id, direction, amount_cents, method, note, paid_at)
             VALUES ($1,$2,$3,$4,'دفعة مع الفاتورة',$5)`, [id, kind === 'sale' ? 'in' : 'out', paid, b.method || 'cash', issuedAt]);
  }
  return { invoice: await invoiceWithItems(q, id) };
}

async function treasury(q) {
  const rows = await q(`SELECT i.id, i.kind, i.invoice_number, i.total_cents,
      COALESCE((SELECT sum(p.amount_cents) FROM payments p WHERE p.invoice_id = i.id),0)::bigint AS paid_cents,
      (i.total_cents - COALESCE((SELECT sum(p.amount_cents) FROM payments p WHERE p.invoice_id = i.id),0))::bigint AS remaining_cents,
      COALESCE(f.name, c.name, '') AS party_name, i.issued_at AS created_at
    FROM invoices i LEFT JOIN factories f ON f.id = i.factory_id LEFT JOIN customers c ON c.id = i.customer_id
    WHERE i.voided_at IS NULL
    ORDER BY i.issued_at DESC, i.id DESC LIMIT 500`);
  const t = await q(`SELECT COALESCE(sum(CASE WHEN kind='sale' THEN total_cents END),0)::bigint AS sales_cents,
      COALESCE(sum(CASE WHEN kind='purchase' THEN total_cents END),0)::bigint AS purchases_cents,
      (SELECT COALESCE(sum(amount_cents),0) FROM payments)::bigint AS paid_cents,
      (SELECT COALESCE(sum(i2.total_cents - COALESCE((SELECT sum(p.amount_cents) FROM payments p WHERE p.invoice_id=i2.id),0)),0) FROM invoices i2 WHERE i2.voided_at IS NULL)::bigint AS remaining_cents,
      (SELECT COALESCE(sum(amount_cents),0) FROM expenses)::bigint AS expenses_cents,
      (SELECT COALESCE(sum(CASE WHEN direction='in' THEN amount_cents ELSE 0 END),0) FROM payments)::bigint AS pay_in_cents,
      (SELECT COALESCE(sum(CASE WHEN direction='out' THEN amount_cents ELSE 0 END),0) FROM payments)::bigint AS pay_out_cents
    FROM invoices WHERE voided_at IS NULL`);
  const moves = await q(`SELECT 'payment' AS src, p.id, p.invoice_id, COALESCE(i.invoice_number,'') AS doc,
      COALESCE(i.kind,'') AS doc_kind, p.direction, p.amount_cents, p.method, COALESCE(p.note,'') AS note, p.paid_at AS at
      FROM payments p LEFT JOIN invoices i ON i.id = p.invoice_id
    UNION ALL
    SELECT 'expense', e.id, NULL, '', 'expense', 'out', e.amount_cents, e.method,
      COALESCE(NULLIF(e.description,''), e.category, ''), e.spent_at
      FROM expenses e
    ORDER BY at DESC, id DESC LIMIT 500`);
  const tot = t[0];
  const inC = Number(tot.pay_in_cents) || 0;
  const outC = (Number(tot.pay_out_cents) || 0) + (Number(tot.expenses_cents) || 0);
  return { rows, movements: moves, totals: { ...tot, cash_in_cents: inC, cash_out_cents: outC, net_cents: inC - outC } };
}

function periodStart(period) {
  const now = new Date(); const y = now.getUTCFullYear(), m = now.getUTCMonth();
  if (period === 'month') return new Date(Date.UTC(y, m, 1)).toISOString();
  if (period === 'quarter') return new Date(Date.UTC(y, Math.floor(m / 3) * 3, 1)).toISOString();
  if (period === 'half') return new Date(Date.UTC(y, m < 6 ? 0 : 6, 1)).toISOString();
  if (period === 'year') return new Date(Date.UTC(y, 0, 1)).toISOString();
  return null;
}

async function dashboard(q, period, fromParam) {
  const from = fromParam || periodStart(period);
  const inv = from
    ? await q(`SELECT COALESCE(sum(CASE WHEN kind='sale' THEN total_cents END),0)::bigint AS sales_cents,
        count(*) FILTER (WHERE kind='sale')::int AS sales_count,
        COALESCE(sum(CASE WHEN kind='purchase' THEN total_cents END),0)::bigint AS purchases_cents,
        count(*) FILTER (WHERE kind='purchase')::int AS purchases_count
      FROM invoices WHERE issued_at >= $1 AND voided_at IS NULL`, [from])
    : await q(`SELECT COALESCE(sum(CASE WHEN kind='sale' THEN total_cents END),0)::bigint AS sales_cents,
        count(*) FILTER (WHERE kind='sale')::int AS sales_count,
        COALESCE(sum(CASE WHEN kind='purchase' THEN total_cents END),0)::bigint AS purchases_cents,
        count(*) FILTER (WHERE kind='purchase')::int AS purchases_count FROM invoices WHERE voided_at IS NULL`);
  const cogs = from
    ? await q(`SELECT COALESCE(sum(ii.qty*ii.unit_cost_cents),0)::bigint AS cogs_cents FROM invoice_items ii
        JOIN invoices i ON i.id=ii.invoice_id WHERE i.kind='sale' AND i.issued_at >= $1 AND i.voided_at IS NULL`, [from])
    : await q(`SELECT COALESCE(sum(ii.qty*ii.unit_cost_cents),0)::bigint AS cogs_cents FROM invoice_items ii
        JOIN invoices i ON i.id=ii.invoice_id WHERE i.kind='sale' AND i.voided_at IS NULL`);
  const exp = from
    ? await q('SELECT COALESCE(sum(amount_cents),0)::bigint AS expenses_cents FROM expenses WHERE spent_at >= $1', [from])
    : await q('SELECT COALESCE(sum(amount_cents),0)::bigint AS expenses_cents FROM expenses');
  const pay = from
    ? await q(`SELECT COALESCE(sum(CASE WHEN direction='in' THEN amount_cents END),0)::bigint AS cash_in_cents,
        COALESCE(sum(CASE WHEN direction='out' THEN amount_cents END),0)::bigint AS cash_out_cents FROM payments WHERE paid_at >= $1`, [from])
    : await q(`SELECT COALESCE(sum(CASE WHEN direction='in' THEN amount_cents END),0)::bigint AS cash_in_cents,
        COALESCE(sum(CASE WHEN direction='out' THEN amount_cents END),0)::bigint AS cash_out_cents FROM payments`);
  const invVal = await q(`SELECT COALESCE(sum(s.qty*v.cost_price_cents),0)::bigint AS inventory_cents,
      count(*) FILTER (WHERE s.qty > 0)::int AS inventory_items
      FROM variant_stock s JOIN variants v ON v.id=s.variant_id`);
  const debt = await q(`SELECT c.id, c.name, (COALESCE(c.opening_balance_cents,0) +
      COALESCE((SELECT sum(i.total_cents - COALESCE((SELECT sum(p.amount_cents) FROM payments p WHERE p.invoice_id=i.id),0)) FROM invoices i WHERE i.customer_id=c.id AND i.voided_at IS NULL),0))::bigint AS balance_cents
      FROM customers c ORDER BY balance_cents DESC LIMIT 10`);
  const cred = await q(`SELECT f.id, f.name, (COALESCE(f.opening_balance_cents,0) +
      COALESCE((SELECT sum(i.total_cents - COALESCE((SELECT sum(p.amount_cents) FROM payments p WHERE p.invoice_id=i.id),0)) FROM invoices i WHERE i.factory_id=f.id AND i.voided_at IS NULL),0))::bigint AS balance_cents
      FROM factories f ORDER BY balance_cents DESC LIMIT 10`);
  // totals over every party, not just the ten shown on the dashboard
  const recvAll = await q(`SELECT COALESCE(sum(COALESCE(c.opening_balance_cents,0) +
      COALESCE((SELECT sum(i.total_cents - COALESCE((SELECT sum(p.amount_cents) FROM payments p WHERE p.invoice_id=i.id),0)) FROM invoices i WHERE i.customer_id=c.id AND i.voided_at IS NULL),0)),0)::bigint AS v
      FROM customers c`);
  const paybAll = await q(`SELECT COALESCE(sum(COALESCE(f.opening_balance_cents,0) +
      COALESCE((SELECT sum(i.total_cents - COALESCE((SELECT sum(p.amount_cents) FROM payments p WHERE p.invoice_id=i.id),0)) FROM invoices i WHERE i.factory_id=f.id AND i.voided_at IS NULL),0)),0)::bigint AS v
      FROM factories f`);
  const d = inv[0];
  const cashIn = Number(pay[0].cash_in_cents), cashOut = Number(pay[0].cash_out_cents), expC = Number(exp[0].expenses_cents);
  // cash on hand is what came in, minus what went out, minus what was spent
  const cashBalance = cashIn - cashOut - expC;
  const recv = Number(recvAll[0].v);
  const payb = Number(paybAll[0].v);
  const invC = Number(invVal[0].inventory_cents);
  return {
    period,
    sales_cents: d.sales_cents, sales_count: d.sales_count,
    purchases_cents: d.purchases_cents, purchases_count: d.purchases_count,
    cogs_cents: cogs[0].cogs_cents, expenses_cents: exp[0].expenses_cents,
    profit_cents: Number(d.sales_cents) - Number(cogs[0].cogs_cents) - expC,
    receivables_cents: recv, payables_cents: payb,
    net_position_cents: cashBalance + invC + recv - payb,
    cash_in_cents: cashIn, cash_out_cents: cashOut, cash_expenses_cents: expC,
    cash_net_cents: cashBalance, cash_balance_cents: cashBalance,
    inventory_cents: invVal[0].inventory_cents, inventory_items: invVal[0].inventory_items,
    debtors: debt, creditors: cred
  };
}

async function cashflow(q, fromISO) {
  const pays = fromISO
    ? await q(`SELECT p.paid_at AS at, (CASE WHEN p.direction='in' THEN p.amount_cents ELSE -p.amount_cents END)::bigint AS signed_cents,
        i.kind, i.invoice_number, COALESCE(f.name,c.name,'') AS party_name, p.note
      FROM payments p JOIN invoices i ON i.id=p.invoice_id
      LEFT JOIN factories f ON f.id=i.factory_id LEFT JOIN customers c ON c.id=i.customer_id
      WHERE p.paid_at >= $1 ORDER BY p.paid_at, p.id`, [fromISO])
    : await q(`SELECT p.paid_at AS at, (CASE WHEN p.direction='in' THEN p.amount_cents ELSE -p.amount_cents END)::bigint AS signed_cents,
        i.kind, i.invoice_number, COALESCE(f.name,c.name,'') AS party_name, p.note
      FROM payments p JOIN invoices i ON i.id=p.invoice_id
      LEFT JOIN factories f ON f.id=i.factory_id LEFT JOIN customers c ON c.id=i.customer_id
      ORDER BY p.paid_at, p.id`);
  const exp = fromISO
    ? await q(`SELECT spent_at AS at, (-amount_cents)::bigint AS signed_cents, 'expense'::text AS kind, description AS party_name
        FROM expenses WHERE spent_at >= $1 ORDER BY spent_at`, [fromISO])
    : await q(`SELECT spent_at AS at, (-amount_cents)::bigint AS signed_cents, 'expense'::text AS kind, description AS party_name
        FROM expenses ORDER BY spent_at`);
  let opening = 0;
  if (fromISO) {
    const a = await q(`SELECT COALESCE(sum(CASE WHEN direction='in' THEN amount_cents ELSE -amount_cents END),0)::bigint AS v FROM payments WHERE paid_at < $1`, [fromISO]);
    const b = await q('SELECT COALESCE(sum(amount_cents),0)::bigint AS v FROM expenses WHERE spent_at < $1', [fromISO]);
    opening = Number(a[0].v) - Number(b[0].v);
  }
  const evts = [...pays.map(r => ({ at: r.at, amount_cents: Number(r.signed_cents), kind: r.kind, invoice_number: r.invoice_number, party_name: r.party_name, note: r.note })),
                ...exp.map(r => ({ at: r.at, amount_cents: Number(r.signed_cents), kind: 'expense', party_name: r.party_name, note: '' }))]
    .sort((x, y) => new Date(x.at) - new Date(y.at));
  let bal = opening, inC = 0, outC = 0, expC = 0;
  const rows = evts.map(e => {
    bal += e.amount_cents;
    if (e.kind === 'expense') expC += Math.abs(e.amount_cents);
    else if (e.amount_cents >= 0) inC += e.amount_cents; else outC += Math.abs(e.amount_cents);
    return { ...e, balance_cents: bal, ts: e.at, amount: e.amount_cents, balance: bal,
      label: e.kind === 'expense' ? (e.note || 'مصروف') : (e.kind === 'sale' ? 'فاتورة بيع' : 'فاتورة شراء'),
      party: e.party_name || '', reference: e.invoice_number || '' };
  });
  return { opening_cents: opening, closing_cents: bal, rows,
           totals: { in_cents: inC, out_cents: outC, expenses_cents: expC, net_cents: inC - outC - expC } };
}

async function balance(q) {
  const cash = await q(`SELECT (COALESCE((SELECT sum(CASE WHEN direction='in' THEN amount_cents ELSE -amount_cents END) FROM payments),0)
      - COALESCE((SELECT sum(amount_cents) FROM expenses),0))::bigint AS v`);
  const exp = await q('SELECT COALESCE(sum(amount_cents),0)::bigint AS v FROM expenses');
  const inv = await q('SELECT COALESCE(sum(s.qty*v.cost_price_cents),0)::bigint AS v FROM variant_stock s JOIN variants v ON v.id=s.variant_id');
  const debt = await q(`SELECT c.id, c.name, (COALESCE(c.opening_balance_cents,0) +
      COALESCE((SELECT sum(i.total_cents - COALESCE((SELECT sum(p.amount_cents) FROM payments p WHERE p.invoice_id=i.id),0)) FROM invoices i WHERE i.customer_id=c.id AND i.voided_at IS NULL),0))::bigint AS balance_cents FROM customers c`);
  const cred = await q(`SELECT f.id, f.name, (COALESCE(f.opening_balance_cents,0) +
      COALESCE((SELECT sum(i.total_cents - COALESCE((SELECT sum(p.amount_cents) FROM payments p WHERE p.invoice_id=i.id),0)) FROM invoices i WHERE i.factory_id=f.id AND i.voided_at IS NULL),0))::bigint AS balance_cents FROM factories f`);
  const cashV = Number(cash[0].v);
  const recv = debt.reduce((a, x) => a + Number(x.balance_cents), 0);
  const payb = cred.reduce((a, x) => a + Number(x.balance_cents), 0);
  return {
    cash_cents: cashV, inventory_cents: inv[0].v,
    receivables_cents: recv, assets_cents: cashV + Number(inv[0].v) + recv,
    payables_cents: payb, liabilities_cents: payb,
    equity_cents: cashV + Number(inv[0].v) + recv - payb,
    expenses_cents: exp[0].v, debtors: debt, creditors: cred
  };
}

async function editInvoice(q, id, b) {
  const rows = await q('SELECT id, kind, voided_at FROM invoices WHERE id = $1', [id]);
  if (!rows.length) throw new Error('الفاتورة غير موجودة');
  if (rows[0].voided_at) throw new Error('الفاتورة ملغية — مينفعش تتعدل');
  const kind = rows[0].kind;
  const items = Array.isArray(b.items) ? b.items : [];
  if (!items.length) throw new Error('الفاتورة من غير أصناف');
  const paid = Number(b.paid_cents) || 0;
  let sub = 0;
  for (const it of items) {
    const qty = Number(it.qty) || 0;
    if (!(qty > 0)) throw new Error('الكمية لازم تكون أكبر من صفر');
    const pr = kind === 'purchase'
      ? (Number(it.unit_cost_cents) || Number(it.unit_price_cents) || 0)
      : (Number(it.unit_price_cents) || 0);
    if (pr < 0) throw new Error('السعر مينفعش يكون سالب');
    sub += Math.round(qty * pr);
  }
  const newTotal = Math.max(0, sub - (Number(b.discount_cents) || 0) + (Number(b.tax_cents) || 0));
  if (paid > newTotal) throw new Error('المدفوع (' + (paid / 100) + ') أكبر من إجمالي الفاتورة (' + (newTotal / 100) + ')');
  await q(`UPDATE invoices SET discount_cents = $2, tax_cents = $3, notes = $4,
             issued_at = COALESCE($5::timestamptz, issued_at), method = COALESCE($6, method)
           WHERE id = $1`,
    [id, Number(b.discount_cents) || 0, Number(b.tax_cents) || 0, b.notes || null,
     b.issued_at ? new Date(b.issued_at).toISOString() : null, b.method || null]);
  await q('DELETE FROM invoice_items WHERE invoice_id = $1', [id]);
  for (const it of items) {
    const price = kind === 'purchase'
      ? (Number(it.unit_cost_cents) || Number(it.unit_price_cents) || 0)
      : (Number(it.unit_price_cents) || 0);
    let cost = Number(it.unit_cost_cents) || 0;
    let pname = it.product_name || null;
    if (it.variant_id) {
      const v = await q('SELECT name, cost_price_cents FROM variants WHERE id = $1', [it.variant_id]);
      if (v.length) {
        if (!pname) pname = v[0].name;
        if (kind === 'sale') cost = Number(v[0].cost_price_cents) || 0;
      }
    }
    if (!cost) cost = kind === 'purchase' ? price : 0;
    await q(`INSERT INTO invoice_items (invoice_id, kind, variant_id, product_name, qty, unit_price_cents, unit_cost_cents)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [id, kind, it.variant_id || null, pname, Number(it.qty) || 0, price, cost]);
  }
  await q('DELETE FROM payments WHERE invoice_id = $1', [id]);
  const t = await q('SELECT total_cents FROM invoices WHERE id = $1', [id]);
  const total = Number(t[0] && t[0].total_cents) || 0;
  if (paid > total) throw new Error('المدفوع (' + (paid / 100) + ') أكبر من إجمالي الفاتورة (' + (total / 100) + ')');
  if (paid > 0) {
    await q(`INSERT INTO payments (invoice_id, direction, amount_cents, method, note)
             VALUES ($1,$2,$3,$4,'تعديل الفاتورة')`, [id, kind === 'sale' ? 'in' : 'out', paid, b.method || 'cash']);
  }
  return { invoice: await invoiceWithItems(q, id) };
}

async function saveProof(q, id, b) {
  const data = String(b.data || '');
  if (!data) throw new Error('مفيش صورة');
  if (data.length > 4 * 1024 * 1024) throw new Error('الصورة كبيرة أوي (الحد حوالي ٣ ميجا)');
  await q(`INSERT INTO invoice_proofs (invoice_id, mime, data) VALUES ($1,$2,$3)
           ON CONFLICT (invoice_id) DO UPDATE SET mime = EXCLUDED.mime, data = EXCLUDED.data, created_at = now()`,
    [id, b.mime || 'image/jpeg', data]);
  return { ok: true, bytes: data.length };
}

async function getProof(q, id) {
  const rows = await q('SELECT mime, data FROM invoice_proofs WHERE invoice_id = $1', [id]);
  if (!rows.length) return { proof: null };
  return { proof: { mime: rows[0].mime, data: rows[0].data } };
}

async function voidInvoice(q, id) {
  const rows = await q('SELECT id, voided_at FROM invoices WHERE id = $1', [id]);
  if (!rows.length) throw new Error('الفاتورة غير موجودة');
  if (rows[0].voided_at) return { ok: true, already: true };
  const items = await q('SELECT variant_id, qty, unit_cost_cents, kind FROM invoice_items WHERE invoice_id = $1', [id]);
  for (const it of items) {
    if (!it.variant_id) continue;
    await q(`INSERT INTO stock_moves (variant_id, qty_delta, unit_cost_cents, ref_type, ref_id, note)
             VALUES ($1,$2,$3,$4,$5,'إلغاء فاتورة')`,
      [it.variant_id, it.kind === 'purchase' ? -Number(it.qty) : Number(it.qty), Number(it.unit_cost_cents) || 0, it.kind, id]);
  }
  await q('DELETE FROM payments WHERE invoice_id = $1', [id]);
  await q('UPDATE invoices SET voided_at = now() WHERE id = $1', [id]);
  return { ok: true };
}

// ---------------------------------------------------------------- router
async function handleApi(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/v2/, '') || '/';
  const method = request.method;

  if (path === '/health') return json({ ok: true, service: 'shater-api', ts: new Date().toISOString() });

  if (path === '/auth/google' && method === 'POST') {
    const b = await request.json().catch(() => ({}));
    if (!b.credential) return err('credential مطلوب');
    try {
      const u = await verifyToken(env, b.credential);
      const schema = await schemaNameFor(u.sub);
      await ensureSchema(env, schema);
      const session = await createSession(env, u);
      return json({ ok: true, session, email: u.email, name: u.name, schema });
    } catch { return err('توكن غير صالح', 401); }
  }

  let ctx;
  try { ctx = await resolveUser(request, env); } catch (e) {
    const msg = String((e && e.message) || e);
    if (/invalid token|audience mismatch|no subject|invalid value/i.test(msg)) {
      return json({ error: 'انتهت جلسة جوجل — سجّل الدخول تاني', code: 'token_expired' }, 401);
    }
    return err('تعذّر تجهيز مساحة البيانات: ' + msg, 500);
  }
  const { schema } = ctx;
  const q = sqlFor(env, schema);

  try {
    const key = await cacheKeyFor(env, schema, request);
    if (key) {
      const hit = await env.SHATER_KV.get(key);
      if (hit) return new Response(hit, { headers: { ...JSON_H, 'x-cache': 'HIT' } });
    }

    const seg = path.split('/').filter(Boolean);
    const [a, b1, b2] = seg;
    let result;

    if (a === 'variants' && method === 'GET') result = await listVariants(q);
    else if (a === 'variants' && method === 'POST') result = await createVariant(q, await request.json());
    else if (a === 'variants' && method === 'DELETE') { await q('DELETE FROM variants WHERE id = $1', [b1]); result = { ok: true }; }
    else if (a === 'adjustments' && method === 'POST') result = await addAdjustment(q, await request.json());
    else if ((a === 'factories' || a === 'customers') && method === 'GET') result = await partyList(q, a);
    else if (a === 'factories' && method === 'POST') result = await createParty(q, 'factories', await request.json(), 'factory');
    else if (a === 'customers' && method === 'POST') result = await createParty(q, 'customers', await request.json(), 'customer');
    else if (a === 'factories' && method === 'PUT') result = await updateParty(q, 'factories', b1, await request.json(), 'factory');
    else if (a === 'customers' && method === 'PUT') result = await updateParty(q, 'customers', b1, await request.json(), 'customer');
    else if ((a === 'factories' || a === 'customers') && method === 'DELETE') {
      const col = a === 'factories' ? 'factory_id' : 'customer_id';
      const used = await q(`SELECT count(*) FILTER (WHERE voided_at IS NULL)::int AS live,
                                   count(*)::int AS all_rows FROM invoices WHERE ${col} = $1`, [b1]);
      const liveN = Number(used[0] && used[0].live) || 0;
      const allN = Number(used[0] && used[0].all_rows) || 0;
      if (allN > 0) return err(liveN > 0
        ? 'عليه فواتير — مينفعش يتحذف. امسح فواتيره الأول أو سيبها.'
        : 'عليه فواتير ملغية بس — امسح الفواتير الملغية الأول وبعدها يتحذف.', 400);
      await q(`DELETE FROM ${a} WHERE id = $1`, [b1]);
      result = { ok: true };
    }
    else if (a === 'treasury' && method === 'GET') result = await treasury(q);
    else if (a === 'cash-ledger' && method === 'GET') {
      result = await q(`SELECT 'payment' AS src, p.id, p.invoice_id, COALESCE(i.invoice_number,'') AS doc,
          COALESCE(i.kind,'') AS doc_kind, p.direction, p.amount_cents, p.method, COALESCE(p.note,'') AS note, p.paid_at AS at
          FROM payments p LEFT JOIN invoices i ON i.id = p.invoice_id
        UNION ALL
        SELECT 'expense', e.id, NULL, '', 'expense', 'out', e.amount_cents, e.method,
          COALESCE(NULLIF(e.description,''), e.category, ''), e.spent_at
          FROM expenses e
        ORDER BY at DESC, id DESC LIMIT 500`);
    }
    else if (a === 'voided-invoices' && method === 'GET') {
      const pk = url.searchParams.get('party_kind');
      const pid = url.searchParams.get('party_id');
      const col = pk === 'factories' ? 'factory_id' : 'customer_id';
      const params = [];
      let where = 'i.voided_at IS NOT NULL';
      if (pk && pid) { where += ` AND i.${col} = $1`; params.push(pid); }
      result = { rows: await q(`SELECT i.id, i.kind, i.invoice_number, i.total_cents, i.voided_at, i.issued_at,
          COALESCE(f.name, c.name, '') AS party_name, COALESCE(i.notes,'') AS notes,
          (SELECT COALESCE(sum(it.line_total_cents),0)::bigint FROM invoice_items it WHERE it.invoice_id = i.id) AS subtotal_lines,
          (SELECT count(*)::int FROM invoice_items it WHERE it.invoice_id = i.id) AS lines_count
        FROM invoices i LEFT JOIN factories f ON f.id = i.factory_id LEFT JOIN customers c ON c.id = i.customer_id
        WHERE ${where} ORDER BY i.voided_at DESC, i.id DESC LIMIT 300`, params) };
    }
    else if (a === 'dashboard' && method === 'GET') result = await dashboard(q, url.searchParams.get('period') || 'all', url.searchParams.get('from'));
    else if (a === 'cashflow' && method === 'GET') result = await cashflow(q, url.searchParams.get('from'));
    else if (a === 'balance' && method === 'GET') result = await balance(q);
    else if (a === 'purchases' && method === 'POST') result = await createInvoice(q, 'purchase', await request.json());
    else if (a === 'sales' && method === 'POST') result = await createInvoice(q, 'sale', await request.json());
    else if (a === 'invoices' && method === 'GET' && b1 && b2 !== 'proof') result = { invoice: await invoiceWithItems(q, b2 || b1) };
    else if (a === 'invoices' && method === 'GET' && b2 === 'proof') result = await getProof(q, b1);
    else if (a === 'invoices' && method === 'DELETE') {
      const v = await q('SELECT voided_at FROM invoices WHERE id = $1', [b1]);
      if (!v.length) return err('الفاتورة غير موجودة', 404);
      if (!v[0].voided_at) return err('الفاتورة الصادرة مابتتحذفش — اعمل «إلغاء» الأول وبعدها تقدر تحذفها', 400);
      await q('DELETE FROM invoices WHERE id = $1', [b1]);
      result = { ok: true };
    }
    else if (a === 'invoices' && method === 'PUT' && b1) result = await editInvoice(q, b1, await request.json());
    else if (a === 'invoices' && method === 'POST' && b2 === 'void') result = await voidInvoice(q, b1);
    else if (a === 'invoices' && method === 'POST' && b2 === 'proof') result = await saveProof(q, b1, await request.json());
    else if (a === 'payments' && method === 'GET') {
      const rows = await q(`SELECT p.id, p.direction, p.amount_cents, p.method, p.note, p.paid_at, p.invoice_id, i.invoice_number, i.kind,
          COALESCE(f.name,c.name,'') AS party_name
        FROM payments p JOIN invoices i ON i.id=p.invoice_id
        LEFT JOIN factories f ON f.id=i.factory_id LEFT JOIN customers c ON c.id=i.customer_id
        ORDER BY p.paid_at DESC, p.id DESC LIMIT 500`);
      const t = await q(`SELECT COALESCE(sum(CASE WHEN direction='in' THEN amount_cents END),0)::bigint AS in_cents,
          COALESCE(sum(CASE WHEN direction='out' THEN amount_cents END),0)::bigint AS out_cents FROM payments`);
      result = { rows, totals: { in_cents: t[0].in_cents, out_cents: t[0].out_cents, net_cents: Number(t[0].in_cents) - Number(t[0].out_cents) } };
    } else if (a === 'payments' && method === 'DELETE') {
      const pr = await q('SELECT id, amount_cents FROM payments WHERE id = $1', [b1]);
      if (!pr.length) return err('الدفعة غير موجودة', 404);
      await q('DELETE FROM payments WHERE id = $1', [b1]);
      result = { ok: true };
    } else if (a === 'payments' && method === 'POST') {
      const body = await request.json();
      const invoiceId = body.purchase_id || body.sale_id || body.invoice_id;
      const inv = await q('SELECT id, kind FROM invoices WHERE id = $1', [invoiceId]);
      if (!inv.length) return err('الفاتورة غير موجودة', 404);
      await q(`INSERT INTO payments (invoice_id, direction, amount_cents, method, note, paid_at)
               VALUES ($1,$2,$3,$4,$5,$6)`,
        [invoiceId, inv[0].kind === 'sale' ? 'in' : 'out', Number(body.amount_cents) || 0,
         body.method || 'cash', body.note || null, body.paid_at || new Date().toISOString()]);
      result = { invoice: await invoiceWithItems(q, invoiceId) };
    } else if (a === 'expenses' && method === 'GET') {
      const rows = await q('SELECT id, category, description, amount_cents, method, spent_at FROM expenses ORDER BY spent_at DESC, id DESC LIMIT 500');
      const tot = await q('SELECT COALESCE(sum(amount_cents),0)::bigint AS total_cents FROM expenses');
      const byCat = await q('SELECT category, COALESCE(sum(amount_cents),0)::bigint AS cents FROM expenses GROUP BY category ORDER BY cents DESC');
      result = { rows, total_cents: tot[0].total_cents, by_category: byCat, categories: ['إيجار','مرتبات','كهرباء','نقل','صيانة','أخرى'] };
    } else if (a === 'expenses' && method === 'POST') {
      const b = await request.json();
      const rows = await q(`INSERT INTO expenses (category, description, amount_cents, method, spent_at)
        VALUES ($1,$2,$3,$4,$5) RETURNING *`,
        [b.category || 'أخرى', b.description || null, Number(b.amount_cents) || 0, b.method || 'cash', b.spent_at || new Date().toISOString()]);
      result = rows[0];
    } else if (a === 'expenses' && method === 'DELETE') {
      await q('DELETE FROM expenses WHERE id = $1', [b1]); result = { ok: true };
    } else return err('مسار غير معروف: ' + path, 404);

    if (method !== 'GET') await bump(env, schema);
    else if (key) await env.SHATER_KV.put(key, JSON.stringify(result), { expirationTtl: CACHE_TTL });
    return json(result);
  } catch (e) {
    const msg = String((e && e.message) || e);
    const status = /over-payment|not found|مطلوب|من غير|غير موجودة/.test(msg) ? 400 : 500;
    return json({ error: msg }, status);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try { await guestResetIfDue(env); } catch (e) {}
      return handleApi(request, env);
    }
    // Android packages must download as files, not render as text in the browser
    if (/\.apk$/i.test(url.pathname)) {
      const res = await env.ASSETS.fetch(request);
      const headers = new Headers(res.headers);
      headers.set('content-type', 'application/vnd.android.package-archive');
      headers.set('content-disposition', 'attachment; filename="' + url.pathname.split('/').pop() + '"');
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
    }
    return env.ASSETS.fetch(request);
  }
};
