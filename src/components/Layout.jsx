import { useAuth } from '../context/AuthContext.jsx';
import { LogOut, UserRound } from 'lucide-react';
import { Pill } from './ui.jsx';

export default function Layout({ title, subtitle, actions, children, onHome }) {
  const { name, signedIn, guest, logout } = useAuth();
  return (
    <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col">
      <header className="sticky top-0 z-20 border-b border-slate-100 bg-white/95 backdrop-blur">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <button type="button" onClick={onHome} className="flex items-center gap-2 text-right">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-lg">🧾</span>
            <span>
              <span className="block text-sm font-extrabold text-slate-900">شاطر</span>
              <span className="block text-[11px] text-slate-400">{title || 'نظام إدارة المتجر'}</span>
            </span>
          </button>
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-500 sm:flex">
              <UserRound size={13} />
              {signedIn ? name || 'حساب جوجل' : 'مساحة تجريبية'}
            </span>
            {!signedIn && guest ? <Pill tone="indigo">تجربة عامة</Pill> : null}
            <button
              type="button"
              onClick={logout}
              className="rounded-full p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-500"
              aria-label="تسجيل الخروج"
              title="تسجيل الخروج"
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
        {actions ? <div className="border-t border-slate-100 px-4 py-2">{actions}</div> : null}
      </header>
      <main className="flex-1 px-4 py-5 sm:px-6">
        {subtitle ? <p className="mb-4 text-sm text-slate-500">{subtitle}</p> : null}
        {children}
      </main>
      <footer className="px-4 py-6 text-center text-[11px] text-slate-300">شاطر — نظام إدارة المتجر</footer>
    </div>
  );
}
