import Link from 'next/link';
import { ctx, today } from '@/lib/company';
import { money } from '@/lib/i18n';
import { chequeAction } from '@/app/actions';
import ConfirmButton from './ConfirmButton';

type Row = {
  id: string; kind: 'receipt' | 'payment'; number: string; pay_date: string; amount: number; cheque_no: string | null; cheque_date: string | null;
  cheque_bank: string | null; cheque_status: 'pending' | 'deposited' | 'cleared' | 'bounced'; cheque_status_date: string | null;
  contacts: { name: string } | null; bank_accounts: { name: string } | null; projects: { code: string } | null;
};

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** Cheque register: every post-dated cheque received or issued, its status, and what falls due when. */
export default async function Cheques({ params, searchParams }: { params: Promise<{ cid: string }>; searchParams: Promise<{ k?: string; s?: string; q?: string; e?: string }> }) {
  const { cid } = await params;
  const sp = await searchParams;
  const { sb, T, lang, canPost } = await ctx(cid);
  const to = today();
  const in7 = addDays(to, 7);
  const k = sp.k === 'receipt' || sp.k === 'payment' ? sp.k : 'all';
  const s = ['open', 'all', 'cleared', 'bounced'].includes(sp.s ?? '') ? (sp.s as string) : 'open';

  const { data } = await sb.from('payments')
    .select('id, kind, number, pay_date, amount, cheque_no, cheque_date, cheque_bank, cheque_status, cheque_status_date, contacts(name), bank_accounts(name), projects(code)')
    .eq('company_id', cid).not('cheque_status', 'is', null).order('cheque_date', { ascending: true }).limit(2000);
  const all = (data ?? []) as unknown as Row[];
  const isOpen = (r: Row) => r.cheque_status === 'pending' || r.cheque_status === 'deposited';
  const open = all.filter(isOpen);
  const sum = (rs: Row[]) => rs.reduce((t, r) => t + Number(r.amount), 0);
  const openIn = open.filter((r) => r.kind === 'receipt'), openOut = open.filter((r) => r.kind === 'payment');
  const soon = open.filter((r) => r.cheque_date && r.cheque_date >= to && r.cheque_date <= in7);
  const late = open.filter((r) => r.cheque_date && r.cheque_date < to);

  let rows = all.filter((r) => (k === 'all' || r.kind === k) && (s === 'all' || (s === 'open' ? isOpen(r) : r.cheque_status === s)));
  const q = (sp.q ?? '').trim().toLowerCase();
  if (q) rows = rows.filter((r) => [r.number, r.cheque_no, r.contacts?.name, r.cheque_bank].some((v) => v?.toLowerCase().includes(q)));
  if (s !== 'open') rows = [...rows].sort((a, b) => (b.cheque_date ?? '').localeCompare(a.cheque_date ?? ''));

  // Open cheques by the month they fall due.
  const months = new Map<string, { rin: number; rout: number }>();
  for (const r of open) {
    const m = (r.cheque_date ?? r.pay_date).slice(0, 7);
    const v = months.get(m) ?? { rin: 0, rout: 0 };
    if (r.kind === 'receipt') v.rin += Number(r.amount); else v.rout += Number(r.amount);
    months.set(m, v);
  }
  const mrows = [...months.entries()].sort(([a], [b]) => a.localeCompare(b));
  const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  const base = `/c/${cid}/cheques`;
  const href = (o: { k?: string; s?: string }) => {
    const u = new URLSearchParams();
    const kk = o.k ?? k, ss = o.s ?? s;
    if (kk !== 'all') u.set('k', kk);
    if (ss !== 'open') u.set('s', ss);
    if (sp.q) u.set('q', sp.q);
    const t = u.toString();
    return t ? `${base}?${t}` : base;
  };
  const here = href({});
  const stLabel = (r: Row) => T(r.cheque_status === 'pending' && r.kind === 'payment' ? 'st_pending_out' : (`st_${r.cheque_status}` as 'st_cleared'));
  const stClass = (r: Row) => (r.cheque_status === 'cleared' ? 'tag g' : r.cheque_status === 'bounced' ? 'tag o' : r.cheque_status === 'deposited' ? 'tag b' : 'tag');

  return (
    <>
      <div className="head">
        <div><h1>{T('cheques')}</h1><p className="sub">{T('chequesSub')}</p></div>
        {canPost && <div className="tools">
          <Link className="btn" href={`/c/${cid}/payments/receipt/new`}>+ {T('newReceipt')}</Link>
          <Link className="btn" href={`/c/${cid}/payments/payment/new`}>+ {T('newPayment')}</Link>
        </div>}
      </div>
      {sp.e && <p className="err" role="alert">{sp.e}</p>}

      <div className="kpis">
        <div className="kpi hl"><span>{T('openReceived')}</span><b>AED {money(sum(openIn))}</b><small>{openIn.length} {T('cheque')}</small></div>
        <div className="kpi"><span>{T('openIssued')}</span><b>AED {money(sum(openOut))}</b><small>{openOut.length} {T('cheque')}</small></div>
        <div className="kpi"><span>{T('due7')}</span><b>AED {money(sum(soon))}</b><small>{soon.length} {T('cheque')}</small></div>
        <div className="kpi"><span>{T('overdueCheques')}</span><b className={late.length ? 'neg' : undefined}>AED {money(sum(late))}</b><small>{late.length} {T('cheque')}</small></div>
      </div>

      <div className="tools">
        <nav className="seg" aria-label={T('cheques')}>
          {(['all', 'receipt', 'payment'] as const).map((x) => (
            <Link key={x} href={href({ k: x })} className={k === x ? 'on' : undefined} aria-current={k === x ? 'page' : undefined}>
              {T(x === 'all' ? 'chqAll' : x === 'receipt' ? 'chqReceived' : 'chqIssued')}
            </Link>
          ))}
        </nav>
        <nav className="seg" aria-label={T('status')}>
          {(['open', 'cleared', 'bounced', 'all'] as const).map((x) => (
            <Link key={x} href={href({ s: x })} className={s === x ? 'on' : undefined} aria-current={s === x ? 'page' : undefined}>
              {T(x === 'open' ? 'chqOpen' : x === 'all' ? 'chqAll' : (`st_${x}` as 'st_cleared'))}
            </Link>
          ))}
        </nav>
        <form method="get" className="tools">
          {k !== 'all' && <input type="hidden" name="k" value={k} />}
          {s !== 'open' && <input type="hidden" name="s" value={s} />}
          <input className="inp" style={{ maxWidth: 240, minHeight: 34 }} name="q" defaultValue={sp.q} placeholder={T('search')} aria-label={T('search')} />
        </form>
      </div>

      {rows.length ? (
        <div className="tw"><table>
          <thead><tr>
            <th>{T('chequeDate')}</th><th>{T('chequeNo')}</th><th>{T('customer')} / {T('vendor')}</th><th>{T('drawnOn')}</th>
            <th>{T('voucher')}</th><th>{T('status')}</th><th className="n">{T('amount')}</th>{canPost && <th />}
          </tr></thead>
          <tbody>{rows.map((r) => {
            const overdue = isOpen(r) && !!r.cheque_date && r.cheque_date < to;
            return (
              <tr key={r.id} className={overdue ? 'late' : undefined}>
                <td className="n" style={{ textAlign: 'start' }}><b>{r.cheque_date}</b></td>
                <td>#{r.cheque_no} <span className={r.kind === 'receipt' ? 'tag g' : 'tag'}>{T(r.kind === 'receipt' ? 'chqReceived' : 'chqIssued')}</span></td>
                <td>{r.contacts?.name}{r.projects ? <span className="note"> · {r.projects.code}</span> : null}</td>
                <td>{r.kind === 'receipt' && r.cheque_bank ? <>{r.cheque_bank}<span className="note"> → </span></> : null}{r.bank_accounts?.name}</td>
                <td><Link href={`/c/${cid}/payments/${r.kind}?q=${encodeURIComponent(r.number)}`}>{r.number}</Link><span className="note"> · {r.pay_date}</span></td>
                <td><span className={stClass(r)}>{stLabel(r)}</span>{r.cheque_status !== 'pending' && r.cheque_status_date ? <span className="note"> {r.cheque_status_date}</span> : null}</td>
                <td className="n"><b>{money(r.amount)}</b></td>
                {canPost && <td>
                  {r.cheque_status !== 'bounced' && (
                    <form className="chq-act">
                      {isOpen(r) && <input type="date" name="d" defaultValue={r.cheque_date && r.cheque_date > to ? r.cheque_date : to} aria-label={T('actionDate')} />}
                      {!isOpen(r) && <input type="hidden" name="d" value={to} />}
                      {r.kind === 'receipt' && r.cheque_status === 'pending' && <button className="btn sm" type="submit" formAction={chequeAction.bind(null, cid, r.id, 'deposit', here)}>{T('actDeposit')}</button>}
                      {isOpen(r) && <button className="btn sm y" type="submit" formAction={chequeAction.bind(null, cid, r.id, 'clear', here)}>{T('actClear')}</button>}
                      <ConfirmButton className="btn sm del" action={chequeAction.bind(null, cid, r.id, 'bounce', here)} label={T('actBounce')} question={T('bounceConfirm')} />
                    </form>
                  )}
                </td>}
              </tr>
            );
          })}</tbody>
        </table></div>
      ) : <div className="empty"><p>{T('none')}</p></div>}

      <section className="tgroup">
        <h2>{T('maturity')}</h2>
        <p className="note">{T('maturitySub')}</p>
        {mrows.length ? (
          <div className="tw"><table>
            <thead><tr><th>{T('month')}</th><th className="n">{T('chqReceived')}</th><th className="n">{T('chqIssued')}</th><th className="n">{T('net')}</th></tr></thead>
            <tbody>{mrows.map(([m, v]) => (
              <tr key={m}><td>{monthName(m)}</td><td className="n">{money(v.rin)}</td><td className="n">{money(v.rout)}</td>
                <td className={`n${v.rin - v.rout < 0 ? ' neg' : ''}`}><b>{money(v.rin - v.rout)}</b></td></tr>
            ))}</tbody>
            <tfoot><tr><td>{T('total')}</td><td className="n">{money(sum(openIn))}</td><td className="n">{money(sum(openOut))}</td><td className="n">{money(sum(openIn) - sum(openOut))}</td></tr></tfoot>
          </table></div>
        ) : <div className="empty"><p>{T('none')}</p></div>}
      </section>
    </>
  );
}
