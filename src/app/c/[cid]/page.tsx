import Link from 'next/link';
import { ctx, today } from '@/lib/company';
import { money } from '@/lib/i18n';
import { kindLabel } from '@/lib/docs';

export default async function Dashboard({ params }: { params: Promise<{ cid: string }> }) {
  const { cid } = await params;
  const { sb, T, lang, canPost, canDraft } = await ctx(cid);
  const to = today();
  const [{ data: bal }, { count }, { data: open }, { data: waiting }, { data: kids }] = await Promise.all([
    sb.rpc('account_balances', { p_company: cid, p_from: `${to.slice(0, 4)}-01-01`, p_to: to }),
    sb.from('journal_entries').select('id', { count: 'exact', head: true }).eq('company_id', cid),
    sb.from('doc_list').select('kind, due, due_date').eq('company_id', cid).eq('status', 'posted').in('kind', ['invoice', 'ipc', 'bill', 'sc_ipc']).gt('due', 0),
    sb.from('doc_list').select('id, kind, number, contact_name, total').eq('company_id', cid).eq('status', 'submitted').order('doc_date').limit(20),
    sb.from('bank_accounts').select('account_id').eq('company_id', cid),
  ]);
  type B = { account_id: string; type: string; system_key: string | null; period_debit: number; period_credit: number; closing: number };
  const rows = (bal ?? []) as B[];
  const close = (keys: string[]) => rows.filter((r) => keys.includes(r.system_key ?? '')).reduce((s, r) => s + Number(r.closing), 0);
  const ar = close(['ar']), ap = -close(['ap']), retR = close(['ret_recv']), retP = -close(['ret_pay']);
  const rev = rows.filter((r) => r.type === 'income').reduce((s, r) => s + Number(r.period_credit) - Number(r.period_debit), 0);
  const cost = rows.filter((r) => r.type === 'expense').reduce((s, r) => s + Number(r.period_debit) - Number(r.period_credit), 0);
  const docs = (open ?? []) as { kind: string; due: number; due_date: string | null }[];
  const overdue = (kinds: string[]) => docs.filter((d) => kinds.includes(d.kind) && d.due_date && d.due_date < to).reduce((s, d) => s + Number(d.due), 0);
  const odR = overdue(['invoice', 'ipc']), odP = overdue(['bill', 'sc_ipc']);
  // cash = the bank and petty cash parents plus every bank or petty cash account under them
  const kidSet = new Set(((kids ?? []) as { account_id: string }[]).map((k) => k.account_id));
  const cashTotal = close(['bank', 'petty']) + rows.filter((r) => kidSet.has(r.account_id)).reduce((s, r) => s + Number(r.closing), 0);
  return (
    <>
      <div className="head"><h1>{T('dashboard')}</h1>
        <div className="tools">
          {canPost && <Link className="btn y" href={`/c/${cid}/docs/ipc/new`}>+ {kindLabel('ipc', lang)}</Link>}
          {canPost && <Link className="btn" href={`/c/${cid}/payments/receipt/new`}>+ {T('newReceipt')}</Link>}
          {canDraft && <Link className="btn" href={`/c/${cid}/docs/bill/new`}>+ {kindLabel('bill', lang)}</Link>}
          {canDraft && <Link className="btn" href={`/c/${cid}/docs/expense/new`}>+ {kindLabel('expense', lang)}</Link>}
        </div></div>
      {!count && (
        <div className="empty"><h2>{T('welcome')}</h2><p className="note">{T('nextSteps')}</p>
          <div className="tools"><Link className="btn y" href={`/c/${cid}/banks`}>{T('banks')}</Link><Link className="btn" href={`/c/${cid}/contacts`}>{T('contacts')}</Link><Link className="btn" href={`/c/${cid}/projects`}>{T('projects')}</Link><Link className="btn" href={`/c/${cid}/journals/new?type=opening`}>{T('opening')}</Link></div></div>
      )}
      <div className="kpis">
        <div className="kpi hl"><span>{T('cash')}</span><b>AED {money(cashTotal)}</b></div>
        <Link className="kpi" href={`/c/${cid}/reports/aging`}><span>{T('receivable')}</span><b>AED {money(ar)}</b>{odR > 0 && <small className="neg">{T('overdue')} {money(odR)}</small>}</Link>
        <Link className="kpi" href={`/c/${cid}/reports/aging?side=payable`}><span>{T('payable')}</span><b>AED {money(ap)}</b>{odP > 0 && <small className="neg">{T('overdue')} {money(odP)}</small>}</Link>
        <div className="kpi"><span>{T('retentionReceivable')}</span><b>AED {money(retR)}</b></div>
        <div className="kpi"><span>{T('retentionPayable')}</span><b>AED {money(retP)}</b></div>
        <div className="kpi"><span>{T('revenue')}</span><b>AED {money(rev)}</b></div>
        <div className="kpi"><span>{T('costs')}</span><b>AED {money(cost)}</b></div>
        <Link className="kpi" href={`/c/${cid}/reports/pl`}><span>{T('profit')}</span><b className={rev - cost < 0 ? 'neg' : ''}>AED {money(rev - cost)}</b></Link>
      </div>
      {waiting && waiting.length > 0 && (
        <section><h2>{T('waitingApproval')}</h2>
          <div className="tw"><table><tbody>{waiting.map((w) => <tr key={w.id}><td><Link href={`/c/${cid}/docs/${w.kind}/${w.id}`}><b>{w.number}</b></Link> <span className="tag">{kindLabel(w.kind, lang)}</span></td><td>{w.contact_name}</td><td className="n">{money(w.total)}</td></tr>)}</tbody></table></div>
        </section>
      )}
    </>
  );
}
