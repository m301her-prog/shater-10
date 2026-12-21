import { useState } from 'react';
import Layout from '../components/Layout.jsx';
import { useApi } from '../lib/useApi.js';
import { api } from '../lib/api.js';
import { egp, dateAr, fromCents, toCents, todayISO } from '../lib/format.js';
import { Btn, Card, Field, Input, Modal, SectionTitle, Select, Table, ErrorBox, Loading, Stat } from '../components/ui.jsx';
import { Plus, Trash2 } from 'lucide-react';

export default function Expenses({ go }) {
  const { data, loading, error, refresh } = useApi('/expenses');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ category: 'أخرى', description: '', amount_cents: 0, method: 'cash', spent_at: todayISO() });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const rows = data?.rows || [];
  const categories = data?.categories || ['إيجار', 'مرتبات', 'كهرباء', 'نقل', 'صيانة', 'أخرى'];
  const byCat = data?.by_category || [];

  const save = async () => {
    setErr('');
    if (!toCents(fromCents(form.amount_cents))) {
      setErr('اكتب مبلغ صحيح');
      return;
    }
    setBusy(true);
    try {
      await api('/expenses', {
        method: 'POST',
        body: {
          category: form.category,
          description: form.description || null,
          amount_cents: form.amount_cents,
          method: form.method,
          spent_at: new Date(form.spent_at).toISOString(),
        },
      });
      setOpen(false);
      setForm({ category: 'أخرى', description: '', amount_cents: 0, method: 'cash', spent_at: todayISO() });
      refresh();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (r) => {
    if (!window.confirm('حذف المصروف؟')) return;
    try {
      await api('/expenses/' + r.id, { method: 'DELETE' });
      refresh();
    } catch (e) {
      setErr(e.message);
    }
  };

  return (
    <Layout
      title="المصاريف"
      onHome={() => go('')}
      actions={
        <Btn className="px-3 py-1.5 text-xs" onClick={() => setOpen(true)}>
          <Plus size={14} /> مصروف جديد
        </Btn>
      }
    >
      <SectionTitle title="المصاريف" subtitle="إيجار ومرتبات ومصاريف التشغيل" />
      <ErrorBox message={error || err} onRetry={refresh} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="إجمالي المصاريف" value={egp(data?.total_cents)} tone="red" />
        {byCat.slice(0, 3).map((c) => (
          <Stat key={c.category} label={c.category} value={egp(c.cents)} />
        ))}
      </div>
      <Card>
        {loading && !data ? (
          <Loading />
        ) : (
          <Table head={['التاريخ', 'التصنيف', 'الوصف', 'المبلغ', 'الطريقة', '']} empty="مفيش مصاريف لسه">
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-slate-50 last:border-0">
                <td className="whitespace-nowrap px-2 py-2 text-xs text-slate-400">{dateAr(r.spent_at)}</td>
                <td className="px-2 py-2 font-bold text-slate-700">{r.category}</td>
                <td className="px-2 py-2 text-slate-500">{r.description || '—'}</td>
                <td className="whitespace-nowrap px-2 py-2 font-bold text-rose-600">{egp(r.amount_cents)}</td>
                <td className="px-2 py-2 text-slate-500">{r.method === 'cash' ? 'كاش' : r.method === 'wallet' ? 'محفظة' : 'بنكي'}</td>
                <td className="px-2 py-2">
                  <div className="flex justify-end">
                    <button type="button" onClick={() => remove(r)} className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-50" title="حذف">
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
        open={open}
        title="مصروف جديد"
        onClose={() => setOpen(false)}
        footer={
          <>
            <Btn variant="ghost" onClick={() => setOpen(false)}>إلغاء</Btn>
            <Btn onClick={save} disabled={busy}>{busy ? 'جاري الحفظ...' : 'حفظ'}</Btn>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="التصنيف">
            <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="المبلغ (ج.م)">
            <Input type="number" step="0.01" value={fromCents(form.amount_cents)} onChange={(e) => setForm({ ...form, amount_cents: toCents(e.target.value) })} />
          </Field>
          <Field label="الوصف" className="sm:col-span-2">
            <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </Field>
          <Field label="التاريخ">
            <Input type="date" value={form.spent_at} onChange={(e) => setForm({ ...form, spent_at: e.target.value })} />
          </Field>
          <Field label="طريقة الدفع">
            <Select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
              <option value="cash">كاش</option>
              <option value="wallet">محفظة</option>
              <option value="bank">تحويل بنكي</option>
            </Select>
          </Field>
        </div>
      </Modal>
    </Layout>
  );
}
