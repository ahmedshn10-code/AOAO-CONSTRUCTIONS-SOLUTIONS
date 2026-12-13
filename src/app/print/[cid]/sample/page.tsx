import Link from 'next/link';
import { ctx, today } from '@/lib/company';
import PrintButton from '@/app/PrintButton';
import Template from '../../Template';
import '../../print.css';

/** The company's template filled with made-up figures, so the owner can see a change before using it. */
export default async function Sample({ params, searchParams }: { params: Promise<{ cid: string }>; searchParams: Promise<{ kind?: string }> }) {
  const { cid } = await params;
  const sp = await searchParams;
  const { T, company } = await ctx(cid);
  const ipc = sp.kind !== 'invoice';
  const lines = ipc
    ? [{ description: 'Work done this period · أعمال الفترة', qty: 1, rate: 250000, vat_rate: 5, amount: 250000, vat: 12500 },
       { description: 'Advance recovery 10% · استرداد الدفعة المقدمة', qty: 1, rate: -25000, vat_rate: 5, amount: -25000, vat: -1250 }]
    : [{ description: 'Supply and install aluminium windows · توريد وتركيب شبابيك ألومنيوم', qty: 24, rate: 1850, vat_rate: 5, amount: 44400, vat: 2220 },
       { description: 'Glass partition, ground floor · قواطع زجاج الدور الأرضي', qty: 1, rate: 12600, vat_rate: 5, amount: 12600, vat: 630 }];
  const subtotal = lines.reduce((s, l) => s + l.amount, 0), vat = lines.reduce((s, l) => s + l.vat, 0);
  const ret = ipc ? 25000 : 0;
  return (
    <div className="pwrap">
      <div className="pbar noprint">
        <Link className="btn" href={`/c/${cid}/settings#template`}>← {T('settings')}</Link>
        <Link className="btn" href={`/print/${cid}/sample?kind=${ipc ? 'invoice' : 'ipc'}`}>{ipc ? T('sampleInvoice') : T('sampleIpc')}</Link>
        <PrintButton label={T('print')} />
      </div>
      <Template sample s={company} co={company}
        party={{ name: 'Al Noor Real Estate Development LLC', name_ar: 'النور للتطوير العقاري ذ.م.م', address: 'Business Bay, Dubai, UAE', trn: '100234567800003', phone: '+971 4 000 0000', email: 'accounts@example.ae' }}
        lines={lines}
        doc={{
          kind: ipc ? 'ipc' : 'invoice', number: ipc ? 'IPC-0007' : 'INV-0042', doc_date: today(), due_date: today(), reference: ipc ? 'Consultant cert. 07' : 'PO-5531', notes: null, status: 'posted',
          ipc_no: ipc ? 7 : null, cum_to_date: ipc ? 1750000 : null, prev_certified: ipc ? 1500000 : null, ret_pct: ipc ? 10 : 0,
          subtotal, vat, total: subtotal + vat, retention: ret, net: subtotal + vat - ret,
          project: { code: 'P-014', name: 'G+4 Residential Building, Al Furjan', contract_value: 4200000 },
        }} />
    </div>
  );
}
