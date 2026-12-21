import Layout from '../components/Layout.jsx';
import InvoiceEditor from '../components/InvoiceEditor.jsx';
import { SectionTitle } from '../components/ui.jsx';

export default function Purchases({ go }) {
  return (
    <Layout title="المشتريات" onHome={() => go('')}>
      <SectionTitle title="المشتريات" subtitle="تسجيل فواتير المصانع" />
      <InvoiceEditor kind="purchase" onOpenInvoice={(id) => go('invoice/' + id)} />
    </Layout>
  );
}
