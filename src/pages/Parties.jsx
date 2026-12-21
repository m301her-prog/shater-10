import { useState } from 'react';
import Layout from '../components/Layout.jsx';
import { useApi } from '../lib/useApi.js';
import { api } from '../lib/api.js';
import { egp, fromCents, toCents } from '../lib/format.js';
import { Btn, Card, Field, Input, Modal, SectionTitle, Table, ErrorBox, Loading } from '../components/ui.jsx';
import { Plus, Trash2, Phone, MapPin } from 'lucide-react';

const EMPTY = { name: '', phone: '', address: '', notes: '', opening_balance_cents: 0 };

export default function Parties({ kind, go }) {
  const isFactory = kind === 'factories';
  const path = '/' + kind;
  const { data, loading, error, refresh } = useApi(path);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');

  const rows = (data || []).filter((p) => !q || (p.name + ' ' + (p.phone || '')).includes(q));

  const save = async () => {
    setErr('');
    if (!form.name.trim()) {
      setErr('الاسم مطلوب');
      return;
    }
    setBusy(true);
    try {
      await api(path, { method: 'POST', body: { ...form } });
      setOpen(false);
      setForm(EMPTY);
      refresh();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (p) => {
    if (!window.confirm(`حذف «${p.name}»؟`)) return;
    try {
      await api(path + '/' + p.id, { method: 'DELETE' });
      refresh();
    } catch (e) {
      setErr(e.message);
    }
  };

  const title = isFactory ? 'المصانع' : 'العملاء';
  const subtitle = isFactory ? 'بيانات المصانع وأرصدتها' : 'بيانات العملاء وأرصدتهم';

  return (
    <Layout
      title={title}
      onHome={() => go('')}
      actions={
        <div className="flex items-center gap-2">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={'بحث في ' + title + '...'} className="py-1.5 text-xs" />
          <Btn className="px-3 py-1.5 text-xs" onClick={() => setOpen(true)}>
            <Plus size={14} /> {isFactory ? 'مصنع جديد' : 'عميل جديد'}
          </Btn>
        </div>
      }
    >
      <SectionTitle title={title} subtitle={subtitle} />
      <ErrorBox message={error || err} onRetry={refresh} />
      <Card>
        {loading && !data ? (
          <Loading />
        ) : (
          <Table head={['الاسم', 'الهاتف', 'العنوان', 'رصيد افتتاحي', '']} empty={'مفيش ' + title + ' لسه'}>
            {rows.map((p) => (
              <tr key={p.id} className="border-b border-slate-50 last:border-0">
                <td className="px-2 py-2 font-bold text-slate-800">{p.name}</td>
                <td className="whitespace-nowrap px-2 py-2 text-slate-500">
                  {p.phone ? (
                    <span className="inline-flex items-center gap-1">
                      <Phone size={12} /> {p.phone}
                    </span>
                  ) : '—'}
                </td>
                <td className="px-2 py-2 text-slate-500">
                  {p.address ? (
                    <span className="inline-flex items-center gap-1">
                      <MapPin size={12} /> {p.address}
                    </span>
                  ) : '—'}
                </td>
                <td className="whitespace-nowrap px-2 py-2 font-bold text-slate-900">{egp(p.opening_balance_cents)}</td>
                <td className="px-2 py-2">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => remove(p)}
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
        open={open}
        title={isFactory ? 'مصنع جديد' : 'عميل جديد'}
        onClose={() => setOpen(false)}
        footer={
          <>
            <Btn variant="ghost" onClick={() => setOpen(false)}>إلغاء</Btn>
            <Btn onClick={save} disabled={busy}>{busy ? 'جاري الحفظ...' : 'حفظ'}</Btn>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={isFactory ? 'اسم المصنع' : 'اسم العميل'} className="sm:col-span-2">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={isFactory ? 'مثال: مصنع النور للبلاستيك' : 'اسم العميل'} />
          </Field>
          <Field label="الهاتف">
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="01xxxxxxxxx" />
          </Field>
          <Field label="رصيد افتتاحي (ج.م)">
            <Input type="number" step="0.01" value={fromCents(form.opening_balance_cents)} onChange={(e) => setForm({ ...form, opening_balance_cents: toCents(e.target.value) })} />
          </Field>
          <Field label="العنوان" className="sm:col-span-2">
            <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </Field>
          <Field label="ملاحظات" className="sm:col-span-2">
            <Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="أي ملاحظات إضافية..." />
          </Field>
        </div>
      </Modal>
    </Layout>
  );
}
