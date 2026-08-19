/*
# Update create_invoice_with_items RPC to accept payment & customer fields

1. Modified Functions
- `create_invoice_with_items` — now accepts p_customer_name, p_paid_amount,
  p_previous_balance, p_notes and writes them into the new invoice columns.
  The signature is extended; existing callers that omit the new params still work
  because the function defaults them to NULL/0.
2. Security
- SECURITY DEFINER, unchanged. Still bypasses RLS for the atomic insert.
3. Notes
- DROP + CREATE to replace the function cleanly (CREATE OR REPLACE can't change
  the parameter list reliably).
*/

DROP FUNCTION IF EXISTS public.create_invoice_with_items(TEXT, NUMERIC, UUID, JSON);

CREATE OR REPLACE FUNCTION public.create_invoice_with_items(
  p_type TEXT,
  p_total_amount NUMERIC,
  p_created_by UUID,
  p_items JSON,
  p_customer_name TEXT DEFAULT NULL,
  p_paid_amount NUMERIC DEFAULT 0,
  p_previous_balance NUMERIC DEFAULT 0,
  p_notes TEXT DEFAULT NULL
)
RETURNS TABLE (
  id UUID, invoice_number VARCHAR, type VARCHAR, total_amount NUMERIC,
  created_by UUID, created_at TIMESTAMPTZ,
  customer_name TEXT, paid_amount NUMERIC, previous_balance NUMERIC, notes TEXT
)
LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  new_inv_id UUID;
  item JSON;
BEGIN
  INSERT INTO public.invoices (type, total_amount, created_by, customer_name, paid_amount, previous_balance, notes)
  VALUES (p_type, p_total_amount, p_created_by, p_customer_name, p_paid_amount, p_previous_balance, p_notes)
  RETURNING id INTO new_inv_id;

  FOR item IN SELECT * FROM jsonb_array_elements(p_items::jsonb)
  LOOP
    INSERT INTO public.invoice_items (invoice_id, product_id, quantity, unit_price, subtotal)
    VALUES (
      new_inv_id,
      (item->>'product_id')::UUID,
      (item->>'quantity')::INT,
      (item->>'unit_price')::NUMERIC,
      (item->>'subtotal')::NUMERIC
    );
  END LOOP;

  RETURN QUERY
    SELECT id, invoice_number, type, total_amount, created_by, created_at,
           customer_name, paid_amount, previous_balance, notes
    FROM public.invoices WHERE id = new_inv_id;
END;
$$;
