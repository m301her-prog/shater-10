import { useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { useApi } from '../lib/useApi.js';
import { egp, fromCents, num, toCents } from '../lib/format.js';
import { Btn, Card, Field, Input, Select, Table, ErrorBox, Pill, Loading } from './ui.jsx';
import { Plus, Trash2, Check } from 'lucide-react';

const METHODS = [
  { key: 'cash', label: 'كاش' },
  { key: 'wallet', label: 'محفظة' },
  { key: 'bank', label: 'تحويل بنكي' },
];

export default function InvoiceEditor({ kind, onOpenInvoice }) {
  const isSale = kind === 'sale';
  const parties = useApi(isSale ? '/customers' : '/factories');
  const variants = useApi('/variants');

  const [partyId, setPartyId] = useState('');
  const [items, setItems] = useState([]);
  const [pick, setPick] = useState('');
  const [discount, setDiscount] = useState('0');
  const [tax, setTax] = useState('0');
  const [paid, setPaid] = useState('');
  const [method, setMethod] = useState('cash');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);

  const list = variants.data || [];
  const partyList = parties.data || [];

  const subtotal = useMemo(
    () => items.reduce((a, it) => a + Math.round(Number(it.qty || 0) * Number(it.unit_price_cents || 0)), 0),
    [items]
  );
  const total = subtotal - toCents(discount) + toCents(tax);
  const paidCents = paid === '' ? total : toCents(paid);
  const remaining = total - paidCents;

  const addItem = () => {
    const v = list.find((x) => String(x.id) === String(pick));
    if (!v) return;
    const exists = items.find((it) => String(it.variant_id) === String(v.id));
    if (exists) {
      setItems((prev) =>
        prev.map((it) =>
          String(it.variant_id) === String(v.id) ? { ...it, qty: Number(it.qty) + 1 } : it
        )
      );
      setPick('');
      return;
    }
    setItems((prev) => [
      ...prev,
      {
        variant_id: v.id,
        product_name: v.name,
        qty: 1,
        unit_price_cents: isSale ? Number(v.selling_price_cents) : Number(v.cost_price_cents),
        unit_cost_cents: Number(v.cost_price_cents),
        available: Number(v.quantity),
      },
    ]);
    setPick('');
  };

  const updateItem = (id, patch) =>
    setItems((prev) => prev.map((it) => (String(it.variant_id) === String(id) ? { ...it, ...patch } : it)));

  const removeItem = (id) => setItems((prev) => prev.filter((it) => String(it.variant_id) !== String(id)));

  const reset = () => {
    setItems([]);
    setDiscount('0');
    setTax('0');
    setPaid('');
    setNotes('');
    setPick('');
  };

  const submit = async () => {
    setError('');
    if (!items.length) {
      setError('ضيف صنف واحد على الأقل');
      return;
    }
    setSaving(true);
    try {
      const body = {
        discount_cents: toCents(discount),
        tax_cents: toCents(tax),
        method,
        notes: notes || null,
        paid_cents: paidCents,
        items: items.map((it) => ({
          variant_id: it.variant_id,
          product_name: it.product_name,
          qty: Number(it.qty),
          unit_price_cents: Number(it.unit_price_cents),
          unit_cost_cents: Number(it.unit_cost_cents),
        })),
      };
      if (isSale) body.customer_id = partyId || null;
      else body.factory_id = partyId || null;
      const res = await api(isSale ? '/sales' : '/purchases', { method: 'POST', body });
      setDone(res.invoice);
      reset();
      variants.refresh();
    } catch (e) {
      setError(e.message || 'تعذّر حفظ الفاتورة');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <ErrorBox message={error} />
      {done ? (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-emerald-100 bg-emerald-50/60">
          <div className="flex items-center gap-2 text-sm font-bold text-emerald-700">
            <Check size={18} /> اتحفظت فاتورة {done.invoice_number} — الإجمالي {egp(done.total_cents)}
          </div>
          <div className="flex gap-2">
            <Btn variant="ghost" onClick={() => onOpenInvoice?.(done.id)}>عرض الفاتورة</Btn>
            <Btn variant="soft" onClick={() => setDone(null)}>فاتورة جديدة</Btn>
          </div>
        </Card>
      ) : null}

      <Card>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={isSale ? 'العميل' : 'المصنع'}>
            <Select value={partyId} onChange={(e) => setPartyId(e.target.value)}>
              <option value="">— بدون —</option>
              {partyList.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="إضافة صنف" hint={isSale ? 'الكمية المتاحة بتظهر جنب الصنف' : 'سعر التكلفة بيتحط تلقائي'}>
            <div className="flex gap-2">
              <Select value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">— اختر صنف —</option>
                {list.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                    {isSale ? ` (متاح ${num(v.quantity)})` : ''}
                  </option>
                ))}
              </Select>
              <Btn onClick={addItem} className="shrink-0 px-3">
                <Plus size={16} />
              </Btn>
            </div>
          </Field>
        </div>

        <div className="mt-4">
          {variants.loading || parties.loading ? (
            <Loading label="جاري تحميل الأصناف..." />
          ) : (
            <Table head={['الصنف', 'الكمية', 'السعر', 'الإجمالي', '']} empty="لسه مفيش أصناف في الفاتورة">
              {items.map((it) => (
                <tr key={it.variant_id} className="border-b border-slate-50 last:border-0">
                  <td className="px-2 py-2">
                    <div className="font-bold text-slate-800">{it.product_name}</div>
                    {isSale ? (
                      <div className="text-[11px] text-slate-400">متاح: {num(it.available)}</div>
                    ) : null}
                  </td>
                  <td className="px-2 py-2">
                    <Input
                      type="number"
                      min="0"
                      step="1"
                      value={it.qty}
                      onChange={(e) => updateItem(it.variant_id, { qty: e.target.value })}
                      className="w-20 px-2 py-1.5 text-center"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={fromCents(it.unit_price_cents)}
                      onChange={(e) => updateItem(it.variant_id, { unit_price_cents: toCents(e.target.value) })}
                      className="w-24 px-2 py-1.5 text-center"
                    />
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 font-bold text-slate-900">
                    {egp(Number(it.qty || 0) * Number(it.unit_price_cents || 0))}
                  </td>
                  <td className="px-2 py-2">
                    <button
                      type="button"
                      onClick={() => removeItem(it.variant_id)}
                      className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-50"
                      aria-label="حذف"
                    >
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="خصم (ج.م)">
              <Input type="number" min="0" step="0.01" value={discount} onChange={(e) => setDiscount(e.target.value)} />
            </Field>
            <Field label="ضريبة (ج.م)">
              <Input type="number" min="0" step="0.01" value={tax} onChange={(e) => setTax(e.target.value)} />
            </Field>
            <Field label="المدفوع (ج.م)" hint="سيبه فاضي = مدفوع بالكامل">
              <Input type="number" min="0" step="0.01" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder={fromCents(total)} />
            </Field>
            <Field label="طريقة الدفع">
              <Select value={method} onChange={(e) => setMethod(e.target.value)}>
                {METHODS.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="ملاحظات" className="mt-3">
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="أي ملاحظات على الفاتورة" />
          </Field>
        </Card>

        <Card className="flex flex-col justify-between gap-3 bg-slate-50/60">
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between text-slate-500">
              <span>الإجمالي الفرعي</span>
              <span className="font-bold text-slate-800">{egp(subtotal)}</span>
            </div>
            <div className="flex justify-between text-slate-500">
              <span>الإجمالي</span>
              <span className="font-extrabold text-slate-900">{egp(total)}</span>
            </div>
            <div className="flex justify-between text-slate-500">
              <span>المدفوع</span>
              <span className="font-bold text-emerald-600">{egp(paidCents)}</span>
            </div>
            <div className="flex justify-between text-slate-500">
              <span>المتبقي</span>
              <span className="font-bold text-rose-600">{egp(remaining)}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Btn onClick={submit} disabled={saving || !items.length} className="flex-1">
              {saving ? 'جاري الحفظ...' : isSale ? 'حفظ فاتورة البيع' : 'حفظ فاتورة الشراء'}
            </Btn>
            {items.length ? (
              <Btn variant="ghost" onClick={reset}>
                تفريغ
              </Btn>
            ) : null}
          </div>
          {remaining > 0 ? <Pill tone="red">فيه متبقي {egp(remaining)}</Pill> : <Pill tone="green">مدفوعة بالكامل</Pill>}
        </Card>
      </div>
    </div>
  );
}
