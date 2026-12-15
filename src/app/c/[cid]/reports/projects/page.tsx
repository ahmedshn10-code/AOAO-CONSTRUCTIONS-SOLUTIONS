import Link from 'next/link';
import { ctx, isDate, today } from '@/lib/company';
import { money } from '@/lib/i18n';

type Ln = { debit: number; credit: number; project_id: string; accounts: { type: string; system_key: string | null }; cost_codes: { code: string } | null; journal_entries: { entry_date: string } };

export default async function ProjectReport({ params, searchParams }: { params: Promise<{ cid: string }>; searchParams: Promise<{ to?: string }> }) {
  const { cid } = await params;
  const sp = await searchParams;
  const to = isDate(sp.to) ? sp.to! : today();
  const { sb, T } = await ctx(cid);
  const [{ data: projects }, { data }, { data: ipcs }] = await Promise.all([
    sb.from('projects').select('id, code, name, contract_value, budget, progress, status, contacts(name)').eq('company_id', cid).order('code'),
    sb.from('journal_lines').select('debit, credit, project_id, accounts!inner(type, system_key), cost_codes(code), journal_entries!inner(entry_date)')
      .eq('company_id', cid).not('project_id', 'is', null).lte('journal_entries.entry_date', to).limit(50000),
    sb.from('doc_list').select('id, project_id, kind, subtotal, retention, due, source_id').eq('company_id', cid).eq('status', 'posted').in('kind', ['ipc', 'invoice', 'sc_ipc', 'bill']).lte('doc_date', to),
  ]);
  const lines = (data ?? []) as unknown as Ln[];
  const codes = new Set<string>();
  const agg = new Map<string, { rev: number; cost: number; byCode: Map<string, number> }>();
  for (const l of lines) {
    const a = agg.get(l.project_id) ?? { rev: 0, cost: 0, byCode: new Map() };
    if (l.accounts.type === 'income') a.rev += Number(l.credit) - Number(l.debit);
    if (l.accounts.type === 'expense') {
      const v = Number(l.debit) - Number(l.credit); a.cost += v;
      const c = l.cost_codes?.code ?? '—'; codes.add(c); a.byCode.set(c, (a.byCode.get(c) ?? 0) + v);
    }
    agg.set(l.project_id, a);
  }
  const all = (ipcs ?? []) as { id: string; project_id: string | null; kind: string; subtotal: number; retention: number; due: number; source_id: string | null }[];
  // An IPC that already became a tax invoice is counted once, through its invoice.
  const invoiced = new Set(all.filter((d) => d.kind === 'invoice' && d.source_id).map((d) => d.source_id));
  const docs = all.filter((d) => !(d.kind === 'ipc' && invoiced.has(d.id)));
  const sumDocs = (pid: string, kinds: string[], f: 'subtotal' | 'retention' | 'due') => docs.filter((d) => d.project_id === pid && kinds.includes(d.kind)).reduce((s, d) => s + Number(d[f]), 0);
  const codeList = [...codes].sort();
  const rows = (projects ?? []).map((p) => {
    const a = agg.get(p.id) ?? { rev: 0, cost: 0, byCode: new Map<string, number>() };
    return { p, ...a, certified: sumDocs(p.id, ['ipc', 'invoice'], 'subtotal'), retHeld: sumDocs(p.id, ['invoice'], 'retention'), owed: sumDocs(p.id, ['invoice'], 'due'), subOwed: sumDocs(p.id, ['sc_ipc', 'bill'], 'due') };
  });
  const T2 = rows.reduce((s, r) => ({ c: s.c + Number(r.p.contract_value), cert: s.cert + r.certified, rev: s.rev + r.rev, cost: s.cost + r.cost }), { c: 0, cert: 0, rev: 0, cost: 0 });
  return (
    <>
      <div className="head"><h1>{T('projectReport')}</h1>
        <form className="tools" method="get"><div className="fld"><label htmlFor="to">{T('asOf')}</label><input id="to" name="to" type="date" defaultValue={to} /></div><button className="btn" type="submit" style={{ alignSelf: 'end' }}>{T('show')}</button></form></div>
      <div className="kpis">
        <div className="kpi"><span>{T('contract')}</span><b>AED {money(T2.c)}</b></div>
        <div className="kpi"><span>{T('certified')}</span><b>AED {money(T2.cert)}</b></div>
        <div className="kpi"><span>{T('cost')}</span><b>AED {money(T2.cost)}</b></div>
        <div className="kpi hl"><span>{T('profit')}</span><b>AED {money(T2.rev - T2.cost)}</b></div>
      </div>
      {rows.length ? (
        <div className="tw"><table>
          <thead><tr><th>{T('project')}</th><th className="n">{T('contract')}</th><th className="n">{T('certified')}</th><th className="n">%</th><th className="n">{T('revenue')}</th><th className="n">{T('cost')}</th><th className="n">{T('budgetUsed')}</th><th className="n">{T('profit')}</th><th className="n">{T('margin')}</th><th className="n">{T('clientOwes')}</th><th className="n">{T('retentionHeld')}</th><th className="n">{T('weOweSubs')}</th></tr></thead>
          <tbody>{rows.map((r) => {
            const profit = r.rev - r.cost; const cv = Number(r.p.contract_value); const bud = Number(r.p.budget);
            return (
              <tr key={r.p.id}>
                <td><Link href={`/c/${cid}/reports/pl?project=${r.p.id}&from=2000-01-01&to=${to}`}><b>{r.p.code}</b> {r.p.name}</Link><div className="note">{(r.p.contacts as unknown as { name: string } | null)?.name} · {T(r.p.status as 'active')}</div></td>
                <td className="n">{money(cv)}</td><td className="n">{money(r.certified)}</td><td className="n">{cv ? ((r.certified / cv) * 100).toFixed(0) + '%' : ''}</td>
                <td className="n">{money(r.rev)}</td><td className="n">{money(r.cost)}</td>
                <td className={`n${bud && r.cost > bud ? ' neg' : ''}`}>{bud ? ((r.cost / bud) * 100).toFixed(0) + '%' : ''}</td>
                <td className={`n${profit < 0 ? ' neg' : ''}`}><b>{money(profit)}</b></td><td className="n">{r.rev ? ((profit / r.rev) * 100).toFixed(1) + '%' : ''}</td>
                <td className="n">{money(r.owed)}</td><td className="n">{money(r.retHeld)}</td><td className="n">{money(r.subOwed)}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      ) : <div className="empty"><p>{T('none')}</p></div>}
      {codeList.length > 0 && (
        <>
          <h2>{T('costByCode')}</h2>
          <div className="tw"><table>
            <thead><tr><th>{T('project')}</th>{codeList.map((c) => <th key={c} className="n">{c}</th>)}<th className="n">{T('total')}</th></tr></thead>
            <tbody>{rows.filter((r) => r.cost).map((r) => <tr key={r.p.id}><td><b>{r.p.code}</b></td>{codeList.map((c) => <td key={c} className="n">{r.byCode.get(c) ? money(r.byCode.get(c)) : ''}</td>)}<td className="n"><b>{money(r.cost)}</b></td></tr>)}</tbody>
          </table></div>
        </>
      )}
    </>
  );
}
