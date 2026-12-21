import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import Gate from './components/Gate.jsx';
import Home from './pages/Home.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Sales from './pages/Sales.jsx';
import Purchases from './pages/Purchases.jsx';
import Inventory from './pages/Inventory.jsx';
import Parties from './pages/Parties.jsx';
import Treasury from './pages/Treasury.jsx';
import Payments from './pages/Payments.jsx';
import Expenses from './pages/Expenses.jsx';
import Cashflow from './pages/Cashflow.jsx';
import InvoiceView from './pages/InvoiceView.jsx';

const ROUTES = {
  dashboard: Dashboard,
  sales: Sales,
  purchases: Purchases,
  inventory: Inventory,
  factories: (p) => <Parties kind="factories" {...p} />,
  customers: (p) => <Parties kind="customers" {...p} />,
  treasury: Treasury,
  payments: Payments,
  expenses: Expenses,
  cashflow: Cashflow,
  invoice: InvoiceView,
};

function useHashRoute() {
  const [hash, setHash] = useState(() => window.location.hash.replace(/^#\/?/, ''));
  useEffect(() => {
    const onHash = () => setHash(window.location.hash.replace(/^#\/?/, ''));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return hash;
}

export const go = (path) => {
  window.location.hash = '#/' + String(path || '').replace(/^#?\/?/, '');
};

function Shell() {
  const { ready, signedIn, guest } = useAuth();
  const hash = useHashRoute();

  if (!ready) {
    return (
      <div className="flex min-h-full items-center justify-center text-sm text-slate-400">جاري التحميل...</div>
    );
  }

  if (!signedIn && !guest) return <Gate />;

  const [head, param] = hash.split('/');
  const key = head || '';
  const Comp = ROUTES[key];
  if (!Comp) return <Home go={go} />;
  return <Comp param={param} go={go} />;
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
