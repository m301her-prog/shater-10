import { useState } from 'react';
import Layout from '../components/Layout.jsx';
import { useApi } from '../lib/useApi.js';
import { egp, dateTimeAr, monthStartISO } from '../lib/format.js';
import { Card, Field, Input, SectionTitle, Table, ErrorBox, Loading, Stat, Pill } from '../components/ui.jsx';

export default function Cashflow({ go }) {
  const [from, setFrom] = useState(monthStartISO());
  const { data, loading, error, refresh } = useApi('/cashflow', { query: { from: from ? new Date(from).toISOString() : '' } });

  const totals = data?.totals || {};
  return (
    <Layout title="الكاش فلو" onHome={() => go('')}>
      <SectionTitle title="الكاش فلو" subtitle="الداخل والخارج ورصيد الخزنة" />
      <ErrorBox message={error} onRetry={refresh} />
      <Card className="mb-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="من تاريخ">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <div className="sm:col-span-2 grid grid-cols-2 gap-3">
            <Stat label="رصيد أول المدة" value={egp(data?.opening_cents)} />
            <Stat label="رصيد آخر المدة" value={egp(data?.closing_cents)} tone="indigo" />
          </div>
        </div>
      </Card>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="الداخل" value={egp(totals.in_cents)} tone="green" />
        <Stat label="الخارج" value={egp(totals.out_cents)} tone="red" />
        <Stat label="المصاريف" value={egp(totals.expenses_cents)} tone="red" />
        <Stat label="الصافي" value={egp(totals.net_cents)} tone="indigo" />
      </div>
      <Card>
        {loading && !data ? (
          <Loading />
        ) : (
          <Table head={['التاريخ', 'النوع', 'الفاتورة', 'الطرف', 'المبلغ', 'الرصيد', 'ملاحظة']} empty="مفيش حركة في الفترة دي">
            {(data?.rows || []).map((r, i) => (
              <tr key={i} className="border-b border-slate-50 last:border-0">
                <td className="whitespace-nowrap px-2 py-2 text-xs text-slate-400">{dateTimeAr(r.at)}</td>
                <td className="px-2 py-2">
                  <Pill tone={r.kind === 'sale' ? 'green' : r.kind === 'purchase' ? 'red' : 'slate'}>
                    {r.kind === 'sale' ? 'بيع' : r.kind === 'purchase' ? 'شراء' : 'مصروف'}
                  </Pill>
                </td>
                <td className="px-2 py-2 text-slate-600">{r.invoice_number || '—'}</td>
                <td className="px-2 py-2 text-slate-600">{r.party_name || '—'}</td>
                <td className={'whitespace-nowrap px-2 py-2 font-bold ' + (r.amount_cents >= 0 ? 'text-emerald-600' : 'text-rose-600')}>
                  {egp(r.amount_cents)}
                </td>
                <td className="whitespace-nowrap px-2 py-2 font-bold text-slate-900">{egp(r.balance_cents)}</td>
                <td className="px-2 py-2 text-xs text-slate-400">{r.note || '—'}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </Layout>
  );
}
