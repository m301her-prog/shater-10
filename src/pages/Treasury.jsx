import { useState } from 'react';
import Layout from '../components/Layout.jsx';
import { useApi } from '../lib/useApi.js';
import { api } from '../lib/api.js';
import { egp, dateAr } from '../lib/format.js';
import { Btn, Card, SectionTitle, Table, ErrorBox, Loading, Stat, Pill } from '../components/ui.jsx';
import { Trash2, Eye } from 'lucide-react';

export default function Treasury({ go }) {
  const { data, loading, error, refresh } = useApi('/treasury');
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState('all');

  const rows = (data?.rows || []).filter((r) => filter === 'all' || r.kind === filter);
  const totals = data?.totals || {};

  const remove = async (r) => {
    if (!window.confirm(`حذف الفاتورة ${r.invoice_number}؟`)) return;
    try {
      await api('/invoices/' + r.id, { method: 'DELETE' });
      refresh();
    } catch (e) {
      setErr(e.message);
    }
  };

  return (
    <Layout title="الخزنة" onHome={() => go('')}>
      <SectionTitle title="الخزنة" subtitle="المدفوع والمتبقي وكل الفواتير" />
      <ErrorBox message={error || err} onRetry={refresh} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="إجمالي المبيعات" value={egp(totals.sales_cents)} tone="green" />
        <Stat label="إجمالي المشتريات" value={egp(totals.purchases_cents)} tone="red" />
        <Stat label="المدفوع" value={egp(totals.paid_cents)} />
        <Stat label="المتبقي" value={egp(totals.remaining_cents)} tone="indigo" />
      </div>
      <Card>
        <div className="mb-3 flex gap-1">
          {[
            { k: 'all', l: 'الكل' },
            { k: 'sale', l: 'مبيعات' },
            { k: 'purchase', l: 'مشتريات' },
          ].map((f) => (
            <button
              key={f.k}
              type="button"
              onClick={() => setFilter(f.k)}
              className={
                'rounded-full px-3 py-1.5 text-xs font-bold transition ' +
                (filter === f.k ? 'bg-indigo-600 text-white' : 'bg-slate-50 text-slate-500 hover:bg-slate-100')
              }
            >
              {f.l}
            </button>
          ))}
        </div>
        {loading && !data ? (
          <Loading />
        ) : (
          <Table head={['الفاتورة', 'النوع', 'الطرف', 'الإجمالي', 'المدفوع', 'المتبقي', 'التاريخ', '']}>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-slate-50 last:border-0">
                <td className="whitespace-nowrap px-2 py-2 font-bold text-slate-800">{r.invoice_number}</td>
                <td className="px-2 py-2">
                  <Pill tone={r.kind === 'sale' ? 'green' : 'red'}>{r.kind === 'sale' ? 'بيع' : 'شراء'}</Pill>
                </td>
                <td className="px-2 py-2 text-slate-600">{r.party_name || '—'}</td>
                <td className="whitespace-nowrap px-2 py-2 font-bold text-slate-900">{egp(r.total_cents)}</td>
                <td className="whitespace-nowrap px-2 py-2 text-emerald-600">{egp(r.paid_cents)}</td>
                <td className="whitespace-nowrap px-2 py-2 text-rose-600">{egp(r.remaining_cents)}</td>
                <td className="whitespace-nowrap px-2 py-2 text-xs text-slate-400">{dateAr(r.created_at)}</td>
                <td className="px-2 py-2">
                  <div className="flex justify-end gap-1">
                    <button type="button" onClick={() => go('invoice/' + r.id)} className="rounded-lg p-1.5 text-indigo-500 hover:bg-indigo-50" title="عرض">
                      <Eye size={16} />
                    </button>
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
    </Layout>
  );
}
