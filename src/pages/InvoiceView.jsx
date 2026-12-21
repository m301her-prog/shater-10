import Layout from '../components/Layout.jsx';
import { useApi } from '../lib/useApi.js';
import { egp, dateAr, num } from '../lib/format.js';
import { Btn, Card, ErrorBox, Loading, Pill } from '../components/ui.jsx';
import { Printer, ArrowRight } from 'lucide-react';

export default function InvoiceView({ param, go }) {
  const { data, loading, error, refresh } = useApi('/invoices/' + param, { skip: !param });
  const inv = data?.invoice;

  return (
    <Layout
      title="فاتورة"
      onHome={() => go('')}
      actions={
        <div className="flex items-center justify-between">
          <Btn variant="ghost" className="px-3 py-1.5 text-xs" onClick={() => go('treasury')}>
            <ArrowRight size={14} /> رجوع للخزنة
          </Btn>
          {inv ? (
            <Btn variant="soft" className="px-3 py-1.5 text-xs" onClick={() => window.print()}>
              <Printer size={14} /> طباعة
            </Btn>
          ) : null}
        </div>
      }
    >
      <ErrorBox message={error} onRetry={refresh} />
      {loading && !inv ? (
        <Loading />
      ) : inv ? (
        <div className="space-y-4">
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">فاتورة {inv.invoice_number}</h2>
                <p className="mt-1 text-xs text-slate-400">{dateAr(inv.issued_at || inv.created_at)}</p>
              </div>
              <Pill tone={inv.kind === 'sale' ? 'green' : 'red'}>{inv.kind === 'sale' ? 'بيع' : 'شراء'}</Pill>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div>
                <p className="text-xs text-slate-400">الإجمالي</p>
                <p className="font-extrabold text-slate-900">{egp(inv.total_cents)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">المدفوع</p>
                <p className="font-bold text-emerald-600">{egp(inv.paid_cents)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">المتبقي</p>
                <p className="font-bold text-rose-600">{egp(Number(inv.total_cents) - Number(inv.paid_cents || 0))}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">الدفع</p>
                <p className="font-bold text-slate-700">{inv.method === 'cash' ? 'كاش' : inv.method === 'wallet' ? 'محفظة' : 'بنكي'}</p>
              </div>
            </div>
          </Card>

          <Card>
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="text-right text-xs text-slate-500">
                  <th className="border-b border-slate-100 px-2 py-2">الصنف</th>
                  <th className="border-b border-slate-100 px-2 py-2">الكمية</th>
                  <th className="border-b border-slate-100 px-2 py-2">السعر</th>
                  <th className="border-b border-slate-100 px-2 py-2">الإجمالي</th>
                </tr>
              </thead>
              <tbody>
                {(inv.items || []).map((it) => (
                  <tr key={it.id} className="border-b border-slate-50 last:border-0">
                    <td className="px-2 py-2 font-bold text-slate-800">{it.product_name || '—'}</td>
                    <td className="px-2 py-2 text-slate-600">{num(it.qty)}</td>
                    <td className="px-2 py-2 text-slate-600">{egp(it.unit_price_cents)}</td>
                    <td className="px-2 py-2 font-bold text-slate-900">{egp(it.line_total_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-3 flex justify-between text-xs text-slate-500">
              <span>خصم: {egp(inv.discount_cents)}</span>
              <span>ضريبة: {egp(inv.tax_cents)}</span>
            </div>
          </Card>
          {inv.notes ? (
            <Card>
              <p className="text-xs font-bold text-slate-500">ملاحظات</p>
              <p className="mt-1 text-sm text-slate-700">{inv.notes}</p>
            </Card>
          ) : null}
        </div>
      ) : null}
    </Layout>
  );
}
