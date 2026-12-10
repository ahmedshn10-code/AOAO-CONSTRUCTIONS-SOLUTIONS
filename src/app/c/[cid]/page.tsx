import Link from 'next/link';
import { ctx, today } from '@/lib/company';
import { money } from '@/lib/i18n';

export default async function Dashboard({ params }: { params: Promise<{ cid: string }> }) {
  const { cid } = await params;
  const { sb, T } = await ctx(cid);
  const to = today();
  const [{ data: tb }, { data: ytd }, { count }] = await Promise.all([
    sb.rpc('trial_balance', { p_company: cid, p_to: to }),
    sb.from('journal_lines').select('debit, credit, accounts!inner(type), journal_entries!inner(entry_date)').eq('company_id', cid).gte('journal_entries.entry_date', `${to.slice(0, 4)}-01-01`),
    sb.from('journal_entries').select('id', { count: 'exact', head: true }).eq('company_id', cid),
  ]);
  const rows = (tb ?? []) as { code: string; debit: number; credit: number }[];
  const net = (pred: (c: string) => boolean) => rows.filter((r) => pred(r.code)).reduce((s, r) => s + Number(r.debit) - Number(r.credit), 0);
  const cash = net((c) => c.startsWith('1000') || c.startsWith('1010'));
  const ar = net((c) => c === '1100');
  const ap = -net((c) => c === '2000');
  let rev = 0, cost = 0;
  for (const l of (ytd ?? []) as unknown as { debit: number; credit: number; accounts: { type: string } }[]) {
    if (l.accounts.type === 'income') rev += Number(l.credit) - Number(l.debit);
    if (l.accounts.type === 'expense') cost += Number(l.debit) - Number(l.credit);
  }
  return (
    <>
      <div className="head"><h1>{T('dashboard')}</h1>
        <div className="tools"><Link className="btn y" href={`/c/${cid}/journals/new`}>+ {T('newJournal')}</Link></div></div>
      {!count && (
        <div className="empty"><h2>{T('welcome')}</h2><p className="note">{T('nextSteps')}</p>
          <div className="tools"><Link className="btn y" href={`/c/${cid}/banks`}>{T('banks')}</Link><Link className="btn" href={`/c/${cid}/contacts`}>{T('contacts')}</Link><Link className="btn" href={`/c/${cid}/journals/new?type=opening`}>{T('opening')}</Link></div></div>
      )}
      <div className="kpis">
        <div className="kpi hl"><span>{T('cash')}</span><b>AED {money(cash)}</b></div>
        <div className="kpi"><span>{T('receivable')}</span><b>AED {money(ar)}</b></div>
        <div className="kpi"><span>{T('payable')}</span><b>AED {money(ap)}</b></div>
        <div className="kpi"><span>{T('revenue')}</span><b>AED {money(rev)}</b></div>
        <div className="kpi"><span>{T('costs')}</span><b>AED {money(cost)}</b></div>
        <div className="kpi"><span>{T('profit')}</span><b className={rev - cost < 0 ? 'neg' : ''}>AED {money(rev - cost)}</b></div>
      </div>
    </>
  );
}
