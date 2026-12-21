-- Shater API schema (per-user). Replace :schema with the user's schema name.
CREATE SCHEMA IF NOT EXISTS :schema;
SET search_path TO :schema;

CREATE TABLE IF NOT EXISTS factories (
  id bigserial PRIMARY KEY,
  name text NOT NULL,
  phone text,
  address text,
  notes text,
  opening_balance_cents bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS customers (
  id bigserial PRIMARY KEY,
  name text NOT NULL,
  phone text,
  address text,
  notes text,
  opening_balance_cents bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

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

CREATE TABLE IF NOT EXISTS variant_stock (
  variant_id bigint PRIMARY KEY REFERENCES variants(id) ON DELETE CASCADE,
  qty numeric(14,3) NOT NULL DEFAULT 0
);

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
CREATE INDEX IF NOT EXISTS stock_moves_variant_idx ON stock_moves (variant_id);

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
  issued_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS invoices_kind_idx ON invoices (kind, issued_at DESC);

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
CREATE INDEX IF NOT EXISTS invoice_items_invoice_idx ON invoice_items (invoice_id);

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
CREATE INDEX IF NOT EXISTS payments_invoice_idx ON payments (invoice_id);

CREATE TABLE IF NOT EXISTS expenses (
  id bigserial PRIMARY KEY,
  category text NOT NULL DEFAULT 'أخرى',
  description text,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  method text NOT NULL DEFAULT 'cash',
  spent_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- triggers
CREATE OR REPLACE FUNCTION sh_touch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

CREATE OR REPLACE FUNCTION sh_item_before() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.line_total_cents := round(NEW.qty * COALESCE(NULLIF(NEW.unit_price_cents,0), NEW.unit_cost_cents))::bigint;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION sh_item_after() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_kind text; v_inv bigint;
BEGIN
  v_kind := COALESCE(NEW.kind, OLD.kind);
  v_inv := COALESCE(NEW.invoice_id, OLD.invoice_id);

  IF TG_OP IN ('INSERT','UPDATE') THEN
    INSERT INTO stock_moves(variant_id, qty_delta, unit_cost_cents, ref_type, ref_id)
    VALUES (NEW.variant_id,
            CASE WHEN v_kind = 'purchase' THEN NEW.qty ELSE -NEW.qty END,
            NEW.unit_cost_cents, v_kind, v_inv);
  END IF;
  IF TG_OP IN ('UPDATE','DELETE') THEN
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

CREATE OR REPLACE FUNCTION sh_stock_after() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO variant_stock(variant_id, qty) VALUES (NEW.variant_id, NEW.qty_delta)
  ON CONFLICT (variant_id) DO UPDATE SET qty = variant_stock.qty + EXCLUDED.qty;
  RETURN NULL;
END $$;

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

DROP TRIGGER IF EXISTS trg_factories_touch ON factories;
CREATE TRIGGER trg_factories_touch BEFORE UPDATE ON factories FOR EACH ROW EXECUTE FUNCTION sh_touch();
DROP TRIGGER IF EXISTS trg_customers_touch ON customers;
CREATE TRIGGER trg_customers_touch BEFORE UPDATE ON customers FOR EACH ROW EXECUTE FUNCTION sh_touch();
DROP TRIGGER IF EXISTS trg_variants_touch ON variants;
CREATE TRIGGER trg_variants_touch BEFORE UPDATE ON variants FOR EACH ROW EXECUTE FUNCTION sh_touch();
DROP TRIGGER IF EXISTS trg_invoices_touch ON invoices;
CREATE TRIGGER trg_invoices_touch BEFORE UPDATE ON invoices FOR EACH ROW EXECUTE FUNCTION sh_touch();
DROP TRIGGER IF EXISTS trg_items_before ON invoice_items;
CREATE TRIGGER trg_items_before BEFORE INSERT OR UPDATE ON invoice_items FOR EACH ROW EXECUTE FUNCTION sh_item_before();
DROP TRIGGER IF EXISTS trg_items_after ON invoice_items;
CREATE TRIGGER trg_items_after AFTER INSERT OR UPDATE OR DELETE ON invoice_items FOR EACH ROW EXECUTE FUNCTION sh_item_after();
DROP TRIGGER IF EXISTS trg_stock_after ON stock_moves;
CREATE TRIGGER trg_stock_after AFTER INSERT ON stock_moves FOR EACH ROW EXECUTE FUNCTION sh_stock_after();
DROP TRIGGER IF EXISTS trg_payment_guard ON payments;
CREATE TRIGGER trg_payment_guard BEFORE INSERT OR UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION sh_payment_guard();

CREATE OR REPLACE VIEW invoice_balances AS
SELECT i.id, i.kind, i.invoice_number, i.total_cents,
       COALESCE((SELECT sum(p.amount_cents) FROM payments p WHERE p.invoice_id = i.id),0) AS paid_cents,
       i.total_cents - COALESCE((SELECT sum(p.amount_cents) FROM payments p WHERE p.invoice_id = i.id),0) AS remaining_cents
  FROM invoices i;
