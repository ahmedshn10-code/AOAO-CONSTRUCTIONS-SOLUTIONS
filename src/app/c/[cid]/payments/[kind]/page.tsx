import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ctx } from '@/lib/company';
import { money } from '@/lib/i18n';
import { deletePayment } from '@/app/actions';

export default async function Payments({ params, searchParams }: { params: Promise<{ cid: string; kind: string }>; searchParams: Promise<{ e?: string; q?: string }> }) {
  const { cid, kind } = await params;
  if (kind !== 'receipt' && kind !== 'payment') notFound();
  const sp = await searchParams;
  const { sb, T, canPost } = await ctx(cid);
  const { data } = await sb.from('payments')
    .select('id, number, pay_date, amount, method, cheque_no, cheque_date, cheque_status, purpose, reference, contacts(name), bank_accounts(name), projects(code), allocations(amount, docs(number))')
    .eq('company_id', cid).eq('kind', kind).order('pay_date', { ascending: false }).order('number', { ascending: false }).limit(300);
  type R = { id: string; number: string; pay_date: string; amount: number; method: string; cheque_no: string | null; cheque_date: string | null; cheque_status: string | null; purpose: string; reference: string | null;
    contacts: { name: string } | null; bank_accounts: { name: string } | null; projects: { code: string } | null; allocations: { amount: number; docs: { number: string } | null }[] };
  let rows = (data ?? []) as unknown as R[];
  const q = (sp.q ?? '').trim().toLowerCase();
  if (q) rows = rows.filter((r) => [r.number, r.contacts?.name, r.reference, r.cheque_no].some((v) => v?.toLowerCase().includes(q)));
  const title = kind === 'receipt' ? T('receipts') : T('payments');
  return (
    <>
      <div className="head"><h1>{title}</h1>{canPost && <div className="tools"><Link className="btn y" href={`/c/${cid}/payments/${kind}/new`}>+ {kind === 'receipt' ? T('newReceipt') : T('newPayment')}</Link></div>}</div>
      {sp.e && <p className="err" role="alert">{sp.e}</p>}
      <form className="tools" method="get"><input className="inp" style={{ maxWidth: 260, minHeight: 34 }} name="q" defaultValue={sp.q} placeholder={T('search')} aria-label={T('search')} /></form>
      {rows.length ? (
        <div className="tw"><table>
          <thead><tr><th>{T('number')}</th><th>{T('date')}</th><th>{kind === 'receipt' ? T('customer') : T('vendor')}</th><th>{T('bankOrCash')}</th><th>{T('method')}</th><th>{T('appliedTo')}</th><th className="n">{T('amount')}</th><th /></tr></thead>
          <tbody>{rows.map((r) => {
            const used = r.allocations.reduce((s, a) => s + Number(a.amount), 0);
            return (
              <tr key={r.id}>
                <td><b>{r.number}</b>{r.purpose === 'advance' && <> <span className="tag y">{T('advance')}</span></>}</td>
                <td className="n" style={{ textAlign: 'start' }}>{r.pay_date}</td>
                <td>{r.contacts?.name}{r.projects ? <span className="note"> · {r.projects.code}</span> : null}</td>
                <td>{r.bank_accounts?.name}</td>
                <td>{T((r.method === 'cash' ? 'cashPay' : r.method) as 'card')}{r.cheque_no ? <span className="note"> #{r.cheque_no}{r.cheque_date ? ` · ${r.cheque_date}` : ''}</span> : null}{r.cheque_status && <> <Link href={`/c/${cid}/cheques?s=all&q=${encodeURIComponent(r.cheque_no ?? '')}`} className={r.cheque_status === 'cleared' ? 'tag g' : r.cheque_status === 'bounced' ? 'tag o' : 'tag b'} style={{ textDecoration: 'none' }}>{T(r.cheque_status === 'pending' && kind === 'payment' ? 'st_pending_out' : (`st_${r.cheque_status}` as 'st_cleared'))}</Link></>}</td>
                <td className="note">{r.allocations.map((a) => a.docs?.number).filter(Boolean).join(', ')}{r.purpose === 'settle' && Number(r.amount) - used > 0.004 ? ` · ${T('onAccount')} ${money(Number(r.amount) - used)}` : ''}</td>
                <td className="n"><b>{money(r.amount)}</b></td>
                <td>{canPost && <form action={deletePayment.bind(null, cid, kind, r.id)}><button className="btn sm del" type="submit">{T('del')}</button></form>}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      ) : <div className="empty"><p>{T('none')}</p></div>}
    </>
  );
}
