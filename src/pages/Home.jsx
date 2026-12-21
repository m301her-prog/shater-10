import { useAuth } from '../context/AuthContext.jsx';
import Layout from '../components/Layout.jsx';
import {
  LayoutDashboard,
  ShoppingCart,
  Truck,
  Boxes,
  Factory,
  Users,
  Wallet,
  HandCoins,
  Receipt,
  TrendingUp,
} from 'lucide-react';

const SECTIONS = [
  { key: 'dashboard', title: 'لوحة التحكم', desc: 'نظرة عامة وإدارة المستخدمين', icon: LayoutDashboard },
  { key: 'sales', title: 'المبيعات', desc: 'نقطة بيع سريعة وإصدار فواتير', icon: ShoppingCart },
  { key: 'purchases', title: 'المشتريات', desc: 'تسجيل فواتير المصانع', icon: Truck },
  { key: 'inventory', title: 'المخزن', desc: 'إدارة الأصناف والكميات', icon: Boxes },
  { key: 'factories', title: 'المصانع', desc: 'بيانات المصانع وأرصدتها', icon: Factory },
  { key: 'customers', title: 'العملاء', desc: 'بيانات العملاء وأرصدتهم', icon: Users },
  { key: 'treasury', title: 'الخزنة', desc: 'المدفوع والمتبقي وكل الفواتير', icon: Wallet },
  { key: 'payments', title: 'الدفعات', desc: 'تسجيل دفعة وتحويل على فاتورة', icon: HandCoins },
  { key: 'expenses', title: 'المصاريف', desc: 'إيجار ومرتبات ومصاريف التشغيل', icon: Receipt },
  { key: 'cashflow', title: 'الكاش فلو', desc: 'الداخل والخارج ورصيد الخزنة', icon: TrendingUp },
];

export default function Home({ go }) {
  const { signedIn, name } = useAuth();
  return (
    <Layout title="الرئيسية" onHome={() => go('')}>
      <div className="mb-5 rounded-2xl bg-gradient-to-l from-indigo-600 to-indigo-500 p-5 text-white">
        <h1 className="text-xl font-extrabold">شاطر</h1>
        <p className="mt-1 text-sm text-indigo-100">
          {signedIn ? `أهلاً ${name || ''} — اختر القسم للبدء` : 'مرحباً — اختر القسم للبدء'}
        </p>
        {!signedIn ? (
          <p className="mt-2 rounded-xl bg-white/10 px-3 py-2 text-[11px] leading-6 text-indigo-50">
            إنت دلوقتي في مساحة تجريبية مشتركة، وبتتمسح كل ٢٤ ساعة. سجّل بجوجل لو عايز بياناتك تتحفظ في حسابك.
          </p>
        ) : null}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {SECTIONS.map(({ key, title, desc, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => go(key)}
            className="group flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-4 text-right shadow-sm transition hover:border-indigo-200 hover:shadow-md"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 transition group-hover:bg-indigo-600 group-hover:text-white">
              <Icon size={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-extrabold text-slate-900">{title}</span>
              <span className="block truncate text-xs text-slate-500">{desc}</span>
            </span>
            <span className="text-xs font-bold text-indigo-500">فتح</span>
          </button>
        ))}
      </div>
    </Layout>
  );
}
