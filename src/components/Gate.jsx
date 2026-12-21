import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { Btn } from './ui.jsx';

const CLIENT_ID = '373408708961-9im17vbiea0m257r34ern8623uibl1k4.apps.googleusercontent.com';

export default function Gate() {
  const { loginWithGoogle, enterGuest } = useAuth();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const btnRef = useRef(null);
  const startedRef = useRef(false);

  const onCredential = async (resp) => {
    if (!resp || !resp.credential) return;
    setBusy(true);
    setStatus('جاري تسجيل الدخول...');
    try {
      await loginWithGoogle(resp.credential);
    } catch (e) {
      setStatus('تعذّر تسجيل الدخول: ' + (e.message || 'خطأ'));
      setBusy(false);
    }
  };

  const startGoogle = () => {
    if (!window.google || !window.google.accounts || !window.google.accounts.id) {
      setStatus('تعذّر تحميل جوجل. تأكد من الإنترنت وحاول تاني.');
      return;
    }
    setStatus('جاري فتح نافذة جوجل...');
    window.google.accounts.id.initialize({
      client_id: CLIENT_ID,
      callback: onCredential,
      ux_mode: 'popup',
    });
    window.google.accounts.id.prompt((notification) => {
      if (notification && notification.isNotDisplayed && notification.isNotDisplayed()) {
        if (btnRef.current) {
          window.google.accounts.id.renderButton(btnRef.current, {
            theme: 'filled_blue',
            size: 'large',
            shape: 'pill',
            text: 'signin_with',
            locale: 'ar',
          });
        }
      }
    });
  };

  useEffect(() => {
    const t = setTimeout(() => {
      if (!startedRef.current && window.google?.accounts?.id) {
        startedRef.current = true;
        try {
          window.google.accounts.id.initialize({
            client_id: CLIENT_ID,
            callback: onCredential,
            ux_mode: 'popup',
          });
        } catch {}
      }
    }, 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex min-h-full items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-sm rounded-3xl bg-white p-8 text-center shadow-xl shadow-slate-200/60">
        <div className="mx-auto mb-4 flex h-[72px] w-[72px] items-center justify-center rounded-[20px] bg-indigo-600 text-4xl">
          🧾
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900">شاطر</h1>
        <p className="mb-6 mt-1.5 text-sm leading-7 text-slate-500">
          سجّل الدخول بحساب جوجل عشان بياناتك تتحفظ في مساحتك الخاصة
        </p>

        <button
          type="button"
          onClick={startGoogle}
          disabled={busy}
          className="flex w-full items-center justify-center gap-2.5 rounded-full bg-indigo-600 px-5 py-3.5 text-base font-bold text-white transition hover:bg-indigo-700 disabled:bg-indigo-300"
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white p-0.5">
            <svg viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#4285F4" d="M45.1 24.5c0-1.6-.1-2.8-.4-4H24v7.3h12c-.2 2-1.5 5-4.4 7l6.7 5.2c4-3.7 6.8-9.1 6.8-15.5z" />
              <path fill="#34A853" d="M24 46c6 0 11-2 14.6-5.4l-7-5.4c-1.9 1.3-4.5 2.2-7.6 2.2-5.8 0-10.7-3.8-12.5-9.1l-7.2 5.6C7.9 41 15.4 46 24 46z" />
              <path fill="#FBBC05" d="M11.5 28.3c-.5-1.4-.8-2.8-.8-4.3s.3-2.9.8-4.3l-7.2-5.6C2.8 17 2 20.4 2 24s.8 7 2.3 9.9l7.2-5.6z" />
              <path fill="#EA4335" d="M24 10.6c3.3 0 6.1 1.1 8.4 3.3l6.2-6.2C34.9 4.2 30 2 24 2 15.4 2 7.9 7 4.3 14.1l7.2 5.6c1.8-5.3 6.7-9.1 12.5-9.1z" />
            </svg>
          </span>
          تسجيل الدخول بجوجل
        </button>

        <div ref={btnRef} className="mt-3 flex justify-center" />
        <div className="mt-3 min-h-[18px] text-xs text-slate-500">{status}</div>

        <Btn variant="ghost" className="mt-4 w-full border-0 bg-transparent text-xs text-slate-400 underline" onClick={enterGuest}>
          تجربة عامة
        </Btn>
        <p className="mt-2 text-[12px] leading-7 text-slate-400">
          التجربة العامة بتفتح على مساحة تجريبية مشتركة، مش مساحة خاصة بيك، وبتتمسح كل ٢٤ ساعة. سجّل بجوجل لو عايز
          بياناتك تتحفظ في حسابك.
        </p>
      </div>
    </div>
  );
}
