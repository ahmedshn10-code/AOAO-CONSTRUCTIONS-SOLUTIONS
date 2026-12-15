import { amountInWordsAr, amountInWordsEn } from '@/lib/words';
import { KIND_LABEL, type Kind } from '@/lib/docs';

export type TplSettings = { tpl_style: string; tpl_color: string; tpl_lang: string; tpl_show_sign: boolean; tpl_footer: string | null; logo_data: string | null };
export type TplCompany = { name: string; name_ar: string | null; address: string | null; address_ar: string | null; phone: string | null; email: string | null; trn: string | null; bank_details: string | null; invoice_terms: string | null };
export type TplParty = { name: string; name_ar: string | null; address: string | null; trn: string | null; phone: string | null; email: string | null } | null;
export type TplLine = { description: string | null; qty: number; rate: number; vat_rate: number; amount: number; vat: number };
export type TplDoc = {
  kind: Kind; number: string; doc_date: string; due_date: string | null; reference: string | null; notes: string | null; status: string;
  ipc_no: number | null; cum_to_date: number | null; prev_certified: number | null; ret_pct: number;
  subtotal: number; vat: number; total: number; retention: number; net: number;
  project: { code: string; name: string; contract_value: number } | null;
};

/** Black text on light accent colours, white on dark ones. */
const onColor = (hex: string) => { const n = parseInt(hex.slice(1), 16); const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255]; return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#111' : '#fff'; };

const m = (v: number | null | undefined) => Number(v ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** One label in the chosen language(s): "English / عربي", or just one of them. */
function Lb({ en, ar, lang }: { en: string; ar: string; lang: string }) {
  if (lang === 'en') return <>{en}</>;
  if (lang === 'ar') return <>{ar}</>;
  return <><span>{en}</span> <span className="ar">{ar}</span></>;
}

export default function Template({ s, co, party, doc, lines, sample }: { s: TplSettings; co: TplCompany; party: TplParty; doc: TplDoc; lines: TplLine[]; sample?: boolean }) {
  const L = s.tpl_lang;
  const lab = KIND_LABEL[doc.kind];
  const sales = doc.kind === 'invoice' || doc.kind === 'ipc' || doc.kind === 'credit_note' || doc.kind === 'quotation' || doc.kind === 'proforma';
  const ipc = doc.kind === 'ipc' || doc.kind === 'sc_ipc';
  const contract = Number(doc.project?.contract_value ?? 0);
  const dir = L === 'ar' ? 'rtl' : 'ltr';
  return (
    <article className={`inv ${s.tpl_style}`} dir={dir} style={{ ['--c' as string]: s.tpl_color, ['--ct' as string]: onColor(s.tpl_color) }}>
      {sample && <div className="sample">SAMPLE · نموذج</div>}
      {doc.status !== 'posted' && !sample && <div className="sample">DRAFT · مسودة</div>}

      <header className="ih">
        <div className="ico">
          {s.logo_data && <img className="logo" src={s.logo_data} alt="" />}
          <div>
            {L !== 'ar' && <div className="cn">{co.name}</div>}
            {L !== 'en' && co.name_ar && <div className="cn ar">{co.name_ar}</div>}
            {L === 'ar' && !co.name_ar && <div className="cn">{co.name}</div>}
            <div className="cd">{[L === 'ar' ? co.address_ar || co.address : co.address, L === 'both' ? co.address_ar : null].filter(Boolean).join(' · ')}</div>
            <div className="cd">{[co.phone, co.email].filter(Boolean).join(' · ')}</div>
            {co.trn && <div className="cd"><b><Lb en="TRN" ar="الرقم الضريبي" lang={L} />: {co.trn}</b></div>}
          </div>
        </div>
        <div className="ititle">
          {L !== 'ar' && <div className="t1">{lab.printEn}</div>}
          {L !== 'en' && <div className="t1 ar">{lab.printAr}</div>}
        </div>
      </header>

      <section className="imeta">
        <div className="party">
          <div className="k"><Lb en={sales ? 'Bill to' : 'Vendor'} ar={sales ? 'العميل' : 'المورد'} lang={L} /></div>
          {party ? <>
            <div className="pn">{L === 'ar' ? party.name_ar || party.name : party.name}</div>
            {L === 'both' && party.name_ar && <div className="pn ar">{party.name_ar}</div>}
            {party.address && <div>{party.address}</div>}
            {(party.phone || party.email) && <div>{[party.phone, party.email].filter(Boolean).join(' · ')}</div>}
            {party.trn && <div><b><Lb en="TRN" ar="الرقم الضريبي" lang={L} />: {party.trn}</b></div>}
          </> : <div>—</div>}
        </div>
        <table className="kvt"><tbody>
          <tr><th><Lb en="Number" ar="الرقم" lang={L} /></th><td>{doc.number}{ipc && doc.ipc_no ? ` (#${doc.ipc_no})` : ''}</td></tr>
          <tr><th><Lb en="Date" ar="التاريخ" lang={L} /></th><td>{doc.doc_date}</td></tr>
          {doc.due_date && <tr><th>{doc.kind === 'quotation' ? <Lb en="Valid until" ar="صالح حتى" lang={L} /> : <Lb en="Due date" ar="تاريخ الاستحقاق" lang={L} />}</th><td>{doc.due_date}</td></tr>}
          {doc.project && <tr><th><Lb en="Project" ar="المشروع" lang={L} /></th><td>{doc.project.code} · {doc.project.name}</td></tr>}
          {doc.reference && <tr><th><Lb en="Reference" ar="المرجع" lang={L} /></th><td>{doc.reference}</td></tr>}
        </tbody></table>
      </section>

      {ipc && (
        <table className="ipcs"><tbody><tr>
          <td><div className="k"><Lb en="Contract value" ar="قيمة العقد" lang={L} /></div><b>{m(contract)}</b></td>
          <td><div className="k"><Lb en="Work done to date" ar="الأعمال حتى تاريخه" lang={L} /></div><b>{m(doc.cum_to_date)}</b></td>
          <td><div className="k"><Lb en="Previously certified" ar="المعتمد سابقاً" lang={L} /></div><b>{m(doc.prev_certified)}</b></td>
          <td><div className="k"><Lb en="This certificate" ar="هذا المستخلص" lang={L} /></div><b>{m(doc.subtotal)}</b></td>
          {contract > 0 && doc.cum_to_date != null && <td><div className="k"><Lb en="Progress" ar="نسبة الإنجاز" lang={L} /></div><b>{((Number(doc.cum_to_date) / contract) * 100).toFixed(1)}%</b></td>}
        </tr></tbody></table>
      )}

      <table className="lines">
        <thead><tr>
          <th>#</th><th className="desc"><Lb en="Description" ar="البيان" lang={L} /></th><th className="n"><Lb en="Qty" ar="الكمية" lang={L} /></th>
          <th className="n"><Lb en="Unit price" ar="سعر الوحدة" lang={L} /></th><th className="n"><Lb en="Amount" ar="المبلغ" lang={L} /></th>
          <th className="n"><Lb en="VAT %" ar="الضريبة %" lang={L} /></th><th className="n"><Lb en="VAT" ar="الضريبة" lang={L} /></th><th className="n"><Lb en="Total" ar="الإجمالي" lang={L} /></th>
        </tr></thead>
        <tbody>{lines.map((l, i) => (
          <tr key={i}><td>{i + 1}</td><td className="desc">{l.description}</td><td className="n">{Number(l.qty)}</td><td className="n">{m(l.rate)}</td><td className="n">{m(l.amount)}</td>
            <td className="n">{Number(l.vat_rate)}%</td><td className="n">{m(l.vat)}</td><td className="n">{m(Number(l.amount) + Number(l.vat))}</td></tr>
        ))}</tbody>
      </table>

      <section className="isum">
        <div className="words">
          <div className="k"><Lb en="Amount in words" ar="المبلغ كتابةً" lang={L} /></div>
          {L !== 'ar' && <div>{amountInWordsEn(doc.net)}</div>}
          {L !== 'en' && <div className="ar">{amountInWordsAr(doc.net)}</div>}
        </div>
        <table className="tots"><tbody>
          <tr><th><Lb en="Total excl. VAT" ar="الإجمالي قبل الضريبة" lang={L} /></th><td>{m(doc.subtotal)}</td></tr>
          {Number(doc.retention) > 0 && <tr><th><Lb en={`Less retention ${Number(doc.ret_pct)}%`} ar={`يخصم محتجز ${Number(doc.ret_pct)}%`} lang={L} /></th><td>({m(doc.retention)})</td></tr>}
          {Number(doc.retention) > 0 && <tr><th><Lb en="Taxable amount" ar="المبلغ الخاضع للضريبة" lang={L} /></th><td>{m(Number(doc.subtotal) - Number(doc.retention))}</td></tr>}
          <tr><th><Lb en="VAT" ar="ضريبة القيمة المضافة" lang={L} /></th><td>{m(doc.vat)}</td></tr>
          {!(Number(doc.retention) > 0) && <tr><th><Lb en="Total incl. VAT" ar="الإجمالي شامل الضريبة" lang={L} /></th><td>{m(doc.total)}</td></tr>}
          <tr className="grand"><th><Lb en="Amount due (AED)" ar="المبلغ المستحق (درهم)" lang={L} /></th><td>{m(doc.net)}</td></tr>
        </tbody></table>
      </section>

      {(doc.notes || (sales && (co.bank_details || co.invoice_terms))) && (
        <section className="inotes">
          {doc.notes && <div><div className="k"><Lb en="Notes" ar="ملاحظات" lang={L} /></div><p>{doc.notes}</p></div>}
          {sales && co.bank_details && <div><div className="k"><Lb en="Bank details" ar="بيانات البنك" lang={L} /></div><p>{co.bank_details}</p></div>}
          {sales && co.invoice_terms && <div><div className="k"><Lb en="Terms" ar="الشروط" lang={L} /></div><p>{co.invoice_terms}</p></div>}
        </section>
      )}

      {s.tpl_show_sign && (
        <section className="isign">
          <div><span><Lb en="Prepared by" ar="إعداد" lang={L} /></span></div>
          <div><span><Lb en="Approved by" ar="اعتماد" lang={L} /></span></div>
          <div><span><Lb en={sales ? 'Received by (customer)' : 'Received by'} ar={sales ? 'استلام العميل' : 'الاستلام'} lang={L} /></span></div>
          <div className="stamp"><span><Lb en="Company stamp" ar="ختم الشركة" lang={L} /></span></div>
        </section>
      )}

      {s.tpl_footer && <footer className="ifoot">{s.tpl_footer}</footer>}
    </article>
  );
}
