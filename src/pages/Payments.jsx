import { useState } from 'react';
import Layout from '../components/Layout.jsx';
import { useApi } from '../lib/useApi.js';
import { api } from '../lib/api.js';
import { egp, dateTimeAr, fromCents, toCents } from '../lib/format.js';
import { Btn, Card, Field, Input, Modal, SectionTitle, Select, Table, ErrorBox, Loading, Stat, Pill } from '../components/ui.jsx';
import { Plus } from 'lucide-react';

export default function Payments({ go }) {
  const { data, loading, error, refresh } = useApi('/payments');
  const treasury = useApi('/treasury');
  const [open, setOpen] = useState(false);
  const [invoiceId, setInvoiceId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('cash');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const rows = data?.rows || [];
  const totals = data?.totals || {};
  const openInvoices = (treasury.data?.rows || []).filter((r) => Number(r.remaining_cents) > 0);

  const save = async () => {
    setErr('');
    if (!invoiceId) {
      setErr('اختر الفاتورة');
      return;
    }
    if (!toCents(amount)) {
      setErr('اكتب مبلغ صحيح');
      return;
    }
    setBusy(true);
    try {
      await api('/payments', {
        method: 'POST',
        body: { invoice_id: invoiceId, amount_cents: toCents(amount), method, note: note || null },
      });
      setOpen(false);
      setInvoiceId('');
      setAmount('');
      setNote('');
      refresh();
      treasury.refresh();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Layout
      title="الدفعات"
      onHome={() => go('')}
      actions={
        <Btn className="px-3 py-1.5 text-xs" onClick={() => setOpen(true)}>
          <Plus size={14} /> تسجيل دفعة
        </Btn>
      }
    >
      <SectionTitle title="الدفعات" subtitle="تسجيل دفعة وتحويل على فاتورة" />
      <ErrorBox message={error || err} onRetry={refresh} />
      <div className="mb-4 grid grid-cols-3 gap-3">
        <Stat label="داخل" value={egp(totals.in_cents)} tone="green" />
        <Stat label="خارج" value={egp(totals.out_cents)} tone="red" />
        <Stat label="الصافي" value={egp(totals.net_cents)} tone="indigo" />
      </div>
      <Card>
        {loading && !data ? (
          <Loading />
        ) : (
          <Table head={['التاريخ', 'الفاتورة', 'النوع', 'الطرف', 'المبلغ', 'الطريقة', 'ملاحظة']} empty="مفيش دفعات لسه">
            {rows.map((p) => (
              <tr key={p.id} className="border-b border-slate-50 last:border-0">
                <td className="whitespace-nowrap px-2 py-2 text-xs text-slate-400">{dateTimeAr(p.paid_at)}</td>
                <td className="whitespace-nowrap px-2 py-2">
                  <button type="button" onClick={() => go('invoice/' + p.invoice_id)} className="font-bold text-indigo-600 hover:underline">
                    {p.invoice_number}
                  </button>
                </td>
                <td className="px-2 py-2">
                  <Pill tone={p.direction === 'in' ? 'green' : 'red'}>{p.direction === 'in' ? 'داخل' : 'خارج'}</Pill>
                </td>
                <td className="px-2 py-2 text-slate-600">{p.party_name || '—'}</td>
                <td className="whitespace-nowrap px-2 py-2 font-bold text-slate-900">{egp(p.amount_cents)}</td>
                <td className="px-2 py-2 text-slate-500">{p.method === 'cash' ? 'كاش' : p.method === 'wallet' ? 'محفظة' : 'بنكي'}</td>
                <td className="px-2 py-2 text-xs text-slate-400">{p.note || '—'}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      <Modal
        open={open}
        title="تسجيل دفعة"
        onClose={() => setOpen(false)}
        footer={
          <>
            <Btn variant="ghost" onClick={() => setOpen(false)}>إلغاء</Btn>
            <Btn onClick={save} disabled={busy}>{busy ? 'جاري الحفظ...' : 'حفظ الدفعة'}</Btn>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="الفاتورة" className="sm:col-span-2">
            <Select
              value={invoiceId}
              onChange={(e) => {
                setInvoiceId(e.target.value);
                const inv = openInvoices.find((r) => String(r.id) === e.target.value);
                if (inv) setAmount(fromCents(inv.remaining_cents));
              }}
            >
              <option value="">— اختر فاتورة عليها متبقي —</option>
              {openInvoices.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.invoice_number} — {r.party_name || 'بدون طرف'} — متبقي {fromCents(r.remaining_cents)} ج.م
                </option>
              ))}
            </Select>
          </Field>
          <Field label="المبلغ (ج.م)">
            <Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field label="طريقة الدفع">
            <Select value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="cash">كاش</option>
              <option value="wallet">محفظة</option>
              <option value="bank">تحويل بنكي</option>
            </Select>
          </Field>
          <Field label="ملاحظة" className="sm:col-span-2">
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="اختياري" />
          </Field>
        </div>
      </Modal>
    </Layout>
  );
}
