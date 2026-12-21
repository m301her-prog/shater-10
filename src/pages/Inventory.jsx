import { useState } from 'react';
import Layout from '../components/Layout.jsx';
import { useApi } from '../lib/useApi.js';
import { api } from '../lib/api.js';
import { egp, num, fromCents, toCents } from '../lib/format.js';
import { Btn, Card, Field, Input, Modal, SectionTitle, Select, Table, ErrorBox, Loading, Pill, Stat } from '../components/ui.jsx';
import { Plus, Trash2, PackagePlus } from 'lucide-react';

const emptyForm = { name: '', sku: '', category: 'عام', spec: '', cost_price_cents: 0, selling_price_cents: 0, low_stock_threshold: 5 };

export default function Inventory({ go }) {
  const { data, loading, error, refresh } = useApi('/variants');
  const [openNew, setOpenNew] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [adjust, setAdjust] = useState(null);
  const [adjQty, setAdjQty] = useState('1');
  const [adjCost, setAdjCost] = useState('0');
  const [adjNote, setAdjNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');

  const rows = (data || []).filter((v) => !q || (v.name + ' ' + (v.sku || '') + ' ' + (v.category || '')).includes(q));
  const stockValue = (data || []).reduce((a, v) => a + Number(v.quantity || 0) * Number(v.cost_price_cents || 0), 0);
  const lowCount = (data || []).filter((v) => Number(v.quantity) <= Number(v.low_stock_threshold)).length;

  const save = async () => {
    setErr('');
    if (!form.name.trim()) {
      setErr('اسم الصنف مطلوب');
      return;
    }
    setBusy(true);
    try {
      await api('/variants', { method: 'POST', body: { ...form } });
      setOpenNew(false);
      setForm(emptyForm);
      refresh();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const saveAdjust = async () => {
    setErr('');
    setBusy(true);
    try {
      await api('/adjustments', {
        method: 'POST',
        body: { variant_id: adjust.id, qty: Number(adjQty), unit_cost_cents: toCents(adjCost), note: adjNote || null },
      });
      setAdjust(null);
      setAdjQty('1');
      setAdjCost('0');
      setAdjNote('');
      refresh();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (v) => {
    if (!window.confirm(`حذف الصنف «${v.name}»؟`)) return;
    try {
      await api('/variants/' + v.id, { method: 'DELETE' });
      refresh();
    } catch (e) {
      setErr(e.message);
    }
  };

  return (
    <Layout
      title="المخزن"
      onHome={() => go('')}
      actions={
        <div className="flex items-center gap-2">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث في الأصناف..." className="py-1.5 text-xs" />
          <Btn className="px-3 py-1.5 text-xs" onClick={() => setOpenNew(true)}>
            <Plus size={14} /> صنف جديد
          </Btn>
        </div>
      }
    >
      <SectionTitle title="المخزن" subtitle="إدارة الأصناف والكميات" />
      <ErrorBox message={error || err} onRetry={refresh} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="عدد الأصناف" value={num((data || []).length)} />
        <Stat label="قيمة المخزون" value={egp(stockValue)} />
        <Stat label="أصناف تحت الحد" value={num(lowCount)} tone={lowCount ? 'red' : 'green'} />
        <Stat label="إجمالي القطع" value={num((data || []).reduce((a, v) => a + Number(v.quantity || 0), 0))} />
      </div>
      <Card>
        {loading && !data ? (
          <Loading />
        ) : (
          <Table head={['الصنف', 'الكود', 'التصنيف', 'الكمية', 'التكلفة', 'سعر البيع', '']}>
            {rows.map((v) => (
              <tr key={v.id} className="border-b border-slate-50 last:border-0">
                <td className="px-2 py-2">
                  <div className="font-bold text-slate-800">{v.name}</div>
                  {v.spec ? <div className="text-[11px] text-slate-400">{v.spec}</div> : null}
                </td>
                <td className="px-2 py-2 text-slate-500">{v.sku || '—'}</td>
                <td className="px-2 py-2 text-slate-500">{v.category || 'عام'}</td>
                <td className="px-2 py-2">
                  <span className="font-bold text-slate-900">{num(v.quantity)}</span>
                  {Number(v.quantity) <= Number(v.low_stock_threshold) ? (
                    <span className="mr-2"><Pill tone="red">تحت الحد</Pill></span>
                  ) : null}
                </td>
                <td className="px-2 py-2 text-slate-500">{egp(v.cost_price_cents)}</td>
                <td className="px-2 py-2 font-bold text-slate-800">{egp(v.selling_price_cents)}</td>
                <td className="px-2 py-2">
                  <div className="flex justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAdjust(v);
                        setAdjQty('1');
                        setAdjCost(fromCents(v.cost_price_cents));
                      }}
                      className="rounded-lg p-1.5 text-indigo-500 hover:bg-indigo-50"
                      title="تعديل الكمية"
                    >
                      <PackagePlus size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(v)}
                      className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-50"
                      title="حذف"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      <Modal
        open={openNew}
        title="صنف جديد"
        onClose={() => setOpenNew(false)}
        footer={
          <>
            <Btn variant="ghost" onClick={() => setOpenNew(false)}>إلغاء</Btn>
            <Btn onClick={save} disabled={busy}>{busy ? 'جاري الحفظ...' : 'حفظ'}</Btn>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="اسم الصنف" className="sm:col-span-2">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="مثال: كيس بلاستيك ٢٥ سم" />
          </Field>
          <Field label="الكود">
            <Input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
          </Field>
          <Field label="التصنيف">
            <Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
          </Field>
          <Field label="المواصفات" className="sm:col-span-2">
            <Input value={form.spec} onChange={(e) => setForm({ ...form, spec: e.target.value })} />
          </Field>
          <Field label="سعر التكلفة (ج.م)">
            <Input type="number" step="0.01" value={fromCents(form.cost_price_cents)} onChange={(e) => setForm({ ...form, cost_price_cents: toCents(e.target.value) })} />
          </Field>
          <Field label="سعر البيع (ج.م)">
            <Input type="number" step="0.01" value={fromCents(form.selling_price_cents)} onChange={(e) => setForm({ ...form, selling_price_cents: toCents(e.target.value) })} />
          </Field>
          <Field label="حد التنبيه">
            <Input type="number" value={form.low_stock_threshold} onChange={(e) => setForm({ ...form, low_stock_threshold: Number(e.target.value) })} />
          </Field>
        </div>
      </Modal>

      <Modal
        open={Boolean(adjust)}
        title={adjust ? `تعديل كمية: ${adjust.name}` : ''}
        onClose={() => setAdjust(null)}
        footer={
          <>
            <Btn variant="ghost" onClick={() => setAdjust(null)}>إلغاء</Btn>
            <Btn onClick={saveAdjust} disabled={busy}>{busy ? 'جاري الحفظ...' : 'تطبيق'}</Btn>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="الكمية" hint="بالسالب للصرف">
            <Input type="number" value={adjQty} onChange={(e) => setAdjQty(e.target.value)} />
          </Field>
          <Field label="تكلفة الوحدة (ج.م)">
            <Input type="number" step="0.01" value={adjCost} onChange={(e) => setAdjCost(e.target.value)} />
          </Field>
          <Field label="ملاحظة">
            <Input value={adjNote} onChange={(e) => setAdjNote(e.target.value)} />
          </Field>
        </div>
        {adjust ? <p className="mt-3 text-xs text-slate-500">الكمية الحالية: {num(adjust.quantity)}</p> : null}
      </Modal>
    </Layout>
  );
}
