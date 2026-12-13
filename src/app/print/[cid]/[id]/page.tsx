import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ctx } from '@/lib/company';
import { isKind, kindLabel } from '@/lib/docs';
import PrintButton from '@/app/PrintButton';
import Template, { type TplLine } from '../../Template';
import '../../print.css';

/** A document on its own page, laid out for A4: print it or save it as PDF from the browser. */
export default async function PrintDoc({ params }: { params: Promise<{ cid: string; id: string }> }) {
  const { cid, id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { sb, T, lang, company } = await ctx(cid);
  const { data: d } = await sb.from('docs')
    .select('*, contacts(name, name_ar, address, trn, phone, email), projects(code, name, contract_value), doc_lines(sort, description, qty, rate, vat_rate, amount, vat)')
    .eq('id', id).eq('company_id', cid).maybeSingle();
  if (!d || !isKind(d.kind)) notFound();
  const lines = ((d.doc_lines ?? []) as (TplLine & { sort: number })[]).sort((a, b) => a.sort - b.sort);
  return (
    <div className="pwrap">
      <div className="pbar noprint">
        <Link className="btn" href={`/c/${cid}/docs/${d.kind}/${id}`}>← {kindLabel(d.kind, lang)} {d.number}</Link>
        <PrintButton label={T('print')} />
        <span className="note">{T('printHint')}</span>
      </div>
      <Template s={company} co={company} party={d.contacts} lines={lines}
        doc={{ ...d, kind: d.kind, project: d.projects }} />
    </div>
  );
}
