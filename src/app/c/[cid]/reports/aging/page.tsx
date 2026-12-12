import Link from 'next/link';
import { ctx, isDate, today } from '@/lib/company';
import { money } from '@/lib/i18n';

type D = { id: string; kind: string; number: string; contact_id: string; contact_name: string; doc_date: string; due_date: string | null; due: number };
const BUCKETS = ['current', 'd30', 'd60', 'd90', 'd90p'] as const;

export default async function Aging({ params, searchParams }: { params: Promise<{ cid: string }>; searchParams: Promise<{ side?: string; to?: string }> }) {
  const { cid } = await params;
  const sp = await searchParams;
  const side = sp.side === 'payable' ? 'payable' : 'receivable';
  const asOf = isDate(sp.to) ? sp.to! : today();
  const { sb, T } = await ctx(cid);
  const { data } = await sb.from('doc_list').select('id, kind, number, contact_id, contact_name, doc_date, due_date, due')
    .eq('company_id', cid).eq('status', 'posted').in('kind', side === 'receivable' ? ['invoice', 'ipc'] : ['bill', 'sc_ipc']).gt('due', 0).lte('doc_date', asOf);
  const docs = (data ?? []) as D[];
  const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86400000;
  const bucket = (d: D) => { const late = day(asOf) - day(d.due_date ?? d.doc_date); return late <= 0 ? 0 : late <= 30 ? 1 : late <= 60 ? 2 : late <= 90 ? 3 : 4; };
  const by = new Map<string, { name: string; b: number[]; docs: D[] }>();
  for (const d of docs) {
    const r = by.get(d.contact_id) ?? { name: d.contact_name, b: [0, 0, 0, 0, 0], docs: [] };
    r.b[bucket(d)] += Number(d.due); r.docs.push(d); by.set(d.contact_id, r);
  }
  const rows = [...by.entries()].sort((a, b) => b[1].b.reduce((s, x) => s + x, 0) - a[1].b.reduce((s, x) => s + x, 0));
  const tot = BUCKETS.map((_, i) => rows.reduce((s, [, r]) => s + r.b[i], 0));
  const all = tot.reduce((s, x) => s + x, 0);
  return (
    <>
      <div className="head"><h1>{T('aging')}</h1></div>
      <form className="tools" method="get">
        <div className="fld"><label htmlFor="side">{T('type')}</label><select id="side" name="side" defaultValue={side}><option value="receivable">{T('receivable')}</option><option value="payable">{T('payable')}</option></select></div>
        <div className="fld"><label htmlFor="to">{T('asOf')}</label><input id="to" name="to" type="date" defaultValue={asOf} /></div>
        <button className="btn" type="submit" style={{ alignSelf: 'end' }}>{T('show')}</button>
      </form>
      <div className="kpis">
        <div className="kpi hl"><span>{T('total')}</span><b>AED {money(all)}</b></div>
        <div className="kpi"><span>{T('overdue')}</span><b className={all - tot[0] > 0 ? 'neg' : ''}>AED {money(all - tot[0])}</b></div>
        <div className="kpi"><span>{T('d90p')}</span><b>AED {money(tot[4])}</b></div>
      </div>
      {rows.length ? (
        <div className="tw"><table>
          <thead><tr><th>{T('contact')}</th>{BUCKETS.map((b) => <th key={b} className="n">{T(b)}</th>)}<th className="n">{T('total')}</th></tr></thead>
          <tbody>{rows.map(([id, r]) => (
            <tr key={id}><td><Link href={`/c/${cid}/reports/statement?contact=${id}`}><b>{r.name}</b></Link><div className="note">{r.docs.map((d) => d.number).join(', ')}</div></td>
              {r.b.map((v, i) => <td key={i} className={`n${i >= 3 && v > 0 ? ' neg' : ''}`}>{v ? money(v) : ''}</td>)}
              <td className="n"><b>{money(r.b.reduce((s, x) => s + x, 0))}</b></td></tr>
          ))}</tbody>
          <tfoot><tr><td>{T('total')}</td>{tot.map((v, i) => <td key={i} className="n">{money(v)}</td>)}<td className="n">{money(all)}</td></tr></tfoot>
        </table></div>
      ) : <div className="empty"><p>{T('nothingOwed')}</p></div>}
      <p className="note">{T('agingHint')}</p>
    </>
  );
}
