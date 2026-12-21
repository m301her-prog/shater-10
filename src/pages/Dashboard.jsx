import { useState } from 'react';
import Layout from '../components/Layout.jsx';
import { useApi } from '../lib/useApi.js';
import { egp, num } from '../lib/format.js';
import { Card, Stat, SectionTitle, ErrorBox, Loading, Pill, Btn } from '../components/ui.jsx';
import { RefreshCw } from 'lucide-react';

const PERIODS = [
  { key: 'all', label: 'الكل' },
  { key: 'month', label: 'الشهر' },
  { key: 'quarter', label: 'الربع' },
  { key: 'half', label: 'نصف سنة' },
  { key: 'year', label: 'السنة' },
];

export default function Dashboard({ go }) {
  const [period, setPeriod] = useState('all');
  const { data, loading, error, refresh } = useApi('/dashboard', { query: { period } });

  return (
    <Layout
      title="لوحة التحكم"
      onHome={() => go('')}
      actions={
        <div className="flex items-center justify-between gap-2">
          <div className="flex gap-1 overflow-x-auto">
            {PERIODS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => setPeriod(p.key)}
                className={
                  'whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold transition ' +
                  (period === p.key ? 'bg-indigo-600 text-white' : 'bg-slate-50 text-slate-500 hover:bg-slate-100')
                }
              >
                {p.label}
              </button>
            ))}
          </div>
          <Btn variant="ghost" className="px-3 py-1.5 text-xs" onClick={refresh}>
            <RefreshCw size={14} /> تحديث
          </Btn>
        </div>
      }
    >
      <SectionTitle title="نظرة عامة" subtitle="أرقام المتجر في الفترة المختارة" />
      <ErrorBox message={error} onRetry={refresh} />
      {loading && !data ? (
        <Loading />
      ) : data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="المبيعات" value={egp(data.sales_cents)} hint={`${num(data.sales_count)} فاتورة`} tone="green" />
            <Stat label="المشتريات" value={egp(data.purchases_cents)} hint={`${num(data.purchases_count)} فاتورة`} tone="red" />
            <Stat label="الربح" value={egp(data.profit_cents)} hint="مبيعات − تكلفة − مصاريف" tone={Number(data.profit_cents) >= 0 ? 'green' : 'red'} />
            <Stat label="المصاريف" value={egp(data.expenses_cents)} />
            <Stat label="مستحق لدى العملاء" value={egp(data.receivables_cents)} tone="indigo" />
            <Stat label="مستحق للمصانع" value={egp(data.payables_cents)} tone="red" />
            <Stat label="رصيد الخزنة" value={egp(data.cash_balance_cents)} />
            <Stat label="قيمة المخزون" value={egp(data.inventory_cents)} hint={`${num(data.inventory_items)} صنف`} />
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <Card>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-slate-900">أكبر أرصدة العملاء</h3>
                <Pill tone="indigo">{egp(data.receivables_cents)}</Pill>
              </div>
              <ul className="divide-y divide-slate-100 text-sm">
                {(data.debtors || []).length === 0 ? (
                  <li className="py-6 text-center text-xs text-slate-400">مفيش أرصدة</li>
                ) : (
                  data.debtors.map((d) => (
                    <li key={d.id} className="flex items-center justify-between py-2">
                      <span className="truncate text-slate-700">{d.name}</span>
                      <span className="font-bold text-slate-900">{egp(d.balance_cents)}</span>
                    </li>
                  ))
                )}
              </ul>
            </Card>
            <Card>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-slate-900">أكبر أرصدة المصانع</h3>
                <Pill tone="red">{egp(data.payables_cents)}</Pill>
              </div>
              <ul className="divide-y divide-slate-100 text-sm">
                {(data.creditors || []).length === 0 ? (
                  <li className="py-6 text-center text-xs text-slate-400">مفيش أرصدة</li>
                ) : (
                  data.creditors.map((d) => (
                    <li key={d.id} className="flex items-center justify-between py-2">
                      <span className="truncate text-slate-700">{d.name}</span>
                      <span className="font-bold text-slate-900">{egp(d.balance_cents)}</span>
                    </li>
                  ))
                )}
              </ul>
            </Card>
          </div>

          <Card className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-slate-500">صافي المركز المالي</p>
              <p className="text-lg font-extrabold text-slate-900">{egp(data.net_position_cents)}</p>
            </div>
            <div className="flex gap-2">
              <Btn variant="soft" onClick={() => go('sales')}>فاتورة بيع</Btn>
              <Btn variant="ghost" onClick={() => go('purchases')}>فاتورة شراء</Btn>
            </div>
          </Card>
        </div>
      ) : null}
    </Layout>
  );
}
