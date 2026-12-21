import Layout from '../components/Layout.jsx';
import InvoiceEditor from '../components/InvoiceEditor.jsx';
import { SectionTitle } from '../components/ui.jsx';

export default function Sales({ go }) {
  return (
    <Layout title="المبيعات" onHome={() => go('')}>
      <SectionTitle title="المبيعات" subtitle="نقطة بيع سريعة وإصدار فواتير" />
      <InvoiceEditor kind="sale" onOpenInvoice={(id) => go('invoice/' + id)} />
    </Layout>
  );
}
