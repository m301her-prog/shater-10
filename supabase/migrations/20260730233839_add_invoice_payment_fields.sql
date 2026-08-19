/*
# Add payment & customer fields to invoices

1. Modified Tables
- `invoices`
  - `customer_name` (text, nullable): اسم العميل أو المورد للفاتورة
  - `paid_amount` (numeric, default 0): المبلغ المدفوع
  - `previous_balance` (numeric, default 0): الرصيد السابق للعميل/المورد
  - `notes` (text, nullable): ملاحظات اختيارية
2. Security
- No new tables. Existing RLS policies on `invoices` already allow anon+authenticated CRUD.
- The new columns inherit those policies automatically (column-level RLS is not enabled).
3. Notes
- All additions are additive (ALTER TABLE ADD COLUMN) — no data loss.
- Defaults keep existing rows valid (paid_amount=0, previous_balance=0).
*/

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS customer_name TEXT,
  ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(10,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS previous_balance NUMERIC(10,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS notes TEXT;
